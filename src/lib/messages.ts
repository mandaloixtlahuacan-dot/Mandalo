import { z } from "zod";
import type { UnsupportedMedia } from "@/lib/inboundMessage";
import { normalizeCoverageCoords } from "@/lib/services/geo";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { canonicalCustomerPhone, phoneVariants } from "@/lib/app/phone";
import { normalizePhone } from "@/lib/roles";

const ORDER_PHASES = new Set(["categoria", "tienda", "ejemplo", "pedido", "ubicacion", "resumen"]);

export type ChatMessageRole = "cliente" | "bot";

export type ChatHistoryItem = {
  texto: string;
  estado: ChatMessageRole;
  created_at: string;
};

export type IncomingWhatsAppMessage = {
  from: string;
  body: string;
  raw: unknown;
  location?: { latitude: number; longitude: number };
  /** Adjunto que no se lee como pedido. La ubicación sigue en `location`. */
  mediaKind?: UnsupportedMedia | null;
  /** Ubicación en tiempo real de Whapi. No se guarda como pin. */
  liveLocation?: boolean;
  /** El tipo era location pero no traía coordenadas. */
  locationAttempt?: boolean;
};

// Nota: Whapi.cloud entrega la ubicación anidada en message.location.{latitude,longitude} —
// distinto de este shape plano. La normalización real (leer el payload nativo de Whapi y
// aplanarlo a { data: { from, body, latitude, longitude } }) vive en /api/webhook/route.ts
// (extractWaapiLocation). Este parser solo consume el shape ya normalizado.
const incomingSchema = z
  .object({
    from: z.string().min(3).optional(),
    body: z.string().min(1).optional(),
    latitude: z.coerce.number().optional(),
    longitude: z.coerce.number().optional(),
    data: z
      .object({
        from: z.string().min(3).optional(),
        body: z.string().min(1).optional(),
        latitude: z.coerce.number().optional(),
        longitude: z.coerce.number().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export function parseIncomingWhatsAppMessage(payload: unknown): IncomingWhatsAppMessage {
  const parsed = incomingSchema.parse(payload);
  const from = parsed.from ?? parsed.data?.from;
  const body = parsed.body ?? parsed.data?.body;
  if (!from || !body) throw new Error("Payload inválido. Se esperaba {from, body}.");

  const latitude = parsed.data?.latitude ?? parsed.latitude;
  const longitude = parsed.data?.longitude ?? parsed.longitude;
  const location =
    typeof latitude === "number" && typeof longitude === "number"
      ? normalizeCoverageCoords(latitude, longitude) ?? undefined
      : undefined;

  return { from, body, raw: payload, location };
}

// El historial de chat vive en clientes.metadata_json.chat_history (un
// arreglo acotado), no en una tabla de pedidos: el cliente puede platicar
// (saludo, small talk) sin tener un pedido activo, así que no puede depender
// de que exista una fila de pedido. Reemplaza a la tabla legacy `pedidos`
// (que mezclaba mensajes de chat con filas de orden) y al espejo en
// pedido_mensajes que hacía dualWrite.ts.
const CHAT_HISTORY_STORAGE_LIMIT = 30;

type ClienteCopy = { telefono: string; metadata: Record<string, unknown> };

export function customerRecordKeys(raw: string): string[] {
  return phoneVariants(raw).filter((key) => key.length >= 10);
}

function asMetadata(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

export function historyFromMetadata(metadata: Record<string, unknown>): ChatHistoryItem[] {
  return Array.isArray(metadata.chat_history) ? (metadata.chat_history as ChatHistoryItem[]) : [];
}

/** Une el chat de 52… y 521… sin repetir el mismo mensaje. */
export function mergeChatHistories(groups: ChatHistoryItem[][]): ChatHistoryItem[] {
  const sorted = groups.flat().sort((left, right) => String(left.created_at).localeCompare(String(right.created_at)));
  const seen = new Set<string>();
  const merged: ChatHistoryItem[] = [];
  for (const item of sorted) {
    const key = `${item.created_at}|${item.estado}|${item.texto}`;
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged.slice(-CHAT_HISTORY_STORAGE_LIMIT);
}

async function loadClienteCopies(raw: string): Promise<ClienteCopy[]> {
  const keys = customerRecordKeys(raw);
  if (!keys.length) return [];
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("clientes").select("telefono, metadata_json").in("telefono", keys);
  if (error) throw error;
  return (data ?? []).map((row) => {
    const record = row as { telefono?: unknown; metadata_json?: unknown };
    return { telefono: String(record.telefono ?? ""), metadata: asMetadata(record.metadata_json) };
  });
}

function preferredCopy(copies: ClienteCopy[], canonical: string): ClienteCopy | null {
  return (
    copies.find((row) => row.telefono === canonical && row.metadata.order_phase) ??
    copies.find((row) => row.metadata.order_phase) ??
    copies.find((row) => row.telefono === canonical) ??
    copies[0] ??
    null
  );
}

async function getClienteMetadata(telefono: string): Promise<Record<string, unknown>> {
  const copies = await loadClienteCopies(telefono);
  const canonical = canonicalCustomerPhone(telefono) || telefono;
  const preferred = preferredCopy(copies, canonical);
  const metadata = { ...(preferred?.metadata ?? {}) };
  metadata.chat_history = mergeChatHistories(copies.map((row) => historyFromMetadata(row.metadata)));
  return metadata;
}

export async function saveChatMessage(params: {
  telefono: string;
  texto: string;
  estado: ChatMessageRole;
}): Promise<void> {
  const telefono = canonicalCustomerPhone(params.telefono);
  if (!telefono) return;

  const supabase = getSupabaseAdmin();
  const metadata = await getClienteMetadata(telefono);
  const history = Array.isArray(metadata.chat_history) ? (metadata.chat_history as ChatHistoryItem[]) : [];
  const entry: ChatHistoryItem = {
    texto: params.texto,
    estado: params.estado,
    created_at: new Date().toISOString(),
  };
  const nextHistory = [...history, entry].slice(-CHAT_HISTORY_STORAGE_LIMIT);

  const { error } = await supabase
    .from("clientes")
    .upsert(
      { telefono, metadata_json: { ...metadata, chat_history: nextHistory } },
      { onConflict: "telefono" },
    );
  if (error) throw error;
}

// Retención (CLAUDE.md Sección 4 / brief Sección 3): "no se guarda nada del
// cliente entre pedidos — al cerrar un pedido, el chat se reinicia por
// completo". Se llama junto con la eliminación del pedido al llegar a un
// estado terminal (ver pedidoRepositoryV2.finalizePedidoRetention).
export async function resetChatHistory(telefono: string): Promise<void> {
  const copies = await loadClienteCopies(telefono);
  if (!copies.length) return;
  const supabase = getSupabaseAdmin();
  for (const row of copies) {
    const { error } = await supabase
      .from("clientes")
      .update({ metadata_json: { ...row.metadata, chat_history: [], order_phase: "categoria", order_niche: null } })
      .eq("telefono", row.telefono);
    if (error) throw error;
  }
}

export type OrderCursor = { phase: string | null; nicheId: string | null };

export async function readOrderCursor(telefono: string): Promise<OrderCursor> {
  const normalized = normalizePhone(String(telefono ?? ""));
  if (!normalized) return { phase: null, nicheId: null };
  const metadata = await getClienteMetadata(normalized);
  const phase = String(metadata.order_phase ?? "");
  const niche = String(metadata.order_niche ?? "").trim();
  return {
    phase: ORDER_PHASES.has(phase) ? phase : null,
    nicheId: niche || null,
  };
}

export async function writeOrderCursor(telefono: string, phase: string, nicheId: string | null): Promise<void> {
  const tel = canonicalCustomerPhone(telefono);
  if (!tel || !ORDER_PHASES.has(phase)) return;
  const supabase = getSupabaseAdmin();
  const metadata = await getClienteMetadata(tel);
  const { error } = await supabase.from("clientes").upsert(
    { telefono: tel, metadata_json: { ...metadata, order_phase: phase, order_niche: nicheId } },
    { onConflict: "telefono" },
  );
  if (error) throw error;
}

/** Cancelación: el siguiente texto libre cae en el menú de categorías. */
export async function resetCustomerToCategoryMenu(telefono: string, botText: string): Promise<void> {
  const tel = canonicalCustomerPhone(telefono);
  if (!tel) return;
  const supabase = getSupabaseAdmin();
  const metadata = await getClienteMetadata(tel);
  const history = Array.isArray(metadata.chat_history) ? (metadata.chat_history as ChatHistoryItem[]) : [];
  const entry: ChatHistoryItem = { texto: botText, estado: "bot", created_at: new Date().toISOString() };
  const { error } = await supabase.from("clientes").upsert(
    {
      telefono: tel,
      metadata_json: {
        ...metadata,
        chat_history: [...history, entry].slice(-CHAT_HISTORY_STORAGE_LIMIT),
        order_phase: "categoria",
        order_niche: null,
      },
    },
    { onConflict: "telefono" },
  );
  if (error) throw error;
}

export async function fetchRecentChatHistory(
  telefono: string,
  limit = 10,
): Promise<ChatHistoryItem[]> {
  const normalized = normalizePhone(String(telefono ?? ""));
  if (!normalized) return [];

  const metadata = await getClienteMetadata(normalized);
  const history = Array.isArray(metadata.chat_history) ? (metadata.chat_history as ChatHistoryItem[]) : [];

  // Mismo contrato que antes: más reciente primero.
  return history.slice(-limit).reverse();
}

// Respaldo determinista de BLOQUE 7 del prompt (no basta con pedirle a la IA
// que no lo haga — ya nos costó dos incidentes en producción confirmarlo: el
// bug de "COTIZAR" en customer_reply de agosto 2026, y este, donde la IA le
// dijo al cliente "Tu pedido está confirmado" dos noches antes de que el
// pedido llegara de verdad a confirmacion_cliente). Se usa solo en la rama
// donde ya sabemos que el backend NO considera el pedido listo
// (!readyForConfirmation) — si la IA de todos modos suena a que ya se
// confirmó, no se intenta arreglar el texto a medias, se reemplaza entero por
// un mensaje neutral real.
const FALSE_CONFIRMATION_REGEX =
  /pedido\s+(ya\s+)?(está|esta|qued[oó])\s+(confirmado|list[oa]|hecho)|\bpedido\s+(confirmado|list[oa])\b|\bya\s+(qued[oó]|est[áa])\s+confirmado/i;

export function containsFalseConfirmationClaim(text: string): boolean {
  return FALSE_CONFIRMATION_REGEX.test(String(text ?? ""));
}

export function sanitizeCustomerReply(text: string): string {
  let t = String(text ?? "");
  // Quitar fences y bloques tipo JSON que se hayan colado
  t = t.replace(/```[\s\S]*?```/g, " ");
  t = t.replace(/\{[\s\S]*\}/g, " ");
  // Quitar la palabra "json" si se coló
  t = t.replace(/\bjson\b/gi, " ");
  // Conserva saltos de línea (listas). Solo aplana espacios dentro de cada línea.
  return t
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n")
    .map((line) => line.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Una pregunta nunca es una confirmación, aunque de paso mencione una
// palabra de confirmación (ej. "antes de confirmar, hasta dónde tienes
// servicio" contiene "confirmar" pero es una pregunta real, no un sí — bug
// reportado en producción agosto 2026: el pedido avanzaba solo). Se revisa
// el texto ORIGINAL, sin quitar acentos: en español el acento es justo lo
// que distingue la forma interrogativa de la palabra común (cómo/como,
// cuándo/cuando, dónde/donde, qué/que) — normalizar antes perdería esa señal.
const QUESTION_WORDS_REGEX =
  /\b(qué|cómo|cuándo|dónde|adónde|cuál|cuáles|cuánto|cuánta|cuántos|cuántas|quién|quiénes)\b/i;

// Un "ok" o un "sí" que trae corrección no cierra el pedido. "OK, pero te
// equivocaste…" en confirmacion_cliente se estaba yendo como SÍ y la tienda
// recibía el mandado mal armado. Solo confirma la aceptación limpia.
const ORDER_CHANGE_REGEX =
  /\b(pero|equivoc\w*|quit[aeo]\w*|quiet\w*|kita\w*|cambi\w*|corrig\w*|no es|no era|no son|no eran|en vez de|en lugar de|nomas que|solo que|solamente que|nada mas que|unicamente que)\b|\bera\b|\besta mal\b/;

// «Sí, solamente te faltó…», «y te faltaron…», «agrega», «añade» y «también
// quiero» suman o cambian el mandado. No son el SÍ limpio que pide el GPS.
// «faltaron» no cabe en falto\w* (empieza con falta) ni en falta suelta.
const ADD_PRODUCT_REGEX =
  /\b(falto\w*|faltaron|faltan|faltaba|faltaban|agrega\w*|anade\w*|anadir|tambien quiero|solamente te)\b|\b(?:te|me|le|nos|les) falta\w*/;

// Sumar una pieza, cambiar la cantidad o decir «ya no quiero este» también
// corrige la lista. «Otra vez la lista» no entra: «otra» no va seguida de «vez».
const LIST_EDIT_REGEX =
  /\botr[oa]s?\b(?!\s+vez)|\b(?:una|otro|otra)\s+mas\b|\bagregale\b|\bponle\b|\bsumale\b|\bya no quiero\b|\bque sean\b|\bmejor sean\b|\bdejalo en\b|\bdejala en\b|\bsolo una pieza\b|\bquiero una pieza\b|\bno es caja\b/;

export function messageCorrectsOrder(text: string): boolean {
  const raw = String(text ?? "").trim();
  if (!raw) return false;
  const normalized = normalizeMessageIntentText(raw);
  return ORDER_CHANGE_REGEX.test(normalized) || ADD_PRODUCT_REGEX.test(normalized) || LIST_EDIT_REGEX.test(normalized);
}

// "pásame la lista" / "otra vez la lista" pide el mandado anotado, no el menú
// de la tienda ni la ubicación. Se revisa el texto ya sin acentos.
export function isProductListRequest(text: string): boolean {
  const raw = String(text ?? "").trim();
  if (!raw) return false;
  const t = normalizeMessageIntentText(raw)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!t || /\bmenu\b/.test(t)) return false;
  const asksAgain =
    /\b(pasame|pasas|pasar|pasa|mandame|manda|repite|repiteme|repetir|otra vez|de nuevo|me puedes|puedes pasar)\b/.test(t);
  const aboutList = /\b(lista|pedido|productos)\b/.test(t);
  if (asksAgain && aboutList) return true;
  return /\bque pedi\b/.test(t) || /\bque llevo\b/.test(t);
}

export type ProductListReplyKind = "confirm" | "cancel" | "revise" | "relist" | "ignore";

// En «OK, pediste… ¿están bien?»: un SÍ limpio sigue a la dirección, un No
// cancela, y un SÍ que agrega o corrige (faltó, agrega, añade, también
// quiero, solamente te…) se aplica y se vuelve a listar. Pedir la lista
// otra vez la reenvía. El GPS solo llega después del SÍ limpio.
/**
 * El cliente ya vio «¿Están bien estos productos?».
 * Un sí, «así está bien», «ok sí» o un «1» confirman la lista.
 * El «1» solo vale aquí: en una pregunta con opciones sigue eligiendo la primera.
 */
export function confirmsShownProductList(text: string): boolean {
  if (classifyProductListReply(text) === "confirm") return true;
  const core = normalizeMessageIntentText(String(text ?? ""))
    .replace(/\p{Extended_Pictographic}/gu, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return core === "1";
}

export function classifyProductListReply(text: string): ProductListReplyKind {
  if (isProductListRequest(text)) return "relist";
  if (isBareOrderRejection(text)) return "cancel";
  if (isYesConfirmation(text) || isProductListYes(text)) return "confirm";
  if (messageCorrectsOrder(text)) return "revise";
  return "ignore";
}

export function isYesConfirmation(text: string): boolean {
  const raw = String(text ?? "").trim();
  if (!raw) return false;
  if (/[?¿]/.test(raw) || QUESTION_WORDS_REGEX.test(raw)) return false;
  if (messageCorrectsOrder(raw)) return false;

  // Un emoji solo, o un "ajá", no es el sí. Tampoco una frase que de paso
  // traiga "si" ("quiero saber si tienen coca"). Tiene que ser la aceptación
  // completa: sí, ok, va, confirmo, dale, de acuerdo, visto bueno.
  const stripped = raw.replace(/\p{Extended_Pictographic}/gu, " ").replace(/[¡!.,]+/g, " ").trim();
  if (!stripped) return false;
  const core = normalizeMessageIntentText(stripped)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(por favor|porfa|gracias)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return /^(si|ok|va|confirmo|confirmar|dale|de acuerdo|visto bueno|si estan bien|si esta bien|si asi esta bien|asi esta bien|si todo bien|si correcto|correcto|si ya)$/.test(
    core,
  );
}

const PRODUCT_LIST_YES_FILLER = new Set([
  "mi", "pedido", "todo", "asi", "bien", "esta", "estan", "ya", "eso", "es", "el", "la", "los", "las",
  "productos", "producto", "lista", "gracias", "porfa", "por", "favor", "que", "de", "acuerdo", "muy",
  "mero", "dejalo", "dejala", "anda", "andale",
]);

const PRODUCT_LIST_YES_ROOTS = new Set([
  "si", "sip", "simon", "ok", "okey", "va", "sale", "ya", "listo", "asi", "correcto", "perfecto",
  "dale", "andale", "confirmo", "confirmar", "acuerdo",
]);

function productListYesDistance(left: string, right: string): number {
  if (Math.abs(left.length - right.length) > 2) return 3;
  const prev = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i++) {
    let corner = prev[0];
    prev[0] = i;
    for (let j = 1; j <= right.length; j++) {
      const upper = prev[j];
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, corner + cost);
      corner = upper;
    }
  }
  return prev[right.length];
}

function foldProductListYesToken(token: string): string {
  const collapsed = token.replace(/(.)\1{2,}/g, "$1");
  if (/^si+$/.test(collapsed)) return "si";
  if (collapsed === "vien" || collapsed === "bn" || collapsed === "bine") return "bien";
  if (collapsed === "ta" || collapsed === "sta") return "esta";
  if (collapsed === "okey" || collapsed === "okay") return "ok";
  if (collapsed === "simon" || collapsed === "simón") return "simon";
  if (collapsed === "andale" || collapsed === "andalee") return "andale";
  return collapsed;
}

/**
 * Sí de la lista de productos, más amplio que el del ticket final.
 * «Si está bien mi pedido» confirma la lista. El precio final sigue con
 * isYesConfirmation, que no se afloja aquí.
 */
/**
 * «Sí, qué tal lo realiza que sigues con el pedido» confirma la lista.
 * Un sí que agrega, quita o nombra otro producto no: eso se anota.
 */
export function isAffirmativeChatter(text: string): boolean {
  const raw = String(text ?? "").trim();
  if (!raw || /[?]/.test(raw) || isBareOrderRejection(raw) || messageCorrectsOrder(raw)) return false;
  const stripped = raw.replace(/\p{Extended_Pictographic}/gu, " ").replace(/[¡!.,;:]+/g, " ").trim();
  if (!stripped) return false;
  const core = normalizeMessageIntentText(stripped)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(por favor|porfa|gracias)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!/^(si|sip|simon|ok|okey|va|sale|dale|andale|confirmo|confirmar)\b/.test(core)) return false;
  if (/\b(quiero|quisiera|dame|traeme|anota|pido|ponme|agrega|anade|quita|cambia|tambien|falta|faltan|faltaron)\b/.test(core)) {
    return false;
  }
  if (/\b(un|una|unos|unas|dos|tres|cuatro|cinco)\s+\p{L}{3,}/u.test(core)) return false;
  if (/\b(como|cuando|donde|cual|cuales|cuanto|quien)\b/.test(core)) return false;
  const rest = core.replace(/^(si|sip|simon|ok|okey|va|sale|dale|andale|confirmo|confirmar)\b/, "").trim();
  // «sí el 2» o «sí la coca» elige la opción. No es charla.
  if (/^(?:el|la|los|las|del|de|opcion|numero|\d+)\b/.test(rest)) return false;
  return rest.length > 0;
}

export function isProductListYes(text: string): boolean {
  const raw = String(text ?? "").trim();
  if (!raw) return false;
  if (isAffirmativeChatter(raw)) return true;
  if (/[?¿]/.test(raw) || QUESTION_WORDS_REGEX.test(raw)) return false;
  if (messageCorrectsOrder(raw) || isBareOrderRejection(raw)) return false;

  const stripped = raw.replace(/\p{Extended_Pictographic}/gu, " ").replace(/[¡!.,;:]+/g, " ").trim();
  if (!stripped) return false;
  const core = normalizeMessageIntentText(stripped)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(por favor|porfa|gracias)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!core || /^no\b/.test(core)) return false;
  if (/\d/.test(core)) return false;

  const tokens = core.split(" ").filter(Boolean).map(foldProductListYesToken);
  if (!tokens.length) return false;
  const known = (token: string) =>
    PRODUCT_LIST_YES_FILLER.has(token) ||
    PRODUCT_LIST_YES_ROOTS.has(token) ||
    (token.length >= 4 &&
      [...PRODUCT_LIST_YES_FILLER, ...PRODUCT_LIST_YES_ROOTS].some(
        (word) => word.length >= 4 && productListYesDistance(token, word) <= 1,
      ));
  if (tokens.some((token) => !known(token))) return false;

  const roots = tokens.filter((token) => PRODUCT_LIST_YES_ROOTS.has(token));
  if (roots.length) return true;
  const hasBien = tokens.includes("bien");
  if (hasBien && tokens.some((token) => token === "esta" || token === "estan" || token === "todo" || token === "asi" || token === "pedido")) {
    return true;
  }
  return tokens.includes("todo") && tokens.some((token) => token === "es" || token === "eso");
}

export type OrderingGateStep = "product_list" | "final_ticket";

/**
 * El texto del modelo no mueve el pedido. Solo un sí limpio del cliente
 * pasa de la lista a la ubicación, o del ticket a la tienda.
 * `modelClaimsReady` se ignora a propósito: si el modelo dice que ya quedó,
 * esta función sigue mirando el mensaje del cliente.
 */
export function orderingStepAfterCustomer(params: {
  step: OrderingGateStep;
  customerMessage: string;
  modelClaimsReady?: boolean;
}): "stay" | "location" | "store" {
  void params.modelClaimsReady;
  if (!isYesConfirmation(params.customerMessage)) return "stay";
  return params.step === "product_list" ? "location" : "store";
}

// Frases de duda/pausa que NO son un rechazo — un cliente que dice "no sé"
// o "dame un momento" está pidiendo tiempo, no cancelando. Se revisan antes
// que cualquier patrón de "no" para no confundir una cosa con la otra.
const NO_HESITATION_PHRASES = [
  "no se",
  "no puedo",
  "no todavia",
  "no ahorita",
  "no por ahora",
  "espera",
  "un momento",
  "dame un momento",
  "dame un minuto",
  "dame chance",
];

// Simétrico a isYesConfirmation — usado en pasos de sí/no puntuales (ej.
// confirmar el precio final) donde CUALQUIER respuesta que no sea un SÍ
// claro se quedaba atorada repitiendo un mensaje de "procesando" para
// siempre (bug real en producción agosto 2026: un "No" o "no lo quiero"
// nunca cancelaba el pedido ni le decía nada útil al cliente). No es lo
// mismo que isCancelIntent (esa dispara desde CUALQUIER punto de la
// conversación, no solo respondiendo una pregunta puntual) — aunque la
// incluye como caso positivo.
export function isNoConfirmation(text: string): boolean {
  const raw = String(text ?? "").trim();
  if (!raw) return false;
  if (/[?¿]/.test(raw) || QUESTION_WORDS_REGEX.test(raw)) return false;

  const t = normalizeMessageIntentText(raw);
  if (NO_HESITATION_PHRASES.some((phrase) => t.includes(phrase))) return false;
  if (isCancelIntent(raw)) return true;

  return /^no\b/.test(t) || t.includes("no lo quiero") || t.includes("no gracias") || t.includes("mejor no") || t === "ya no";
}

// "No" y "no está correcto" en la lista de productos o en el primer resumen
// (confirmacion_cliente) cancelan el pedido. Una corrección con contenido
// ("no, sepáralos", "quita el frijol") no entra: eso se edita. "cancela" y
// "pedido nuevo" tampoco: ya los atiende isCancelIntent / isNewOrderIntent
// antes, desde cualquier punto del flujo. No sustituye a isNoConfirmation
// en confirmado_tiendas ni en ajuste_producto.
export function isBareOrderRejection(text: string): boolean {
  const raw = String(text ?? "").trim();
  if (!raw) return false;
  if (/[?¿]/.test(raw) || QUESTION_WORDS_REGEX.test(raw)) return false;
  if (isCancelIntent(raw) || isNewOrderIntent(raw)) return false;

  const t = normalizeMessageIntentText(raw)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (NO_HESITATION_PHRASES.some((phrase) => t.includes(phrase))) return false;
  // "no es" en general es una corrección ("no es eso"), pero "no es correcto"
  // y "no está correcto" son un rechazo del resumen, no un arreglo.
  if (/^(no|nel|nop|nope)$/.test(t)) return true;
  if (/^no (esta|es|estan|son) (correcto|correctos|correcta|correctas|bien)$/.test(t)) return true;
  if (/^(esta|estan) mal$/.test(t) || t === "incorrecto") return true;
  if (messageCorrectsOrder(raw)) return false;

  const leftover = t
    .replace(
      /\b(no|nel|nop|nope|gracias|quiero|lo|ya|mejor|esta|estan|es|son|correcto|correctos|correcta|correctas|bien|mal|incorrecto|eso)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  if (leftover.length > 0) return false;

  return /^(no|nel|nop|nope)\b/.test(t) || /^(esta|estan) mal$/.test(t) || t === "incorrecto";
}

export function normalizeMessageIntentText(text: string): string {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function isNewOrderIntent(text: string): boolean {
  const t = normalizeMessageIntentText(text);
  return (
    t === "nuevo" ||
    t.includes("pedido nuevo") ||
    t.includes("nuevo pedido") ||
    t.includes("quiero empezar uno nuevo") ||
    t.includes("quiero un pedido nuevo") ||
    t.includes("reiniciar") ||
    t.includes("reinicio") ||
    t.includes("reset") ||
    t.includes("empezar de cero") ||
    t.includes("empecemos de cero") ||
    t.includes("empezar desde cero") ||
    t === "empezar de nuevo" ||
    t === "empieza de nuevo" ||
    t === "volver a empezar" ||
    t === "inicio" ||
    t === "al inicio"
  );
}

// Cancelación en lenguaje natural (CLAUDE.md Sección 5: "la cancelación es
// gratuita solo antes de que la tienda confirme el precio"). Antes solo el
// hard-reset con la frase exacta "pedido nuevo"/"reiniciar" cancelaba algo —
// un cliente real dice "ya no lo quiero", no esa frase específica.
// "cancel"/"anular" como raíz cubre todas las conjugaciones normales
// (cancelar/cancela/cancelalo/cancele/cancelo, anular/anula/anúlalo) sin
// tener que listar cada una — mismo estilo de heurística por substring que
// el resto de este archivo.
// «candela» y «cansela» son dedos de cancela. «canela» es un producto cuando
// el resto del mensaje lo dice claro (canela en polvo, quiero canela).
const LOOSE_CANCEL_TARGETS = ["cancelar", "cancela", "cancelo", "cancele", "canselar", "cansela", "canselo", "candela", "candelar"];

function editDistance(left: string, right: string): number {
  const prev = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let diagonal = prev[0];
    prev[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const next = prev[j];
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diagonal + cost);
      diagonal = next;
    }
  }
  return prev[right.length];
}

function looseCancelWord(word: string): boolean {
  if (word === "canela" || word === "canelas") return false;
  if (LOOSE_CANCEL_TARGETS.includes(word)) return true;
  if (!word.startsWith("ca") || word.length < 6 || word.length > 9) return false;
  if (!/(?:ncel|nsel|msel|ndel)/.test(word)) return false;
  return LOOSE_CANCEL_TARGETS.some(
    (target) => Math.abs(target.length - word.length) <= 1 && editDistance(word, target) <= 1,
  );
}

function looseCancelCommand(text: string): boolean {
  if (/\bborrar todo\b/.test(text) || /\breiniciar\b/.test(text) || text === "reinicio") return true;
  const words = text.split(" ").filter(Boolean);
  if (!words.some(looseCancelWord)) return false;
  const leftover = words.filter((word) => !looseCancelWord(word) && !/^(?:el|la|los|las|un|una|pedido|por|favor|porfa|todo|ya|me|porfavor)$/.test(word));
  if (leftover.some((word) => word === "canela" || word === "canelas")) return false;
  return leftover.length === 0;
}

export function isCancelIntent(text: string): boolean {
  const t = normalizeMessageIntentText(text);
  if (looseCancelCommand(t)) return true;
  return (
    t.includes("cancel") ||
    t.includes("anular") ||
    t.includes("ya no lo quiero") ||
    t.includes("ya no quiero mi pedido") ||
    t.includes("ya no quiero el pedido") ||
    t.includes("ya no quiero continuar") ||
    t.includes("no quiero continuar") ||
    t.includes("no quiero seguir con") ||
    t.includes("olvidalo") ||
    t.includes("detener el pedido") ||
    t.includes("detener mi pedido") ||
    t.includes("ya no va") ||
    t.includes("ya no quiero nada") ||
    t === "ya no" ||
    t === "no quiero nada" ||
    /\bya no quiero (?:un|el|mi|este|ese) pedido\b/.test(t) ||
    /\bno quiero (?:un|el|mi|este|ese) pedido\b/.test(t) ||
    /\bno quiero pedir\b/.test(t) ||
    /\bya no quiero pedir\b/.test(t) ||
    (/\bcaro\b/.test(t) && /\b(?:no quiero|ya no)\b/.test(t))
  );
}

// Decisión del cliente ante un ajuste_producto (CLAUDE.md Sección 6 paso 5):
// "sin él/eso/ese" o "quítalo" significa continuar sin ese producto puntual —
// deliberadamente sin superponerse con isCancelIntent ("cancel"/"anular"),
// que ya tiene prioridad global y cancela el PEDIDO completo, no solo un
// producto. Cualquier otro texto en este estado se trata como el nombre del
// producto de reemplazo (ver handleAjusteProducto en mandaloFlow.ts).
export function isDropProductIntent(text: string): boolean {
  const t = normalizeMessageIntentText(text);
  return (
    /\bsin (el|el producto|eso|ese|esa|ello)\b/.test(t) ||
    t.includes("quitalo") ||
    t.includes("quita ese") ||
    t.includes("quita el producto") ||
    t.includes("borralo") ||
    t.includes("borra ese") ||
    t.includes("saquenlo") ||
    t.includes("saquenlo del pedido") ||
    t.includes("eliminalo") ||
    t.includes("no lo pongas") ||
    t.includes("mejor sin eso") ||
    t.includes("continua sin") ||
    t.includes("sigue sin")
  );
}

export function isConversationModeMessage(text: string): boolean {
  const t = normalizeMessageIntentText(text);
  // Heurística simple: mensajes emocionales o de charla general
  return (
    t.includes("estoy triste") ||
    t.includes("me siento") ||
    t.includes("como estas") ||
    t === "hola" ||
    t.startsWith("hola ") ||
    t.includes("buenos dias") ||
    t.includes("buenas tardes") ||
    t.includes("buenas noches") ||
    t.includes("gracias")
  );
}

// Escalamiento de quejas (brief sección 4 paso 9): "si hay una queja o algo
// salió mal, el bot escala directo al número de admin". Heurística de
// prioridad alta — se revisa antes que el resto del flujo, con o sin pedido
// activo (puede llegar después de que la retención ya borró el pedido).
export function isComplaintMessage(text: string): boolean {
  const t = normalizeMessageIntentText(text);
  return (
    t.includes("queja") ||
    t.includes("reclamo") ||
    t.includes("me quejo") ||
    t.includes("no llego") ||
    t.includes("nunca llego") ||
    t.includes("no me llego") ||
    t.includes("no ha llegado") ||
    t.includes("salio mal") ||
    /\besta mal\b/.test(t) ||
    t.includes("llego mal") ||
    t.includes("llego incompleto") ||
    t.includes("faltaron") ||
    t.includes("faltan productos") ||
    t.includes("cobraron mal") ||
    t.includes("me cobraron de mas") ||
    t.includes("no es lo que pedi") ||
    t.includes("hablar con alguien") ||
    t.includes("hablar con una persona") ||
    t.includes("atencion al cliente") ||
    t.includes("quiero hablar con el administrador") ||
    t.includes("pesimo") ||
    t.includes("terrible servicio")
  );
}

// «queja», «reclamo» o pedir una persona sigue siendo escalamiento aunque
// el mensaje también mencione el pedido. «te faltaron» durante la captura no.
const HUMAN_HELP_REGEX =
  /\b(queja|reclamo|me quejo|hablar con alguien|hablar con una persona|hablar con el administrador|atencion al cliente)\b/;

export function requestsHumanHelp(text: string): boolean {
  return HUMAN_HELP_REGEX.test(normalizeMessageIntentText(text));
}

// Durante la captura o la lista de productos, «Sí, pero te faltaron…» corrige
// el mandado. No se avisa al admin. Una queja de verdad (no llegó, cobraron
// mal, hablar con alguien) sí se escala, con o sin pedido abierto.
export function shouldEscalateComplaint(text: string, options?: { editingOrder?: boolean }): boolean {
  if (!isComplaintMessage(text)) return false;
  if (requestsHumanHelp(text)) return true;
  if (options?.editingOrder && messageCorrectsOrder(text)) return false;
  return true;
}

