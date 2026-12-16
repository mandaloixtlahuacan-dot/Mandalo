import { searchAgentProducts, stripOrderVerbs } from "@/lib/orderAgent/catalog";
import { composeMessage, decideClause, lineFromDecision, messageIsNotAnOrder, type ClauseDecision } from "@/lib/orderAgent/compose";
import { ORDER_AGENT_ESCALATE_AFTER, ORDER_AGENT_MAX_STEPS, orderAgentEscalationModel, orderAgentModel } from "@/lib/orderAgent/env";
import { createOpenAIOrderAgentModel } from "@/lib/orderAgent/model";
import { resolveAgentPending } from "@/lib/orderAgent/pending";
import { buildOrderAgentSystem } from "@/lib/orderAgent/prompt";
import { formatMissingProduct, renderAgentReply } from "@/lib/orderAgent/reply";
import { clarificationFocus, clauseHeldInCart, conjunctionPhrases, contentTokens, filterAskedType, lineMatchesQuery, looksLikeProductAsk, namedRemovalTarget, nounSetsAlign, orderClauses, presentationFromName, principalNoun, productClause, spokenMeasure, spokenPackageSize, uncoveredClauses } from "@/lib/orderAgent/match";
import { collapseFamilyLines, formatProductOptions, openClarifications, optionFitsQuery, productsForOptions, removeRequestedLines, upsertLine, validateToolCall, type AgentSearchHit } from "@/lib/orderAgent/validate";
import type {
  AgentClarification,
  AgentLine,
  AgentModel,
  AgentPending,
  AgentProduct,
  AgentTurnLog,
  OrderAgentTurnInput,
  OrderAgentTurnResult,
  ToolCall,
  ToolTrace,
} from "@/lib/orderAgent/types";
import { foldAgent } from "@/lib/orderAgent/catalog";
import { confirmsShownProductList, isAffirmativeChatter, isCancelIntent, isProductListYes, isYesConfirmation } from "@/lib/messages";
import { prepareQuoteItems, quoteItemNeedsDetail, quoteQuestionForItems } from "@/lib/quoteProductClarity";

/** «ete» pegado a chamberete. No es un producto que falte. */
function gluedToAddedName(label: string, decisions: ClauseDecision[]): boolean {
  const piece = foldAgent(label);
  if (!piece || piece.includes(" ") || piece.length > 4) return false;
  return decisions.some((decision) => {
    if (decision.kind !== "add" && decision.kind !== "ask") return false;
    const last = foldAgent(decision.clause).split(" ").filter(Boolean).at(-1) ?? "";
    if (last.length < 5) return false;
    const names = decision.kind === "add" ? [decision.product.name] : decision.products.map((product) => product.name);
    return names.some((name) => foldAgent(name).includes(`${last}${piece}`));
  });
}

function optionNamed(question: string, product: AgentProduct): boolean {
  const folded = foldAgent(question);
  const parts = [product.brand, product.name, product.presentation]
    .map((part) => foldAgent(part ?? ""))
    .filter((part) => part.length >= 3);
  return parts.some((part) => folded.includes(part));
}

function stripProgress(question: string): string {
  return question.replace(/^\*Producto \d+ de \d+\*\s*/i, "");
}

function withProgress(question: string, index: number, total: number): string {
  const body = stripProgress(question);
  if (total < 2 || index < 1) return body;
  return `*Producto ${index} de ${total}*\n\n${body}`;
}

function stampChain(items: AgentClarification[], start: number): AgentPending | null {
  if (!items.length) return null;
  const total = start + items.length - 1;
  const stamped = items.map((item, index) => ({
    ...item,
    question: withProgress(item.question, start + index, total),
  }));
  const [first, ...rest] = stamped;
  return { ...first, queue: rest };
}

function progressLine(question: string): string {
  return question.match(/\*Producto \d+ de \d+\*/)?.[0] ?? "";
}

/** Solo si la pregunta de verdad enumera opciones de una búsqueda. Un «¿algo más?» no deja pending. */
function pendingFromListedOptions(question: string, searches: AgentSearchHit[], lista = false): AgentPending | null {
  const folded = foldAgent(question);
  if (!folded || folded.includes("estan bien estos productos")) return null;
  if (!/[?¿]/.test(question) && !/no encontr/i.test(question)) return null;
  const hit = [...searches].reverse().find((item) => {
    const options = item.products.slice(0, 5);
    if (options.length < 2) return false;
    const named = options.filter((product) => optionNamed(question, product)).length;
    const numbered = (question.match(/(?:^|\n)\s*\d+[\.\)]/g) ?? []).length;
    return named >= 2 || numbered >= 2;
  });
  if (!hit) return null;
  const options = (lista ? hit.products.filter((product) => optionFitsQuery(hit.query, product)) : hit.products).slice(0, 5);
  if (lista && options.length === 0) {
    return {
      question: formatProductOptions(hit.query, [], false, true),
      candidateIds: [],
      qty: null,
      unit: null,
      axis: null,
      query: hit.query,
    };
  }
  const broken = /De\s+¿/i.test(question) || (question.match(/¿/g) ?? []).length > 1;
  const shown = lista || broken ? formatProductOptions(hit.query, options, true, lista) : question.trim();
  return {
    question: shown,
    candidateIds: options.map((product) => product.id),
    qty: null,
    unit: null,
    axis: null,
    query: hit.query,
  };
}

/** El kilo o los pesos se quedan en la pregunta aunque el producto todavía no se anote. */
function preferSpokenSize(message: string, query: string, products: AgentProduct[]): AgentProduct[] {
  const wanted = spokenPackageSize(productClause(message, query)) ?? spokenPackageSize(query);
  if (!wanted) return products;
  const front: AgentProduct[] = [];
  const rest: AgentProduct[] = [];
  for (const product of products) {
    if (presentationFromName(product.name)?.key === wanted) front.push(product);
    else rest.push(product);
  }
  return front.length ? [...front, ...rest] : products;
}

function rememberSpoken<T extends AgentPending>(message: string, pending: T): T {
  const apply = <I extends { query?: string | null; unit: AgentPending["unit"]; qty: number | null }>(item: I): I => {
    if (item.unit && item.qty) return item;
    const spoken = spokenMeasure(item.query ?? "", "")
      ?? spokenMeasure(message, item.query ?? "");
    if (!spoken) return item;
    return { ...item, qty: item.qty ?? spoken.qty, unit: item.unit ?? spoken.unit };
  };
  const next = apply(pending);
  return { ...next, queue: (next.queue ?? []).map((item) => apply(item)) };
}

function questionStillOpen(query: string | null | undefined, lines: AgentLine[], loose: boolean): boolean {
  if (!query) return true;
  if (loose) return !clauseHeldInCart(query, lines);
  return uncoveredClauses(query, lines, "").length > 0;
}

function dropCoveredQuestions(current: AgentPending | null, lines: AgentLine[], loose = false): AgentPending | null {
  const openQueue = (item: AgentPending): AgentClarification[] =>
    (item.queue ?? []).filter((entry) => questionStillOpen(entry.query, lines, loose));
  let cursor = current;
  while (cursor?.query && !questionStillOpen(cursor.query, lines, loose)) {
    const [next, ...rest] = openQueue(cursor);
    cursor = next ? { ...next, queue: rest } : null;
  }
  if (!cursor) return null;
  return { ...cursor, queue: openQueue(cursor) };
}

function sameClarification(left: AgentClarification, right: AgentClarification): boolean {
  const leftQuery = foldAgent(left.query || "");
  const rightQuery = foldAgent(right.query || "");
  if (leftQuery && rightQuery && leftQuery === rightQuery) return true;
  if (!leftQuery && !rightQuery && foldAgent(stripProgress(left.question)) === foldAgent(stripProgress(right.question))) return true;
  const leftFocus = left.query || stripProgress(left.question);
  const rightFocus = right.query || stripProgress(right.question);
  if (leftFocus && rightFocus && nounSetsAlign(leftFocus, rightFocus)) return true;
  if (left.candidateIds.length && right.candidateIds.length) {
    const shared = left.candidateIds.filter((id) => right.candidateIds.includes(id)).length;
    if (shared / Math.max(left.candidateIds.length, right.candidateIds.length) >= 0.5) return true;
  }
  return false;
}

function dedupeChain(items: AgentClarification[]): AgentClarification[] {
  const kept: AgentClarification[] = [];
  for (const item of items) {
    if (kept.some((entry) => sameClarification(entry, item))) continue;
    kept.push(item);
  }
  return kept;
}

function dedupedQueue(current: AgentPending, extra: AgentClarification[]): AgentClarification[] {
  const kept = [...(current.queue ?? [])];
  const known: AgentClarification[] = [current, ...kept];
  for (const item of extra) {
    if (known.some((entry) => sameClarification(entry, item))) continue;
    kept.push(item);
    known.push(item);
  }
  return kept;
}

function announcedTotal(question: string): number {
  const match = question.match(/\*Producto \d+ de (\d+)\*/i);
  return match ? Number(match[1]) : 0;
}

function restampQueue(currentQuestion: string, items: AgentClarification[]): AgentPending | null {
  if (!items.length) return null;
  const unique = dedupeChain(items);
  const current = currentQuestion.match(/\*Producto (\d+) de (\d+)\*/i);
  const done = current ? Number(current[1]) : 0;
  const start = done + 1;
  const announced = Math.max(announcedTotal(currentQuestion), ...unique.map((item) => announcedTotal(item.question)));
  const total = announced > 0 ? announced : done + unique.length;
  const stamped = unique.map((item, index) => ({
    ...item,
    question: withProgress(item.question, Math.min(start + index, total), total),
  }));
  const [first, ...rest] = stamped;
  return first ? { ...first, queue: rest } : null;
}

function removalChoicePending(pending: AgentPending | null): boolean {
  return /cual quieres quitar/.test(foldAgent(pending?.question ?? ""));
}

function removalPick(message: string, question: string, cart: AgentLine[]): AgentLine | null {
  const match = foldAgent(message).match(/^(?:(?:el|la|opcion|numero)\s+)?(\d+)$/);
  if (!match) return null;
  const number = Number(match[1]);
  const rows = [...question.matchAll(/^(\d+)\.\s+\*(.+)\*/gm)];
  const row = rows.find((item) => Number(item[1]) === number);
  if (!row) return null;
  const label = foldAgent(row[2]);
  return cart.find((line) => foldAgent(`${line.qty} ${line.name}`) === label)
    ?? cart.find((line) => label.includes(foldAgent(line.name)))
    ?? null;
}

function dropsCurrentAsk(message: string): boolean {
  return /^(?:quitar|quita|quitale|quitame|quiteme|quitalo|quitala|quitamelo|quitamela|sacalo|sacala|sacame|borralo|eliminalo|no lo quiero|ya no lo quiero)$/.test(foldAgent(message));
}

function namedRefusal(message: string): string | null {
  const match = foldAgent(message).match(/^(?:ya )?no quiero\s+(.+)$/);
  if (!match) return null;
  const rest = match[1].trim();
  if (!rest || /^(?:nada|el pedido|mi pedido|un pedido|pedir)$/.test(rest)) return null;
  return rest;
}

function soloParts(message: string): string[] | null {
  const match = foldAgent(message).match(/^(?:quiero\s+)?solo\s+(.+)$/);
  if (!match) return null;
  const parts = match[1].split(/\s*(?:,|;|\by\b|\be\b)\s*/).map((part) => part.trim()).filter((part) => part.length >= 3);
  return parts.length ? parts : null;
}

function lineMatchesPart(line: AgentLine, part: string): boolean {
  if (lineMatchesQuery(line.name, part) || lineMatchesQuery(`${line.name} ${line.brand ?? ""}`, part)) return true;
  const noun = principalNoun(part);
  if (!noun) return false;
  return foldAgent(`${line.name} ${line.brand ?? ""}`).split(" ").some((word) => word === noun || word.startsWith(noun) || noun.startsWith(word));
}

function removalChoice(lines: AgentLine[]): string {
  const list = lines.map((line, index) => `${index + 1}. *${line.qty} ${line.name}*`).join("\n");
  return `❓ *¿Cuál quieres quitar?*\n\n${list}\n\n_Responde con el número._`;
}

function withQueue(current: AgentPending | null, extra: AgentClarification[]): { pending: AgentPending | null; question: string | null } {
  if (!extra.length) return { pending: current, question: current?.question ?? null };
  if (!current?.question) {
    const [first, ...rest] = extra;
    return { question: first.question, pending: { ...first, queue: dedupedQueue({ ...first, queue: current?.queue ?? [] }, rest) } };
  }
  return {
    question: current.question,
    pending: { ...current, queue: dedupedQueue(current, extra) },
  };
}

function broadYes(message: string): boolean {
  if (isYesConfirmation(message) || isProductListYes(message)) return true;
  return /^(asi esta bien|todo bien|correcto|esta bien)$/.test(foldAgent(message));
}

/** «Ninguno» o «seguimos» sueltan la pregunta. No se vuelve a hacer igual. */
function dropsOpenQuestion(message: string): "reject" | "continue" | null {
  const text = foldAgent(message);
  if (!text) return null;
  if (/\b(ninguno|ninguna|ningunos|ningunas)\b/.test(text) || /\bno es ninguno\b/.test(text) || /\bno son esas\b/.test(text)) {
    return "reject";
  }
  if (/\bno son\b/.test(text) && /\b(correct\w*|mostrad\w*)\b/.test(text)) return "reject";
  if (/^(seguimos|sigue|continua|continuemos|es todo|nada mas|ya estaria|listo)$/.test(text)) return "continue";
  return null;
}

function looksLikeChoice(message: string): boolean {
  const text = foldAgent(message);
  return /^(?:(?:la|el|del|de|opcion|numero|pues|es)\s+)?(?:ese|esa|eso|ese mismo|esa misma|el primero|la primera|\d+)$/.test(text);
}

function asksToSeeOptions(message: string): boolean {
  const text = foldAgent(message);
  return /\b(cuales tienes|que tienes|cuales hay|que hay|que opciones|cuales son|muestrame|muestra|ensename)\b/.test(text);
}

function questionsWithOptions(pending: AgentPending, products: AgentProduct[], listStore: boolean): string {
  const lead = progressLine(pending.question);
  const prefix = lead ? `${lead}\n\n` : "";
  if (!listStore) return pending.question;
  const rows = pending.candidateIds
    .map((id) => products.find((product) => product.id === id))
    .filter((row): row is AgentProduct => Boolean(row));
  if (rows.length) return `${prefix}${formatProductOptions(pending.query || rows[0].name, rows, true, listStore)}`;
  return pending.question;
}

function removalQuestion(pending: AgentPending | null): boolean {
  return /deseas quitarlo de la lista/i.test(pending?.question ?? "");
}

function acceptsRemoval(message: string): boolean {
  const text = foldAgent(message);
  if (!/^(si|ok|va|dale|confirmo)\b/.test(text)) return false;
  return !/\b(agrega|anade|quiero|dame|cambia)\b/.test(text);
}

/** El cliente no está pidiendo productos: señala una opción, pregunta cuáles hay, o rechaza lo mostrado. */
function customerNotOrdering(message: string): boolean {
  if (messageIsNotAnOrder(message)) return true;
  const text = foldAgent(message);
  if (/\bno son\b/.test(text) && /\b(correct\w*|mostrad\w*)\b/.test(text)) return true;
  if (asksToSeeOptions(message) || /\b(cuales tienes|que tienes|cuales hay)\b/.test(text)) return true;
  return false;
}

function resolveAgentModels(input: OrderAgentTurnInput): { primary: AgentModel | null; escalation: AgentModel | null } {
  if (input.model === null) return { primary: null, escalation: null };
  if (input.model) {
    return { primary: input.model, escalation: input.escalationModel === undefined ? null : input.escalationModel };
  }
  const primary = createOpenAIOrderAgentModel(orderAgentModel());
  if (input.escalationModel === null) return { primary, escalation: null };
  if (input.escalationModel) return { primary, escalation: input.escalationModel };
  return { primary, escalation: createOpenAIOrderAgentModel(orderAgentEscalationModel()) };
}

function publicProduct(product: AgentProduct) {
  return {
    id: product.id,
    name: product.name,
    brand: product.brand,
    presentation: product.presentation,
    price: product.price,
    unit: product.unit,
    variants: product.variants,
  };
}

async function writeLog(input: OrderAgentTurnInput, event: AgentTurnLog): Promise<void> {
  if (input.logEvent) {
    await input.logEvent(event);
    return;
  }
  if (!input.pedidoId) return;
  const { appendPedidoEvento } = await import("@/lib/repositories/pedidoRepositoryV2");
  await appendPedidoEvento({
    pedidoId: input.pedidoId,
    tipoEvento: "agent_turn",
    actorTipo: "sistema",
    payload: {
      tipo: "agent_turn",
      input: event.input,
      toolCalls: event.toolCalls,
      cart: event.cart,
      model: event.model,
      validationFailures: event.validationFailures,
    },
  }).catch((error: unknown) => {
    console.error("[orderAgent] no se pudo guardar agent_turn", error instanceof Error ? error.message : error);
  });
}

export async function runOrderAgentTurn(input: OrderAgentTurnInput): Promise<OrderAgentTurnResult> {
  let cart = input.cart.map((line) => ({ ...line }));
  let pending = input.pending;
  let seq = cart.reduce((max, line) => {
    const match = /^l(\d+)$/.exec(line.lineId);
    return match ? Math.max(max, Number(match[1])) : max;
  }, 0);
  const products = input.products.map((product) => ({ ...product }));
  const known = new Set(products.map((product) => product.id));
  let modelName = input.model?.name ?? "none";
  const trace: ToolTrace[] = [];
  let failures = 0;

  const finish = async (result: Omit<OrderAgentTurnResult, "storeId" | "toolCalls" | "validationFailures" | "model"> & { model?: string }): Promise<OrderAgentTurnResult> => {
    const cartOut = input.store.hasProductList ? collapseFamilyLines(result.cart) : result.cart;
    const full: OrderAgentTurnResult = {
      ...result,
      cart: cartOut,
      model: result.model ?? modelName,
      storeId: input.store.id,
      toolCalls: trace,
      validationFailures: failures,
    };
    await writeLog(input, {
      pedidoId: input.pedidoId ?? null,
      tipo: "agent_turn",
      input: input.message,
      toolCalls: trace,
      cart: cartOut,
      model: full.model,
      validationFailures: failures,
    });
    return full;
  };

  const lastAssistant = [...input.history].reverse().find((turn) => turn.role === "assistant")?.text ?? "";
  const listWasShown = input.awaitingList === true || (!pending && lastAssistant.includes("¿Están bien estos productos?"));
  // La lista ya se mostró: sí, «así está bien», «ok sí», «1» o un sí con charla
  // confirman. Con awaitingList el «1» no elige una opción vieja. Un sí que agrega no entra.
  if (listWasShown && cart.length > 0 && confirmsShownProductList(input.message)) {
    return finish({ cart, pending: null, reply: "", confirmedList: true });
  }

  // «Sí, qué tal…» sin la lista a la vista no es un producto. Se vuelve a mostrar el carrito.
  if (!pending && isAffirmativeChatter(input.message) && cart.length > 0) {
    return finish({
      cart,
      pending: null,
      reply: renderAgentReply({ store: input.store, cart, question: null, aside: null }),
      confirmedList: false,
    });
  }

  if (!pending && broadYes(input.message) && cart.length > 0) {
    return finish({
      cart,
      pending: null,
      reply: renderAgentReply({ store: input.store, cart, question: null, aside: null }),
      confirmedList: false,
    });
  }

  if (isCancelIntent(input.message)) {
    return finish({
      cart,
      pending,
      reply: "¿Quieres cancelar el pedido? Sí o No",
      confirmedList: false,
    });
  }

  const lista = input.store.hasProductList === true;

  if (lista && pending && removalChoicePending(pending)) {
    const picked = removalPick(input.message, pending.question, cart);
    if (picked) {
      cart = cart.filter((line) => line.lineId !== picked.lineId);
      const next = pending.queue?.[0];
      if (next) {
        const pendingNext = { ...next, queue: pending.queue?.slice(1) ?? [] };
        const shown = questionsWithOptions(pendingNext, products, true) || next.question;
        return finish({
          cart,
          pending: pendingNext,
          reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
          confirmedList: false,
        });
      }
      return finish({
        cart,
        pending: null,
        reply: renderAgentReply({ store: input.store, cart, question: null, aside: null }),
        confirmedList: false,
      });
    }
    if (looksLikeChoice(input.message)) {
      return finish({
        cart,
        pending,
        reply: renderAgentReply({ store: input.store, cart, question: pending.question, aside: null }),
        confirmedList: false,
      });
    }
  }

  if (lista && (dropsCurrentAsk(input.message) || namedRefusal(input.message))) {
    const named = namedRefusal(input.message);
    if (named) {
      const hits = cart.filter((line) => lineMatchesPart(line, named));
      if (hits.length === 1) {
        cart = cart.filter((line) => line.lineId !== hits[0].lineId);
        const pendingNext = pending && nounSetsAlign(named, pending.query || pending.question)
          ? (pending.queue?.[0] ? { ...pending.queue[0], queue: pending.queue.slice(1) } : null)
          : pending;
        const shown = pendingNext ? questionsWithOptions(pendingNext, products, true) || pendingNext.question : null;
        return finish({
          cart,
          pending: shown ? pendingNext : null,
          reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
          confirmedList: false,
        });
      } else if (hits.length > 1) {
        const choice = removalChoice(hits);
        const ask: AgentClarification = {
          question: choice,
          candidateIds: [],
          qty: null,
          unit: null,
          axis: null,
          query: "quitar",
        };
        return finish({
          cart,
          pending: pending ? { ...ask, queue: [(({ queue, ...rest }) => rest)(pending), ...(pending.queue ?? [])] } : { ...ask, queue: [] },
          reply: renderAgentReply({ store: input.store, cart, question: choice, aside: null }),
          confirmedList: false,
        });
      } else if (pending && nounSetsAlign(named, pending.query || pending.question)) {
        const next = pending.queue?.[0];
        const pendingNext = next ? { ...next, queue: pending.queue?.slice(1) ?? [] } : null;
        return finish({
          cart,
          pending: pendingNext,
          reply: renderAgentReply({ store: input.store, cart, question: pendingNext?.question ?? null, aside: null }),
          confirmedList: false,
        });
      }
    } else if (dropsCurrentAsk(input.message)) {
      if (pending && removalQuestion(pending) && !pending.candidateIds.length) {
        const next = pending.queue?.[0];
        const pendingNext = next ? { ...next, queue: pending.queue?.slice(1) ?? [] } : null;
        const shown = pendingNext ? questionsWithOptions(pendingNext, products, true) || pendingNext.question : null;
        return finish({
          cart,
          pending: pendingNext,
          reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
          confirmedList: false,
        });
      }
      if (pending?.candidateIds.length) {
        const ids = new Set(pending.candidateIds);
        cart = cart.filter((line) => line.productId == null || !ids.has(line.productId));
      } else if (cart.length === 1) {
        cart = [];
      } else if (cart.length > 1) {
        const choice = removalChoice(cart);
        const ask: AgentClarification = {
          question: choice,
          candidateIds: [],
          qty: null,
          unit: null,
          axis: null,
          query: "quitar",
        };
        return finish({
          cart,
          pending: { ...ask, queue: pending ? [(({ queue, ...rest }) => rest)(pending), ...(pending.queue ?? [])] : [] },
          reply: renderAgentReply({ store: input.store, cart, question: choice, aside: null }),
          confirmedList: false,
        });
      }
      const next = pending?.queue?.[0];
      if (pending && (pending.candidateIds.length || cart.length <= 1)) {
        const pendingNext = next ? { ...next, queue: pending.queue?.slice(1) ?? [] } : null;
        const shown = pendingNext ? questionsWithOptions(pendingNext, products, true) || pendingNext.question : null;
        return finish({
          cart,
          pending: pendingNext,
          reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
          confirmedList: false,
        });
      }
      if (!pending && cart.length === 0) {
        return finish({
          cart,
          pending: null,
          reply: renderAgentReply({ store: input.store, cart, question: null, aside: null }),
          confirmedList: false,
        });
      }
    }
  }

  if (lista) {
    const solo = soloParts(input.message);
    if (solo && cart.length) {
      const kept = cart.filter((line) => solo.some((part) => lineMatchesPart(line, part)));
      const covered = solo.every((part) => kept.some((line) => lineMatchesPart(line, part)));
      if (covered && kept.length > 0 && kept.length < cart.length) {
        return finish({
          cart: kept,
          pending: null,
          reply: renderAgentReply({ store: input.store, cart: kept, question: null, aside: null }),
          confirmedList: false,
        });
      }
      if (kept.length < cart.length) cart = kept;
    }
  }

  const namedRemoval = namedRemovalTarget(input.message);
  if (namedRemoval) {
    const removed = removeRequestedLines(input.message, cart);
    if (removed) {
      cart = removed.cart;
      if (removed.ambiguous.length) {
        const choice = removalChoice(removed.ambiguous);
        const ask: AgentClarification = {
          question: choice,
          candidateIds: [],
          qty: null,
          unit: null,
          axis: null,
          query: "quitar",
        };
        const pendingNext: AgentPending = pending
          ? { ...ask, queue: [(({ queue, ...rest }) => rest)(pending), ...(pending.queue ?? [])] }
          : { ...ask, queue: [] };
        return finish({
          cart,
          pending: pendingNext,
          reply: renderAgentReply({ store: input.store, cart, question: choice, aside: null }),
          confirmedList: false,
        });
      }
      const shown = pending
        ? questionsWithOptions(pending, products, input.store.hasProductList === true) || pending.question
        : null;
      return finish({
        cart,
        pending: shown ? pending : null,
        reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
        confirmedList: false,
      });
    }
    if (pending && nounSetsAlign(namedRemoval, `${pending.query ?? ""} ${pending.question}`)) {
      const next = pending.queue?.[0];
      const pendingNext = next ? { ...next, queue: pending.queue?.slice(1) ?? [] } : null;
      const shown = pendingNext
        ? questionsWithOptions(pendingNext, products, input.store.hasProductList === true) || pendingNext.question
        : null;
      return finish({
        cart,
        pending: pendingNext,
        reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
        confirmedList: false,
      });
    }
    return finish({
      cart,
      pending,
      reply: renderAgentReply({
        store: input.store,
        cart,
        question: pending ? questionsWithOptions(pending, products, input.store.hasProductList === true) || pending.question : null,
        aside: "Eso no lo tengo anotado en el pedido.",
      }),
      confirmedList: false,
    });
  }

  const rememberProducts = (found: AgentProduct[]): void => {
    for (const product of found) {
      if (known.has(product.id)) continue;
      known.add(product.id);
      products.push(product);
    }
  };

  const searchQuery = async (query: string | null | undefined): Promise<AgentProduct[]> => {
    if (!input.search || !query?.trim()) return [];
    try {
      return (await input.search(query)).filter((product) => product.available);
    } catch {
      return [];
    }
  };

  if (pending && removalQuestion(pending) && acceptsRemoval(input.message)) {
    const next = pending.queue?.[0];
    if (next) {
      const pendingNext = { ...next, queue: pending.queue?.slice(1) ?? [] };
      const shown = questionsWithOptions(pendingNext, products, input.store.hasProductList === true) || next.question;
      return finish({
        cart,
        pending: pendingNext,
        reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
        confirmedList: false,
      });
    }
    return finish({
      cart,
      pending: null,
      reply: renderAgentReply({ store: input.store, cart, question: null, aside: null }),
      confirmedList: false,
    });
  }

  if (pending) {
    if (pending.candidateIds.some((id) => !products.some((product) => product.id === id))) {
      rememberProducts(await searchQuery(pending.query));
    }
    seq += 1;
    const resolved = resolveAgentPending({
      pending,
      message: input.message,
      products,
      cart,
      nextLineId: `l${seq}`,
    });
    if (resolved) {
      const open = (pending.queue ?? []).filter((item) => questionStillOpen(item.query, resolved.cart, lista));
      const head = open[0];
      if (head) {
        const typed = productsForOptions(head.query ?? "", filterAskedType(head.query ?? "", (await searchQuery(head.query)).slice(0, 8)), lista);
        const fresh = typed.length > 1 ? typed : [];
        const spoken = fresh.length
          ? {
              ...head,
              question: formatProductOptions(head.query ?? "", fresh, false, lista),
              candidateIds: fresh.map((product) => product.id),
            }
          : head;
        if (fresh.length) rememberProducts(fresh);
        const pendingNext = restampQueue(pending.question, [spoken, ...open.slice(1)]) ?? { ...spoken, queue: open.slice(1) };
        const shown = questionsWithOptions(pendingNext, products, input.store.hasProductList === true) || pendingNext.question;
        return finish({
          cart: resolved.cart,
          pending: pendingNext,
          reply: renderAgentReply({ store: input.store, cart: resolved.cart, question: shown, aside: null }),
          confirmedList: false,
        });
      }
      return finish({
        cart: resolved.cart,
        pending: null,
        reply: renderAgentReply({ store: input.store, cart: resolved.cart, question: null, aside: null }),
        confirmedList: false,
      });
    }
    const answerTokens = contentTokens(input.message);
    const bareSize = /^(?:grande|chica|chico|normal|natural|marinada|marinado)$/.test(foldAgent(input.message));
    if (
      !looksLikeChoice(input.message)
      && !bareSize
      && !customerNotOrdering(input.message)
      && !isCancelIntent(input.message)
      && answerTokens.length > 0
      && !(lista && clarificationFocus(input.message))
    ) {
      const found = await searchQuery(input.message);
      const pool = found.length ? found : products;
      const decision = found.length ? decideClause(input.message, pool, input.store) : null;
      if (decision?.kind === "add") {
        seq += 1;
        cart = upsertLine(cart, lineFromDecision(`l${seq}`, decision));
        const shown = questionsWithOptions(pending, products, input.store.hasProductList === true) || pending.question;
        return finish({
          cart,
          pending,
          reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
          confirmedList: false,
        });
      }
      if (decision?.kind === "ask" && decision.products.length) {
        const options = productsForOptions(decision.query, decision.products, lista);
        if (!(lista && options.length === 0)) {
          const ask: AgentClarification = {
            question: formatProductOptions(decision.query, options, false, lista),
            candidateIds: options.map((product) => product.id),
            qty: decision.qty ?? pending.qty,
            unit: decision.unit ?? pending.unit,
            axis: options.length > 1 ? "size" : null,
            query: decision.clause,
          };
          rememberProducts(options);
          const pendingNext = { ...ask, queue: [pending, ...(pending.queue ?? [])] };
          const shown = questionsWithOptions(pendingNext, products, input.store.hasProductList === true) || ask.question;
          return finish({
            cart,
            pending: pendingNext,
            reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
            confirmedList: false,
          });
        }
      }
    }
    const seed = pending.query ?? "";
    const shortAnswer = orderClauses(input.message).length <= 1 && foldAgent(input.message).split(" ").filter(Boolean).length <= 6;
    if (
      pending.candidateIds.length === 0
      && shortAnswer
      && seed
      && !/[?¿]/.test(seed)
      && input.store.category === "abarrotes"
      && !input.store.hasProductList
      && contentTokens(seed).length > 0
    ) {
      const prepared = prepareQuoteItems([{
        nombre_producto: seed,
        cantidad: pending.qty ?? 1,
        unidad: pending.unit === "kg" ? "kilo" : pending.unit === "l" ? "litro" : "pieza",
      }], input.message);
      const nextQuestion = quoteQuestionForItems(prepared);
      if (prepared.some((item) => quoteItemNeedsDetail(item)) && nextQuestion) {
        const pendingNext = {
          ...pending,
          question: nextQuestion,
          query: prepared[0]?.nombre_producto ?? seed,
        };
        return finish({
          cart,
          pending: pendingNext,
          reply: renderAgentReply({ store: input.store, cart, question: nextQuestion, aside: null }),
          confirmedList: false,
        });
      }
    }
    const drop = dropsOpenQuestion(input.message);
    if (drop) {
      if (drop === "reject") {
        const banned = new Set(pending.candidateIds);
        cart = cart.filter((line) => line.productId == null || !banned.has(line.productId));
      }
      const next = pending.queue?.[0];
      const shortQuery = pending.query && foldAgent(pending.query).split(" ").filter((token) => token.length >= 3).length > 0
        ? pending.query
        : "";
      const label = shortQuery;
      if (next) {
        return finish({
          cart,
          pending: { ...next, queue: pending.queue?.slice(1) ?? [] },
          reply: renderAgentReply({
            store: input.store,
            cart,
            question: next.question,
            aside: drop === "reject" ? formatMissingProduct(label, false) : null,
          }),
          confirmedList: false,
        });
      }
      return finish({
        cart,
        pending: null,
        reply: renderAgentReply({
          store: input.store,
          cart,
          question: null,
          aside: drop === "reject" ? formatMissingProduct(label, cart.length > 0) : null,
        }),
        confirmedList: false,
      });
    }
    // «5» o «del 5» que no está en la lista: no se vuelve a preguntar lo mismo.
    if (looksLikeChoice(input.message) && removalQuestion(pending)) {
      const shown = questionsWithOptions(pending, products, input.store.hasProductList === true) || pending.question;
      return finish({
        cart,
        pending,
        reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
        confirmedList: false,
      });
    }
    if (looksLikeChoice(input.message)) {
      return finish({
        cart,
        pending: null,
        reply: renderAgentReply({ store: input.store, cart, question: null, aside: null }),
        confirmedList: false,
      });
    }
    // «Cuáles tienes?», «¿qué opciones?», «qué hay», «muéstrame»: otra vez la lista, sin llamar al modelo.
    if (asksToSeeOptions(input.message) || (customerNotOrdering(input.message) && /^(?:cual|cuales|que)\b/.test(foldAgent(input.message)))) {
      for (const item of [pending, ...(pending.queue ?? [])]) {
        if (item.candidateIds.some((id) => !products.some((product) => product.id === id))) {
          rememberProducts(await searchQuery(item.query));
        }
      }
      const shown = questionsWithOptions(pending, products, input.store.hasProductList === true) || pending.question;
      return finish({
        cart,
        pending,
        reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
        confirmedList: false,
      });
    }
    if (input.store.hasProductList && /\b(quita|quitame|borra|elimina)\b/.test(foldAgent(input.message))) {
      const said = foldAgent(input.message);
      const kept = cart.filter((line) => {
        const tokens = foldAgent(line.name).split(" ").filter((token) => token.length >= 4);
        return !tokens.some((token) => said.includes(token));
      });
      if (kept.length !== cart.length) {
        const shown = questionsWithOptions(pending, products, true) || pending.question;
        return finish({
          cart: kept,
          pending,
          reply: renderAgentReply({ store: input.store, cart: kept, question: shown, aside: null }),
          confirmedList: false,
        });
      }
    }
    if (isAffirmativeChatter(input.message)) {
      const shown = questionsWithOptions(pending, products, input.store.hasProductList === true) || pending.question;
      return finish({
        cart,
        pending,
        reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
        confirmedList: false,
      });
    }
    if (customerNotOrdering(input.message) && foldAgent(input.message).split(" ").length <= 6) {
      return finish({
        cart,
        pending,
        reply: renderAgentReply({ store: input.store, cart, question: pending.question, aside: null }),
        confirmedList: false,
      });
    }
  }

  const focus = input.store.hasProductList ? clarificationFocus(input.message) : null;
  if (pending && focus) {
    const found = await searchQuery(focus);
    if (found.length) rememberProducts(found);
    const decision = decideClause(focus, found.length ? found : products, input.store);
    const typeWord = foldAgent(focus).split(" ").find((token) => token === "agua" || token === "aguas" || token === "leche" || token === "leches" || token === "refresco" || token === "refrescos");
    const stem = typeWord ? typeWord.replace(/s$/, "") : "";
    const dropStem = (lines: typeof cart) => {
      if (!stem) return lines;
      const word = new RegExp(`\\b${stem}\\b`);
      return lines.filter((line) => !word.test(foldAgent(line.name)));
    };
    if (decision.kind === "add") {
      seq += 1;
      const replacement = lineFromDecision(`l${seq}`, decision);
      cart = upsertLine(dropStem(cart), replacement);
      const shown = questionsWithOptions(pending, products, true) || pending.question;
      return finish({
        cart,
        pending,
        reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
        confirmedList: false,
      });
    }
    if (decision.kind === "ask" || decision.kind === "missing") {
      cart = dropStem(cart);
      const options = decision.kind === "ask" ? productsForOptions(decision.query, decision.products, true) : [];
      const text = decision.kind === "missing"
        ? formatMissingProduct(decision.label, true)
        : options.length
          ? formatProductOptions(decision.query, options, true, true)
          : formatProductOptions(decision.query, [], false, true);
      if (text) {
        const ask: AgentClarification = decision.kind === "missing"
          ? { question: text, candidateIds: [], qty: null, unit: null, axis: null, query: decision.clause }
          : {
              question: text,
              candidateIds: options.map((product) => product.id),
              qty: decision.qty,
              unit: decision.unit,
              axis: decision.products.length > 1 ? "size" : null,
              query: decision.clause,
            };
        const pendingNext = stampChain([ask, pending, ...(pending.queue ?? [])], 1) ?? { ...ask, queue: [pending, ...(pending.queue ?? [])] };
        const shown = questionsWithOptions(pendingNext, products, true) || text;
        return finish({
          cart,
          pending: pendingNext,
          reply: renderAgentReply({ store: input.store, cart, question: shown, aside: null }),
          confirmedList: false,
        });
      }
    }
  }

  if (!pending && cart.length > 0 && (dropsOpenQuestion(input.message) || customerNotOrdering(input.message))) {
    return finish({
      cart,
      pending: null,
      reply: renderAgentReply({ store: input.store, cart, question: null, aside: null }),
      confirmedList: false,
    });
  }

  const resolvedModels = resolveAgentModels(input);
  const primary = resolvedModels.primary;
  if (!primary) {
    return finish({
      cart,
      pending,
      reply: renderAgentReply({ store: input.store, cart, question: pending?.question ?? null, aside: null }),
      confirmedList: false,
      model: "none",
    });
  }

  let model: AgentModel = primary;
  modelName = primary.name;
  const escalationModel = resolvedModels.escalation;
  let escalated = false;
  let question: string | null = null;
  let aside: string | null = null;
  let finished = false;
  let changed = false;
  let askedThisTurn = false;
  const repairErrors: string[] = [];
  const searches: AgentSearchHit[] = [];
  const failCounts = new Map<string, number>();
  let stalled = false;

  const callKey = (call: ToolCall): string => {
    const keys = Object.keys(call.arguments ?? {}).sort();
    const stable: Record<string, unknown> = {};
    for (const key of keys) stable[key] = call.arguments[key];
    return `${call.name}:${JSON.stringify(stable)}`;
  };

  const find = async (query: string): Promise<AgentProduct[]> => {
    const cleaned = stripOrderVerbs(query);
    const pool = input.search
      ? (await input.search(cleaned)).filter((product) => product.available)
      : searchAgentProducts(products, cleaned, 40);
    const found = preferSpokenSize(input.message, cleaned, pool);
    for (const product of found.slice(0, 8)) {
      if (known.has(product.id)) continue;
      known.add(product.id);
      products.push(product);
    }
    return found.slice(0, 8);
  };

  for (let step = 0; step < ORDER_AGENT_MAX_STEPS; step += 1) {
    let stepResult: { toolCalls: ToolCall[]; text: string | null };
    try {
      stepResult = await model.complete({
        system: buildOrderAgentSystem(input.store, cart, products, pending),
        history: input.history,
        cart,
        store: input.store,
        message: input.message,
        toolTrace: trace,
        repairErrors: repairErrors.slice(),
        pending,
      });
    } catch {
      break;
    }
    if (!stepResult.toolCalls.length) break;
    let stepFailed = false;
    for (const call of stepResult.toolCalls) {
      seq += 1;
      const verdict = validateToolCall({
        call,
        store: input.store,
        products,
        cart,
        pending,
        nextLineId: `l${seq}`,
        searches,
        customerMessage: input.message,
        askedThisTurn,
        awaitingList: input.awaitingList,
      });
      if (!verdict.ok) {
        failures += 1;
        stepFailed = true;
        repairErrors.push(verdict.error);
        if (verdict.customerNote) aside = verdict.customerNote;
        trace.push({ call, ok: false, result: { error: verdict.error } });
        const seen = (failCounts.get(callKey(call)) ?? 0) + 1;
        failCounts.set(callKey(call), seen);
        if (seen >= 2) stalled = true;
        if (failures >= ORDER_AGENT_ESCALATE_AFTER && escalationModel && !escalated) {
          model = escalationModel;
          modelName = escalationModel.name;
          escalated = true;
        }
        if (stalled) break;
        continue;
      }
      if (call.name === "search_products") {
        const found = await find(String(call.arguments.query ?? ""));
        searches.push({ query: String(call.arguments.query ?? ""), products: found });
        trace.push({ call, ok: true, result: found.map(publicProduct) });
        continue;
      }
      trace.push({ call, ok: true, result: { ok: true } });
      if (verdict.line) {
        cart = upsertLine(cart, verdict.line);
        changed = true;
      }
      if (verdict.removedId) {
        cart = cart.filter((line) => line.lineId !== verdict.removedId);
        changed = true;
      }
      if (verdict.question) {
        const asked = verdict.question;
        const held = input.store.hasProductList === true && Boolean(asked.query) && clauseHeldInCart(asked.query ?? "", cart);
        if (!held) {
          question = asked.question;
          pending = asked;
          askedThisTurn = true;
          break;
        }
      }
      if (verdict.finished) finished = true;
    }
    if (stalled) break;
    if (!stepFailed && (finished || question)) break;
  }

  const covered = [
    ...(pending?.candidateIds ?? []),
    ...(pending?.queue ?? []).flatMap((item) => item.candidateIds),
  ];
  if (input.store.hasProductList || input.store.catalogMode === "fixed") {
    const extra = openClarifications({ searches, cart, coveredIds: covered, store: input.store });
    if (extra.length && !input.pending) {
      const attached = withQueue(question ? pending : null, extra);
      if (attached.question) {
        question = attached.question;
        pending = attached.pending;
      }
    } else if (extra.length && pending && question) {
      pending = { ...pending, queue: dedupedQueue(pending, extra) };
    }
    if (!input.pending) {
      const coveredText = [question ?? "", ...(pending?.queue ?? []).map((item) => `${item.question} ${item.query ?? ""}`)].join(" ");
      const missing = uncoveredClauses(input.message, cart, coveredText, undefined, conjunctionPhrases(products.map((product) => product.name)))
        .filter((clause) => !(input.store.hasProductList && clauseHeldInCart(clause, cart)));
      const asks: AgentClarification[] = [];
      for (const clause of missing) {
        const found = await find(clause);
        const decision = decideClause(clause, found.length ? found : products, input.store);
        if (decision.kind !== "ask") continue;
        if (input.store.hasProductList && clauseHeldInCart(decision.clause, cart)) continue;
        if (decision.products.some((product) => cart.some((line) => line.productId === product.id))) continue;
        const fit = input.store.hasProductList === true;
        const options = productsForOptions(decision.query, decision.products, fit);
        if (fit && options.length === 0) {
          asks.push({
            question: formatProductOptions(decision.query, [], false, true),
            candidateIds: [],
            qty: decision.qty,
            unit: decision.unit,
            axis: null,
            query: decision.clause,
          });
          continue;
        }
        if (options.length < 2 && !decision.marinade) continue;
        const text = decision.marinade
          ? `❓ *¿${options[0]?.name.replace(/\s+marinad[oa]s?\b/i, "").trim() || clause} marinada o normal?*\n\n_Responde marinada o normal. Si no, corrige o escribe cancelar._`
          : formatProductOptions(decision.query, options, false, fit);
        asks.push({
          question: text,
          candidateIds: options.map((product) => product.id),
          qty: decision.qty,
          unit: decision.unit,
          axis: decision.marinade ? "marinade" : options.length > 1 ? "size" : null,
          query: decision.clause,
        });
      }
      if (asks.length) {
        const attached = withQueue(question ? pending : null, asks);
        if (attached.question) {
          question = attached.question;
          pending = attached.pending;
        }
      }
    }
    if (!input.pending && pending) pending = rememberSpoken(input.message, pending);
  }
  let composedReply = false;
  if ((input.store.hasProductList || input.store.catalogMode === "fixed") && !input.pending && !messageIsNotAnOrder(input.message)) {
    const decisions = await composeMessage({
      message: input.message,
      store: input.store,
      pool: products,
      search: async (query) => {
        const cleaned = stripOrderVerbs(query);
        const pool = input.search
          ? (await input.search(cleaned)).filter((product) => product.available)
          : searchAgentProducts(products, cleaned, 24);
        rememberProducts(pool);
        return pool.slice(0, 24);
      },
    });
    const missing: string[] = [];
    const asks: AgentClarification[] = [];
    const coveredIds = new Set<number>(cart.map((line) => line.productId).filter((id): id is number => id != null));
    for (const decision of decisions) {
      if (decision.kind === "skip") continue;
      if (decision.kind === "missing") {
        // «Chamber, ETE» parte el nombre. El pedazo corto no es otro producto.
        if (gluedToAddedName(decision.label, decisions)) continue;
        if (input.store.hasProductList) {
          const note = formatMissingProduct(decision.label, true);
          if (!note) continue;
          asks.push({
            question: note,
            candidateIds: [],
            qty: null,
            unit: null,
            axis: null,
            query: decision.clause,
          });
          continue;
        }
        missing.push(decision.label);
        continue;
      }
      if (decision.kind === "add") {
        const same = cart.find((line) =>
          line.productId === decision.product.id && (line.variant ?? null) === (decision.variant ?? null),
        );
        if (same && /\b(otro|otra)\b/.test(foldAgent(decision.clause))) {
          cart = cart.map((line) => line.lineId === same.lineId ? { ...line, qty: line.qty + Math.max(1, decision.qty) } : line);
          changed = true;
          continue;
        }
        if (same) continue;
        if (input.store.hasProductList) {
          seq += 1;
          const verdict = validateToolCall({
            call: {
              id: `compose-${seq}`,
              name: "set_cart_line",
              arguments: {
                product_id: decision.product.id,
                qty: decision.qty,
                unit: decision.unit,
                variant: decision.variant,
              },
            },
            store: input.store,
            products,
            cart,
            pending,
            nextLineId: `l${seq}`,
            searches: [{ query: decision.clause, products: [decision.product] }],
            customerMessage: input.message,
          });
          if (!verdict.ok || !verdict.line) continue;
          cart = upsertLine(cart, verdict.line);
          coveredIds.add(decision.product.id);
          changed = true;
          continue;
        }
        seq += 1;
        cart = upsertLine(cart, lineFromDecision(`l${seq}`, decision));
        coveredIds.add(decision.product.id);
        changed = true;
        continue;
      }
      if (input.store.hasProductList ? clauseHeldInCart(decision.clause, cart) : uncoveredClauses(decision.clause, cart, "").length === 0) continue;
      if (decision.products.some((product) => coveredIds.has(product.id))) continue;
      const fit = input.store.hasProductList === true;
      const options = productsForOptions(decision.query, decision.products, fit);
      if (fit && options.length === 0) {
        asks.push({
          question: formatProductOptions(decision.query, [], false, true),
          candidateIds: [],
          qty: decision.qty,
          unit: decision.unit,
          axis: null,
          query: decision.clause,
        });
        continue;
      }
      const cut = options[0]?.name.replace(/\s+marinad[oa]s?\b/i, "").trim() || decision.query;
      const questionText = decision.marinade
        ? `❓ *¿${cut} marinada o normal?*\n\n_Responde marinada o normal. Si no, corrige o escribe cancelar._`
        : formatProductOptions(decision.query, options, false, fit);
      const ask: AgentClarification = {
        question: questionText,
        candidateIds: options.map((product) => product.id),
        qty: decision.qty,
        unit: decision.unit,
        axis: decision.marinade ? "marinade" : decision.products.length > 1 ? "size" : null,
        query: decision.clause,
      };
      for (const id of ask.candidateIds) coveredIds.add(id);
      asks.push(ask);
    }
    composedReply = decisions.some((decision) => decision.kind !== "skip");
    if (missing.length) {
      const note = missing.map((label) => formatMissingProduct(label, true)).filter(Boolean).join("\n\n");
      if (note && !asks.length && !question) aside = aside ? `${aside}\n\n${note}` : note;
    }
    // Lo que el modelo ya preguntó se queda. Aquí solo entra lo que dejó suelto.
    if (!input.pending && asks.length && !askedThisTurn) {
      // El orden del cliente gana. Una búsqueda suelta del modelo no se adelanta.
      // Si esa búsqueda ya traía más opciones del mismo producto, no se recortan.
      const [first, ...rest] = asks;
      const richer = Boolean(pending && foldAgent(pending.query ?? "") === foldAgent(first.query ?? "") && pending.candidateIds.length > 0);
      const head = richer && pending ? pending : first;
      question = head.question;
      pending = { ...head, queue: rest };
      finished = false;
    } else if (asks.length && !question) {
      const [first, ...rest] = asks;
      question = first.question;
      pending = { ...first, queue: [...(pending?.queue ?? []), ...rest] };
      finished = false;
    } else if (asks.length && pending) {
      pending = { ...pending, queue: dedupedQueue(pending, asks) };
      finished = false;
    }
  }
  if (
    !input.pending
    && !input.store.hasProductList
    && input.store.catalogMode !== "fixed"
    && input.store.category === "abarrotes"
    && !messageIsNotAnOrder(input.message)
    && !isCancelIntent(input.message)
  ) {
    const prepared = prepareQuoteItems([], input.message);
    const coveredBlob = foldAgent([
      question ?? "",
      ...(pending?.queue ?? []).map((item) => `${item.question} ${item.query ?? ""}`),
      ...cart.map((line) => `${line.name} ${line.freeText ?? ""}`),
    ].join(" "));
    const extraAsks: AgentClarification[] = [];
    for (const item of prepared) {
      const tokens = contentTokens(item.nombre_producto).filter((token) => token.length >= 4);
      if (tokens.length > 0 && tokens.every((token) => coveredBlob.includes(token))) continue;
      if (quoteItemNeedsDetail(item)) {
        const text = quoteQuestionForItems([item]);
        if (!text) continue;
        extraAsks.push({
          question: text,
          candidateIds: [],
          qty: typeof item.cantidad === "number" ? item.cantidad : null,
          unit: null,
          axis: null,
          query: item.nombre_producto,
        });
        continue;
      }
    }
    if (extraAsks.length) {
      const attached = withQueue(question ? pending : null, extraAsks);
      if (attached.question) {
        question = attached.question;
        pending = attached.pending;
        finished = false;
      }
    }
  }
  if (!input.pending && pending) {
    pending = dropCoveredQuestions(pending, cart, input.store.hasProductList === true);
    question = pending?.question ?? null;
  }
  const modelSilent = !trace.some((entry) => entry.ok);
  const heardLines = orderClauses(input.message).filter((clause) => looksLikeProductAsk(clause));
  if (
    modelSilent
    && input.cart.length === 0
    && cart.length === 0
    && !question
    && !pending
    && heardLines.length >= 2
    && !messageIsNotAnOrder(input.message)
    && !isCancelIntent(input.message)
  ) {
    const asks: AgentClarification[] = [];
    const listed = input.store.hasProductList === true || input.store.catalogMode === "fixed";
    for (const clause of heardLines) {
      if (listed) {
        const found = await find(clause);
        const decision = decideClause(clause, found.length ? found : products, input.store);
        if (decision.kind === "add") {
          seq += 1;
          if (input.store.hasProductList) {
            const verdict = validateToolCall({
              call: {
                id: `fallback-${seq}`,
                name: "set_cart_line",
                arguments: { product_id: decision.product.id, qty: decision.qty, unit: decision.unit, variant: decision.variant },
              },
              store: input.store,
              products,
              cart,
              pending,
              nextLineId: `l${seq}`,
              searches: [{ query: decision.clause, products: [decision.product] }],
              customerMessage: input.message,
            });
            if (verdict.ok && verdict.line) {
              cart = upsertLine(cart, verdict.line);
              changed = true;
              continue;
            }
          } else {
            cart = upsertLine(cart, lineFromDecision(`l${seq}`, decision));
            changed = true;
            continue;
          }
        }
        if (decision.kind === "ask" && decision.products.length) {
          const fit = input.store.hasProductList === true;
          const options = productsForOptions(decision.query, decision.products, fit);
          const shown = options.length ? options : decision.products.slice(0, 5);
          asks.push({
            question: decision.marinade
              ? `❓ *¿${shown[0]?.name.replace(/\s+marinad[oa]s?\b/i, "").trim() || clause} marinada o normal?*\n\n_Responde marinada o normal. Si no, corrige o escribe cancelar._`
              : formatProductOptions(decision.query, shown, false, fit),
            candidateIds: shown.map((product) => product.id),
            qty: decision.qty,
            unit: decision.unit,
            axis: decision.marinade ? "marinade" : null,
            query: decision.clause,
          });
          continue;
        }
        if (decision.kind === "missing") {
          const note = formatMissingProduct(decision.label, true);
          if (note) {
            asks.push({ question: note, candidateIds: [], qty: null, unit: null, axis: null, query: decision.clause });
          }
        }
        continue;
      }
      if (input.store.category !== "abarrotes") continue;
      seq += 1;
      const verdict = validateToolCall({
        call: { id: `fallback-${seq}`, name: "set_cart_line", arguments: { free_text: clause, qty: 1, unit: "pz" } },
        store: input.store,
        products,
        cart,
        pending,
        nextLineId: `l${seq}`,
        searches,
        customerMessage: input.message,
      });
      if (verdict.ok && verdict.line) {
        cart = upsertLine(cart, verdict.line);
        changed = true;
        continue;
      }
      const prepared = prepareQuoteItems([], clause);
      const detail = quoteQuestionForItems(prepared);
      if (detail) {
        asks.push({
          question: detail,
          candidateIds: [],
          qty: typeof prepared[0]?.cantidad === "number" ? prepared[0].cantidad : null,
          unit: null,
          axis: null,
          query: prepared[0]?.nombre_producto || clause,
        });
      }
    }
    if (asks.length && !question) {
      const [first, ...rest] = asks;
      question = first.question;
      pending = { ...first, queue: rest };
      finished = false;
    } else if (cart.length === 0 && !question) {
      const lines = heardLines.map((line, index) => `${index + 1}. *${line}*`).join("\n");
      question = `🛒 *Vi estos productos:*\n\n${lines}\n\n_Responde sí si están bien, o dime cuál cambio._`;
      pending = { question, candidateIds: [], qty: null, unit: null, axis: null, query: heardLines[0] ?? null };
      finished = false;
    }
  }
  if (stalled && !question && !composedReply) {
    question = "No me quedó claro. Dime un producto, con marca o tamaño.";
    pending = { question, candidateIds: [], qty: null, unit: null, axis: null };
    finished = false;
  }
  if (question) finished = false;
  if (input.store.hasProductList && input.pending && !question && !input.awaitingList) {
    question = pending?.question ?? input.pending.question;
    pending = pending ?? input.pending;
    finished = false;
  }
  if (changed && !question) pending = null;
  if (question) {
    const fromText = pendingFromListedOptions(question, searches, input.store.hasProductList === true);
    if (fromText && (!pending || foldAgent(pending.question) !== foldAgent(question))) {
      pending = { ...fromText, queue: pending?.queue ?? [] };
    }
  }
  if (finished && !question) pending = null;
  if (input.store.hasProductList && pending && !input.pending && !progressLine(pending.question)) {
    const settled = Math.max(0, cart.length - input.cart.length);
    const items = dedupeChain([pending, ...(pending.queue ?? [])]);
    const announced = Math.max(...items.map((item) => announcedTotal(item.question)), 0);
    const total = Math.max(announced, settled + items.length);
    const stamped = items.map((item, index) => ({
      ...item,
      question: withProgress(item.question, settled + index + 1, total),
    }));
    const [first, ...rest] = stamped;
    if (first) {
      pending = { ...first, queue: rest };
      question = pending.question;
    }
  }
  if (input.store.hasProductList && pending) {
    const shown = questionsWithOptions(pending, products, true);
    if (shown) question = shown;
    else if (!/1\. \*/.test(question ?? "")) {
      const label = pending.query || "";
      const note = formatMissingProduct(label, true);
      aside = aside ? `${aside}\n\n${note}` : note;
      question = null;
      pending = null;
    }
  }
  if (question && aside && /[?¿]|no contamos/i.test(aside)) aside = null;
  const lastBot = [...input.history].reverse().find((turn) => turn.role === "assistant")?.text?.trim() ?? "";
  let reply = renderAgentReply({
    store: input.store,
    cart,
    question: question ?? (finished ? null : pending?.question ?? null),
    aside,
  });
  if (lastBot && foldAgent(reply) === foldAgent(lastBot)) {
    const next = pending?.queue?.[0];
    if (next && foldAgent(next.question) !== foldAgent(lastBot)) {
      pending = { ...next, queue: pending?.queue?.slice(1) ?? [] };
      question = next.question;
    } else {
      question = null;
      pending = null;
    }
    reply = renderAgentReply({ store: input.store, cart, question, aside });
    if (foldAgent(reply) === foldAgent(lastBot)) {
      reply = `${reply}\n\n_Si ya está bien, responde sí. Si no, dime qué le cambio o escribe cancelar._`;
    }
  }
  return finish({
    cart,
    pending: finished ? null : pending,
    reply,
    confirmedList: false,
    model: modelName,
  });
}
