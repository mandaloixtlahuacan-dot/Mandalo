import { z } from "zod";
import { readCatalogMenuPng } from "@/lib/catalogMenuImage";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { getChatCompletion, getOpenAIModel } from "@/lib/openaiClient";
import { buildMandaloSystemPrompt } from "@/lib/mandaloPrompt";
import { normalizeWhatsAppText, waapiSendImage, waapiSendText } from "@/lib/waapi";
import { customerFlowFallback, menuImageRecentlySent, outboundSendsLeft, recordMenuImage } from "@/lib/outboundGuard";
import { detectActorByPhone, ensureMxWhatsappIntl, normalizePhone } from "@/lib/roles";
import { priceCatalogOrder, type CatalogPriceRow } from "@/lib/catalogQuantities";
import {
  buildCatalog,
  catalogEngineIsLegacy,
  catalogEngineMode,
  runCatalogOrderTurn,
  type CartLine,
  type PendingCatalogAsk,
  type RawCatalogRow,
} from "@/lib/catalogOrder";
import { fold as foldCatalog } from "@/lib/catalogOrder/text";
import {
  agentLinesFromCatalogCart,
  agentLinesFromItems,
  agentPendingFromCatalog,
  agentPendingFromStoredAsk,
  agentProductsFromCatalog,
  catalogCartFromAgent,
  catalogPendingFromAgent,
  itemsFromAgentLines,
  orderAgentEnabled,
  runOrderAgentTurn,
  snapshotFieldsFromAgentPending,
} from "@/lib/orderAgent";
import { assembleCapturedItems } from "@/lib/orderGrounding";
import { formatNameQtyLine, joinBlocks } from "@/lib/messageStyle";
import { storeKindFromCategoria, type StoreKind } from "@/lib/customerUx";
import { ADDRESS_ASK_MESSAGE, buildCustomerMessage, createCaptureEngine, dispatchItemAlreadyShowsQty, extractCandidateItems, fixedCatalogStepAfterList, formatProductListConfirm, formatScheduledLocationAsk, isProductListConfirmMessage, type PedidoItemInput } from "@/lib/services/captureEngine";
import * as pedidoRepositoryV2 from "@/lib/repositories/pedidoRepositoryV2";
import { getAdminPhone } from "@/lib/repositories/configRepository";
import * as metricsRepository from "@/lib/repositories/metricsRepository";
import * as validationEngine from "@/lib/services/validationEngine";
import * as outboxRepository from "@/lib/repositories/outboxRepository";
import { createCourierCommandParser } from "@/lib/services/courierCommandParser";
import { buildEsperandoAperturaMetadata } from "@/lib/services/orderTimeouts";
import {
  checkMandaloSchedule,
  checkTiendaSchedule,
  describeHorarioTienda,
  formatHour12,
  MANDALO_HORA_APERTURA,
  MANDALO_HORA_CIERRE,
  parseDiasCerrado,
  type TiendaScheduleCheck,
} from "@/lib/services/businessHours";
import { askCustomerAboutRemovedItems, dispatchCotizacionToStore, finalizeStoreQuote } from "@/lib/services/storeDispatch";
import { cancelBecauseNoCourier, findAvailableCouriers, offerOrderToCouriers } from "@/lib/services/courierHandoff";
import {
  buildGreeting,
  formatComplaintFollowup,
  formatFiltrosNegocio,
  catalogMenuImageKind,
  catalogUsesMenuImage,
  classifyCustomerTurn,
  messageAddsCatalogItems,
  formatCatalogMenu,
  formatCatalogMenuCaption,
  UX_MENU_MARKER,
  formatCatalogFinalTicket,
  formatCatalogReceiptFee,
  formatCatalogAwaitingStore,
  formatQuoteOrderRegistered,
  formatStoreOkAck,
  STORE_CONFIRM_WAIT_NOTE,
  formatPreConfirmFeeNote,
  formatRunningTotal,
  matchCategoriasEnTexto,
  normalizeUxText,
  renderCustomerTurn,
  replyClaimsMissingMenu,
  restaurantCatalogStore,
  storeMentionedInMessage,
  storeSwitchFromCapture,
  type UxStore,
} from "@/lib/customerUx";
import {
  debePedirConfirmacionDePrecio,
  extraerAcuseOk,
  extraerComandoNoDisponible,
  extraerOrdenId,
  extraerPrecio,
  formatMoney,
  mensajeTiendaPrecioDudoso,
  mensajeTiendaProductoNoEncontrado,
} from "@/lib/ordenes";
import {
  decidirConfirmacionRestante,
  extraerComandoConfirmoTienda,
  mensajeClienteConfirmarSinProductos,
  mensajeClientePedidoVacioPorFaltante,
  mensajeTiendaPedidoVencido,
  partirProductosNoDisponibles,
} from "@/lib/storeOrderCommands";
import { canTransition, isTerminalState, type OrderState } from "@/lib/orderStateMachine";
import { classifyRoleChatter, planStoreFreeText, shouldRestartOnGreeting, buildingIdleMs } from "@/lib/reliability";
import { confirmationCustomerMessage, planConfirmationAmendment, renderPedidoSummary } from "@/lib/confirmationAmendment";
import {
  extractCoordsFromUbicacion,
  isWithinCoverageArea,
  haversineDistanceKm,
  IXTLAHUACAN_CENTER,
  COVERAGE_RADIUS_KM,
  COVERAGE_REJECT_MESSAGE,
  buildAddressTextFromCoords,
  buildMapsLinkFromCoords,
  type Coordinates,
} from "@/lib/services/geo";
import { GPS_PLACEHOLDER } from "@/lib/inboundMessage";
import { scrubOutboundText } from "@/lib/outboundCopy";
import { MandaloAgentResponse, mandaloAgentResponseSchema } from "@/lib/llmResponseSchema";
import {
  fetchRecentChatHistory as fetchHistorialReciente,
  containsFalseConfirmationClaim,
  isBareOrderRejection,
  classifyProductListReply,
  confirmsShownProductList,
  isCancelIntent,
  shouldEscalateComplaint,
  isDropProductIntent,
  isConversationModeMessage,
  isNewOrderIntent,
  isNoConfirmation,
  isYesConfirmation,
  orderingStepAfterCustomer,
  normalizeMessageIntentText as normalizeText,
  parseIncomingWhatsAppMessage,
  readOrderCursor,
  resetCustomerToCategoryMenu,
  saveChatMessage as guardarMensajeChat,
  sanitizeCustomerReply,
  writeOrderCursor,
  type IncomingWhatsAppMessage,
} from "@/lib/messages";
import {
  applySummaryNegation,
  effectiveOrderPhase,
  gateGeneralBot,
  inferOrderPhase,
  isOrderPhase,
  phaseForUxTurn,
  summaryCorrectionKind,
  withCategoryMenu,
} from "@/lib/orderSession";
import { relayInProgressCustomerNote } from "@/lib/customerNote";
import { routeCustomerFlow, storeWelcomeMatchesMenu, type CustomerFlowPhase, type CustomerMedia, type FlowAction, type FlowDecision } from "@/lib/flowRouter";
import type { PedidoFullRecord } from "@/lib/repositories/pedidoRepositoryV2";
import type { PedidoV2Record } from "@/lib/services/captureEngine";

type JsonObject = Record<string, unknown>;
type TiendaRow = {
  id?: unknown;
  nombre?: unknown;
  categoria?: unknown;
  telefono?: unknown;
  hora_apertura?: unknown;
  hora_cierre?: unknown;
  dias_cerrado?: unknown;
  horario_por_dia?: unknown;
  usa_catalogo_fijo?: unknown;
};
type CourierRow = { id?: unknown; nombre?: unknown; telefono?: unknown; activo?: unknown; vehiculo?: unknown };
type HistorialMessage = { texto: string; estado: "cliente" | "bot"; created_at: string };
type LlmMessage = { role: "system" | "user" | "assistant"; content: string };

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function asJsonObject(value: unknown): JsonObject {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as JsonObject) : {};
}

async function isAdminSender(phone: string): Promise<boolean> {
  const admin = await getAdminPhone();
  if (!admin) return false;
  const sender = normalizePhone(String(phone ?? ""));
  if (!sender) return false;
  return sender === admin || sender.slice(-10) === admin.slice(-10);
}

function buildSaludoInicial(stores?: Array<{ categoria?: string | null }>): string {
  return buildGreeting(new Date(), stores);
}

function ensureSafeLlmOrderState(value: unknown, fallbackStage = "collecting"): MandaloAgentResponse["order_state"] {
  const base = asJsonObject(value);
  const stage = String(base.stage ?? "").trim() || fallbackStage;
  const items = Array.isArray(base.items) ? base.items : [];
  return {
    ...(base as Record<string, unknown>),
    stage,
    items: items as MandaloAgentResponse["order_state"]["items"],
  };
}

// Antes tenía su propio includes("confirmar")/includes("confirmado") además
// de isYesConfirmation — duplicaba el mismo defecto que causaba que una
// pregunta con la palabra "confirmar" adentro (ej. "antes de confirmar,
// hasta dónde tienes servicio") se tratara como redundante. isYesConfirmation
// ya distingue eso correctamente; no hace falta un segundo chequeo aparte.
function isRedundantConfirmationMessage(text: string): boolean {
  return isYesConfirmation(text);
}

function isOrderTrackingQuestion(text: string): boolean {
  const normalized = normalizeText(text);
  return (
    normalized.includes("donde esta mi pedido") ||
    normalized.includes("dónde está mi pedido") ||
    normalized.includes("donde viene") ||
    normalized.includes("como va mi pedido") ||
    normalized.includes("cómo va mi pedido") ||
    normalized.includes("repartidor") ||
    normalized.includes("ya salio") ||
    normalized.includes("ya salió")
  );
}

function formatItemsForMessage(items: Array<{ nombreProducto: string; cantidad: number | null }>): string {
  if (!items.length) return "🛍️ *Sin productos*";
  return joinBlocks(
    items.map((it) => {
      const name = it.nombreProducto.trim() || "producto";
      return formatNameQtyLine(name, it.cantidad, it.cantidad != null && dispatchItemAlreadyShowsQty(name, it.cantidad));
    }),
  );
}

// Flags ligeros en memoria: solo se usan para no re-preguntar "¿continuar o
// nuevo?" en la misma ráfaga de mensajes justo después de un hard reset.
const sessionFlags = new Map<string, { pedido_en_proceso: boolean; at: number }>();
const SESSION_FLAG_TTL_MS = 10 * 60 * 1000;

function getSessionFlag(phone: string) {
  const key = normalizePhone(phone);
  const f = sessionFlags.get(key);
  if (!f) return null;
  if (Date.now() - f.at > SESSION_FLAG_TTL_MS) {
    sessionFlags.delete(key);
    return null;
  }
  return f;
}

function setSessionFlag(phone: string, flag: { pedido_en_proceso: boolean }) {
  sessionFlags.set(normalizePhone(phone), { ...flag, at: Date.now() });
}

async function rememberCursor(telefono: string, phase: string, nicheId: string | null): Promise<void> {
  await writeOrderCursor(telefono, phase, nicheId).catch((e: unknown) => {
    console.error("[mandalo] no se pudo guardar la fase del pedido", { message: getErrorMessage(e) });
  });
}

async function holdGeneralBot(
  telefono: string,
  mensaje: string,
  openPedido: PedidoV2Record | null,
  orderAgentOn: boolean,
): Promise<JsonObject | null> {
  const snapshot = openPedido?.snapshot_json;
  const businessId = typeof snapshot?.businessId === "number" ? snapshot.businessId : null;
  const hasBusiness = businessId != null && businessId > 0;
  const waitingAddress =
    snapshot?.flags?.productosConfirmados === true &&
    snapshot.latitud == null &&
    !String(snapshot.addressText ?? "").trim();
  const cursor = await readOrderCursor(telefono).catch(() => ({ phase: null, nicheId: null }));
  const historial = await fetchHistorialReciente(telefono, 4).catch(() => []);
  const lastBotText = historial.find((item) => item.estado === "bot")?.texto ?? "";
  const inferred = inferOrderPhase({
    hasOpenOrder: Boolean(openPedido),
    estado: openPedido?.estado ?? null,
    hasBusiness,
    hasItems: Array.isArray(snapshot?.items) && snapshot.items.some((item) => String(item?.nombre_producto ?? "").trim()),
    lastBotText,
    awaitingAddress: waitingAddress,
  });
  const phase = effectiveOrderPhase(isOrderPhase(cursor.phase) ? cursor.phase : null, inferred, Boolean(openPedido));
  const stores = await loadUxStores().catch(() => []);
  const blocked = gateGeneralBot({
    phase,
    message: mensaje,
    hasBusiness,
    orderAgentOn,
    waitingAddress,
    nicheId: cursor.nicheId,
    lastBotText,
    stores,
    businessId,
  });
  if (!blocked) return null;
  await guardarMensajeChat({ telefono, texto: String(mensaje ?? ""), estado: "cliente" }).catch(() => {});
  await sendWhatsApp(telefono, blocked.text);
  await guardarMensajeChat({ telefono, texto: blocked.text, estado: "bot" }).catch(() => {});
  await rememberCursor(telefono, blocked.phase, blocked.nicheId);
  return { ok: true, role: "cliente", accion: "fase_repregunta", phase: blocked.phase };
}

async function customerCancelText(lead: string): Promise<string> {
  const stores = await loadUxStores().catch(() => undefined);
  return withCategoryMenu(lead, stores);
}

export { parseIncomingWhatsAppMessage };
export type { IncomingWhatsAppMessage };

const captureEngine = createCaptureEngine({
  pedidoRepository: pedidoRepositoryV2,
  validationEngine,
});
const courierCommandParser = createCourierCommandParser();

// Cache best-effort para validar remitentes de tienda/repartidor por si
// detectActorByPhone no los reconoce todavía (ventana de caché de 60s).
const tiendaPhoneCache = new Map<string, { isTienda: boolean; at: number }>();
const PHONE_CACHE_TTL_MS = 10 * 60 * 1000;

// Zonas de cobertura confirmadas (calles/colonias dentro del radio de
// 1.5km) — lista blanca que Víctor mantiene directo en Supabase (ver
// supabase/migrations/20260823_zonas_cobertura.sql). Se usa en dos lugares
// del mismo turno: aquí para inyectarla al prompt, y en handleClienteMessage
// para que validationEngine verifique contra la lista real lo que sugiera
// la IA — mismo patrón que resolveTiendaStrictByName con el nombre de tienda.
async function fetchZonasCobertura(): Promise<string[]> {
  const supabase = getSupabaseAdmin();
  try {
    const { data, error } = await supabase.from("zonas_cobertura").select("nombre").eq("activa", true).limit(500);
    if (error) throw error;
    return (data ?? [])
      .map((row) => String((row as { nombre?: unknown })?.nombre ?? "").trim())
      .filter(Boolean);
  } catch (e: unknown) {
    console.error("[mandalo] fetchZonasCobertura: error consultando zonas_cobertura", { message: getErrorMessage(e) });
    return [];
  }
}

// Qué tienda usar para inyectar su menú de precios fijos al prompt. NO se
// limita a tiendas abiertas — el cliente puede querer ver el menú de una
// cerrada para programar su pedido. Orden: (1) la tienda ya elegida en el
// snapshot; (2) alguna tienda (abierta o cerrada) nombrada en el mensaje o
// los últimos turnos, incluidos los del bot ("Solo hay X para comida
// preparada"); (3) si hay una sola tienda activa; (4) si hay exactamente una
// tienda de catálogo — es la más probable cuando no hay otra señal.
function resolveMenuCandidatoTienda(params: {
  currentOrderState: JsonObject;
  activeTiendas: TiendaRow[];
  userMessage: string;
  historial: Array<{ role: "user" | "assistant"; content: string }>;
}): TiendaRow | null {
  const snap = params.currentOrderState as { business_id?: unknown; businessId?: unknown };
  const snapId = Number(snap?.business_id ?? snap?.businessId);
  if (Number.isFinite(snapId) && snapId > 0) {
    return params.activeTiendas.find((t) => Number(t.id) === snapId) ?? null;
  }

  const textos = [params.userMessage, ...params.historial.slice(-4).map((m) => m.content)].join(" ").toLowerCase();
  for (const t of params.activeTiendas) {
    const nombre = String(t?.nombre ?? "").toLowerCase().trim();
    if (!nombre) continue;
    if (textos.includes(nombre)) return t;
    const palabras = nombre.split(/\s+/).filter((w) => w.length > 3);
    if (palabras.some((w) => textos.includes(w))) return t;
  }

  if (params.activeTiendas.length === 1) return params.activeTiendas[0];

  const catalogo = params.activeTiendas.filter((t) => t.usa_catalogo_fijo === true);
  if (catalogo.length === 1) return catalogo[0];

  return null;
}

export async function getLLMResponse(params: {
  historialReciente: Array<{ role: "user" | "assistant"; content: string }>;
  supabaseJson: JsonObject;
  currentOrderState: JsonObject;
  userMessage: string;
}): Promise<MandaloAgentResponse> {
  const supabase = getSupabaseAdmin();
  const scheduleForTiendaRow = (row: TiendaRow): TiendaScheduleCheck =>
    checkTiendaSchedule({
      horaApertura: row.hora_apertura == null ? null : String(row.hora_apertura),
      horaCierre: row.hora_cierre == null ? null : String(row.hora_cierre),
      diasCerrado: parseDiasCerrado(row.dias_cerrado),
      horarioPorDia: row.horario_por_dia,
    });

  let tiendas: TiendaRow[] = [];
  let tiendasCerradas: TiendaRow[] = [];
  try {
    const { data, error } = await supabase
      .from("tiendas")
      .select("id, nombre, categoria, telefono, hora_apertura, hora_cierre, dias_cerrado, horario_por_dia, usa_catalogo_fijo")
      .eq("activa", true)
      .limit(500);
    if (error) throw error;
    const activas = (data ?? []).filter(
      (n) => String((n as TiendaRow)?.nombre ?? "").trim() && String((n as TiendaRow)?.telefono ?? "").trim(),
    ) as TiendaRow[];
    // Horario de tienda (Sección 5 regla 6, Mándalo 24/7): una tienda cerrada
    // ya no se ofrece de entrada, pero SÍ debe seguir siendo reconocible por
    // nombre si el cliente la nombra explícitamente — de lo contrario la IA
    // nunca sabe que existe y le dice al cliente que "no la tiene registrada",
    // en vez de reconocerla y ofrecer programar el pedido para cuando abra
    // (bug encontrado en producción agosto 2026: Agua Santa cerrada quedaba
    // invisible por completo, incluso nombrada de forma explícita). Por eso
    // se separan en dos listas en vez de filtrar la cerrada fuera del todo.
    tiendas = activas.filter((row) => scheduleForTiendaRow(row).withinSchedule);
    tiendasCerradas = activas.filter((row) => !tiendas.includes(row));
  } catch (e: unknown) {
    console.error("[mandalo] getLLMResponse: error consultando tiendas", { message: getErrorMessage(e) });
  }

  const horarioTexto = (n: TiendaRow): string =>
    describeHorarioTienda({
      horaApertura: n.hora_apertura == null ? null : String(n.hora_apertura),
      horaCierre: n.hora_cierre == null ? null : String(n.hora_cierre),
      diasCerrado: parseDiasCerrado(n.dias_cerrado),
      horarioPorDia: n.horario_por_dia,
    });

  const tiendas_text = tiendas.length
    ? tiendas
        .map((n) => {
          const horario = horarioTexto(n);
          return `- ${String(n.nombre ?? "")}${n.categoria ? ` (${String(n.categoria)})` : ""} [${String(n.telefono ?? "")}]${horario ? ` — horario: ${horario}` : ""}`;
        })
        .join("\n")
    : "(sin tiendas disponibles)";

  const tiendasCerradas_text = tiendasCerradas.length
    ? tiendasCerradas
        .map((n) => {
          const check = scheduleForTiendaRow(n);
          const abre = check.withinSchedule ? "" : `; ${check.abreTexto}`;
          const horario = horarioTexto(n);
          return `- ${String(n.nombre ?? "")}${n.categoria ? ` (${String(n.categoria)})` : ""} — cerrada ahora${abre}${horario ? `; horario: ${horario}` : ""}`;
        })
        .join("\n")
    : "(ninguna)";

  const zonasCoberturaNombres = await fetchZonasCobertura();
  const zonasCobertura_text = zonasCoberturaNombres.length
    ? zonasCoberturaNombres.map((z) => `- ${z}`).join("\n")
    : "(sin zonas confirmadas)";

  // Menú de precios fijos (tiendas.usa_catalogo_fijo) de la tienda de la que
  // el cliente está por pedir. Escalonado en dos niveles para que la IA no
  // vuelva a "resumir" un catálogo largo con productos/precios inventados
  // (bug real en producción con George: "Hamburguesa sencilla $50" no
  // existía — la IA tenía las 56 reales enfrente y aun así inventó 4):
  // - Sin categoría mencionada: solo se inyectan los NOMBRES de categoría
  //   reales (categoriasTienda) — sin precios ni productos, nada que inventar.
  // - Con una categoría mencionada (mensaje o últimos turnos): se inyectan
  //   los productos reales de ESA categoría (menuTiendaCatalogo), no las 56
  //   de golpe. categoria es dato real (productos_tienda.categoria, cargado a
  //   mano), nunca derivado por keyword en este código.
  // La resolución final de precio (storeDispatch.ts) sigue revalidando
  // contra el catálogo completo sin importar qué se haya mostrado en el
  // chat — eso ya funcionaba bien, este cambio es solo sobre qué ve la IA
  // para conversar.
  let menuTiendaCatalogo_text = "";
  let categoriasTienda_text = "";
  const menuCandidato = resolveMenuCandidatoTienda({
    currentOrderState: params.currentOrderState,
    activeTiendas: [...tiendas, ...tiendasCerradas],
    userMessage: params.userMessage,
    historial: params.historialReciente,
  });
  const menuCandidatoId = Number(menuCandidato?.id);
  if (menuCandidato?.usa_catalogo_fijo === true && Number.isFinite(menuCandidatoId) && menuCandidatoId > 0) {
    try {
      const productos = await pedidoRepositoryV2.getProductosTiendaActivos(menuCandidatoId);
      if (productos.length) {
        const categorias = [...new Set(productos.map((p) => p.categoria?.trim() || "otros"))].sort();
        categoriasTienda_text = categorias.join(", ");

        const textoBusqueda = [params.userMessage, ...params.historialReciente.slice(-4).map((m) => m.content)].join(" ");
        const categoriasMencionadas = matchCategoriasEnTexto(categorias, textoBusqueda);

        if (categoriasMencionadas.length) {
          const mencionadas = new Set(categoriasMencionadas);
          menuTiendaCatalogo_text = productos
            .filter((p) => mencionadas.has(p.categoria?.trim() || "otros"))
            .map((p) => `- ${p.nombreProducto} — ${formatMoney(p.precio)}`)
            .join("\n");
        }
      }
    } catch (e: unknown) {
      console.error("[mandalo] getLLMResponse: error consultando catálogo de tienda", { message: getErrorMessage(e) });
    }
  }

  let listaAbarrotes_text = "";
  if (menuCandidato && menuCandidato.usa_catalogo_fijo !== true && Number.isFinite(menuCandidatoId) && menuCandidatoId > 0) {
    const lista = await pedidoRepositoryV2.getListaProductosSiActiva(menuCandidatoId, params.userMessage).catch(() => null);
    if (lista?.length) {
      const { listaNamesForPrompt } = await import("@/lib/storeProductList");
      const names = listaNamesForPrompt(lista, params.userMessage);
      listaAbarrotes_text = names.length ? names.map((name) => `- ${name}`).join("\n") : "";
    }
  }

  const model = getOpenAIModel();
  const tiendasParaMenu = [...tiendas, ...tiendasCerradas].map((row) => ({
    categoria: row.categoria == null ? null : String(row.categoria),
  }));
  const system = buildMandaloSystemPrompt({
    negociosDisponibles: tiendas_text,
    negociosCerrados: tiendasCerradas_text,
    repartidoresActivos: String(params.supabaseJson?.repartidores_text ?? "(sin repartidores)"),
    zonasCobertura: zonasCobertura_text,
    historial: String(params.supabaseJson?.historial_text ?? ""),
    saludoInicial: buildSaludoInicial(tiendasParaMenu),
    filtrosNegocio: formatFiltrosNegocio(tiendasParaMenu),
    horarioMandaloText: `de ${formatHour12(MANDALO_HORA_APERTURA)} a ${formatHour12(MANDALO_HORA_CIERRE)}`,
    menuTiendaCatalogo: menuTiendaCatalogo_text,
    categoriasTienda: categoriasTienda_text,
    listaAbarrotes: listaAbarrotes_text,
  });

  const messages: LlmMessage[] = [
    { role: "system", content: system },
    {
      role: "system",
      content: `CONTEXTO ADICIONAL:\n${JSON.stringify(
        { ...params.supabaseJson, tiendas, order_state: params.currentOrderState },
        null,
        2,
      )}`,
    },
    ...params.historialReciente,
    { role: "user", content: params.userMessage },
  ];

  // 900 (antes 600): justo después de elegir tienda, el JSON que debe
  // devolver la IA crece de golpe (tiene que repetir business_name/id/phone
  // + la lista completa de items, BLOQUE 4). Con 600 tokens, la IA a veces
  // se quedaba sin espacio y omitía "customer_reply" para priorizar terminar
  // bien el order_state — ver nota más abajo sobre qué pasaba en ese caso.
  const text = await getChatCompletion({ model, messages, max_completion_tokens: 900, temperature: 0 });

  // Reparación del parser:
  // - NUNCA hacemos JSON.parse sobre texto sin antes extraer un bloque {...} por regex.
  // - Si no hay bloque JSON, seguimos conversando con texto plano.
  // - Si el parseo falla, NO lanzamos error: regresamos texto plano.
  const trimmed = text.trim();
  const jsonMatch = trimmed.match(/\{[\s\S]*\}/);

  if (!jsonMatch?.[0]) console.warn("[getLLMResponse] sin JSON");

  if (jsonMatch?.[0]) {
    const candidate = jsonMatch[0].trim();
    try {
      const parsedJson = JSON.parse(candidate);
      const parsed = mandaloAgentResponseSchema.safeParse(parsedJson);
      if (parsed.success) {
        const rawOrderState = (parsedJson as Record<string, unknown>).order_state;
        const rawItems = rawOrderState && typeof rawOrderState === "object" ? (rawOrderState as { items?: unknown }).items : null;
        const itemLog = Array.isArray(rawItems)
          ? rawItems.map((item) => {
              if (!item || typeof item !== "object") return null;
              const row = item as Record<string, unknown>;
              return {
                nombre: row.nombre_producto ?? row.nombre ?? row.name ?? null,
                marca: row.marca ?? null,
                cantidad: row.cantidad ?? row.qty ?? null,
                unidad: row.unidad ?? null,
              };
            })
          : [];
        console.log("[getLLMResponse] items:", JSON.stringify(itemLog));
        // Si la IA omite la clave "customer_reply" (JSON válido pero
        // incompleto), el schema la rellena con un texto de relleno
        // ("¡Entendido! Dame un momento.") que no invita a nada — el cliente
        // se quedaba sin saber qué sigue hasta que insistía con otro
        // mensaje. Tratamos ese caso como respuesta vacía para que cada
        // llamador use su propio mensaje de respaldo real en vez de este
        // relleno genérico.
        const hadRealReply =
          typeof (parsedJson as Record<string, unknown>).customer_reply === "string" &&
          String((parsedJson as Record<string, unknown>).customer_reply).trim().length > 0;
        return {
          ...parsed.data,
          customer_reply: hadRealReply ? parsed.data.customer_reply : "",
          order_state: ensureSafeLlmOrderState(parsed.data.order_state, "collecting"),
        };
      }
      console.error("Error de validación en IA:", parsed.error);
      console.error("Error de validación en IA (flatten):", parsed.error.flatten());
    } catch (e) {
      console.error("Error al parsear IA (tolerado):", e);
    }
  }

  const plain = trimmed.replace(/\{[\s\S]*\}/, "").trim();
  return {
    customer_reply: plain || trimmed || "¡Entendido! Dame un momento.",
    order_state: { stage: "collecting", items: [] },
  };
}

// --- Resolución de tiendas / repartidores ---

type TiendaResolution =
  | { status: "found"; id: number; nombre: string; telefono: string; usaCatalogoFijo: boolean }
  | { status: "closed"; id: number; nombre: string; telefono: string; usaCatalogoFijo: boolean }
  | { status: "not_found" };

const TIENDA_RESOLUTION_SELECT =
  "id, nombre, telefono, activa, hora_apertura, hora_cierre, dias_cerrado, horario_por_dia, usa_catalogo_fijo";

function resolveTiendaRow(row: {
  id: unknown;
  nombre: unknown;
  telefono: unknown;
  activa: unknown;
  hora_apertura: unknown;
  hora_cierre: unknown;
  dias_cerrado: unknown;
  horario_por_dia?: unknown;
  usa_catalogo_fijo?: unknown;
} | null | undefined, fallbackName: string): TiendaResolution {
  if (!row?.telefono || row.activa === false) return { status: "not_found" };

  const usaCatalogoFijo = row.usa_catalogo_fijo === true;
  const schedule = checkTiendaSchedule({
    horaApertura: row.hora_apertura == null ? null : String(row.hora_apertura),
    horaCierre: row.hora_cierre == null ? null : String(row.hora_cierre),
    diasCerrado: parseDiasCerrado(row.dias_cerrado),
    horarioPorDia: row.horario_por_dia,
  });
  if (!schedule.withinSchedule) {
    return {
      status: "closed",
      id: Number(row.id),
      nombre: String(row.nombre ?? fallbackName),
      telefono: ensureMxWhatsappIntl(String(row.telefono)),
      usaCatalogoFijo,
    };
  }

  return {
    id: Number(row.id),
    nombre: String(row.nombre ?? fallbackName),
    telefono: ensureMxWhatsappIntl(String(row.telefono)),
    usaCatalogoFijo,
    status: "found",
  };
}

// Horario de tienda (brief sección 3): validado antes de asignar, no solo al
// listarla — un cliente puede nombrar directamente una tienda que el bot no
// mostró en este turno (la recuerda de un turno anterior, o la escribió de
// memoria), así que la resolución por nombre también tiene que revisar
// horario, no solo la lista que arma getLLMResponse.
async function resolveTiendaStrictByName(nombre: string): Promise<TiendaResolution> {
  const supabase = getSupabaseAdmin();
  const name = String(nombre ?? "").trim();
  if (!name) return { status: "not_found" };

  const exact = await supabase.from("tiendas").select(TIENDA_RESOLUTION_SELECT).eq("nombre", name).limit(1);
  if (!exact.error && exact.data?.[0]) {
    const resolved = resolveTiendaRow(exact.data[0], name);
    if (resolved.status !== "not_found") return resolved;
  }

  const like = await supabase.from("tiendas").select(TIENDA_RESOLUTION_SELECT).ilike("nombre", `%${name}%`).limit(1);
  if (!like.error && like.data?.[0]) {
    const resolved = resolveTiendaRow(like.data[0], name);
    if (resolved.status !== "not_found") return resolved;
  }

  return { status: "not_found" };
}

async function isTiendaSenderPhone(rawPhone: string): Promise<boolean> {
  const phoneNorm = normalizePhone(String(rawPhone ?? ""));
  const key = phoneNorm.length > 10 ? phoneNorm.slice(-10) : phoneNorm;
  const cached = tiendaPhoneCache.get(key);
  if (cached && Date.now() - cached.at < PHONE_CACHE_TTL_MS) return cached.isTienda;

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("tiendas").select("telefono").limit(1000);
  if (error) {
    console.error("[mandalo] isTiendaSenderPhone: error consultando tiendas", { message: error.message });
    tiendaPhoneCache.set(key, { isTienda: false, at: Date.now() });
    return false;
  }
  const hit = (data ?? []).some((n: { telefono?: unknown }) => {
    const w = normalizePhone(String(n?.telefono ?? ""));
    const w10 = w.length > 10 ? w.slice(-10) : w;
    return w === phoneNorm || (w10 && key && w10 === key);
  });
  tiendaPhoneCache.set(key, { isTienda: hit, at: Date.now() });
  return hit;
}

async function findCourierByPhone(phone: string): Promise<CourierRow | null> {
  const supabase = getSupabaseAdmin();
  const phoneNorm = normalizePhone(String(phone ?? ""));
  const phone10 = phoneNorm.length <= 10 ? phoneNorm : phoneNorm.slice(-10);
  try {
    const { data, error } = await supabase.from("repartidores").select("id, nombre, telefono, activo, vehiculo").limit(500);
    if (error) {
      console.error("[mandalo] error consultando repartidores:", { message: error.message });
      return null;
    }
    const hit = (data ?? []).find((r) => {
      const row = r as CourierRow;
      const w = normalizePhone(String(row?.telefono ?? ""));
      const w10 = w.length <= 10 ? w : w.slice(-10);
      return w === phoneNorm || (w10 && phone10 && w10 === phone10);
    });
    if (hit) return hit as CourierRow;
  } catch (e: unknown) {
    console.error("[mandalo] excepción consultando repartidores:", { message: getErrorMessage(e) });
  }
  return null;
}

function logBusinessDispatch(params: { orderId: number; tiendaId?: unknown; tiendaNombre?: unknown; tiendaTelefono?: unknown; to: string; body: string }) {
  console.log("[dispatch][tienda]", {
    orderId: params.orderId,
    tienda_id: params.tiendaId ?? null,
    tienda_nombre: String(params.tiendaNombre ?? "").trim() || null,
    tienda_telefono: String(params.tiendaTelefono ?? "").trim() || null,
    to: params.to,
    bodyPreview: String(params.body ?? "").slice(0, 300),
  });
}

async function getCurrentOrderStateForAgent(telefono: string): Promise<JsonObject> {
  const open = await pedidoRepositoryV2.getOpenPedidoByCustomerPhone(telefono).catch(() => null);
  if (open?.snapshot_json && Object.keys(open.snapshot_json).length > 0) return open.snapshot_json as JsonObject;
  return {};
}

async function sendWhatsApp(to: string, body: string): Promise<void> {
  const text = normalizeWhatsAppText(scrubOutboundText(body));
  const data = await waapiSendText({ to, body: text });
  if (!data || typeof data !== "object") return;
  const row = data as { suppressed?: boolean; reason?: string };
  if (row.suppressed !== true || row.reason !== "duplicate") return;
  const fallback = customerFlowFallback(text);
  if (!fallback || fallback === text) return;
  await waapiSendText({ to, body: fallback });
}

const AGENT_REPEAT = "Perdón, ¿me lo repites?";
const MENU_IMAGE_AGAIN = "Te lo acabo de pasar. Dime qué quieres del menú 😊";

async function sendCatalogMenu(to: string, store: UxStore, caption: string): Promise<void> {
  const text = normalizeWhatsAppText(caption);
  if (catalogUsesMenuImage(store) && menuImageRecentlySent(to, store.id)) {
    await sendWhatsApp(to, MENU_IMAGE_AGAIN);
    return;
  }
  const kind = catalogMenuImageKind(store);
  if (kind) {
    const png = await readCatalogMenuPng(kind).catch(() => null);
    if (png) {
      try {
        const sent = await waapiSendImage({ to, caption: text, png, filename: `${kind}.png` });
        const suppressed = Boolean(sent && typeof sent === "object" && (sent as { data?: { suppressed?: boolean } }).data?.suppressed);
        if (suppressed) {
          await sendWhatsApp(to, MENU_IMAGE_AGAIN);
          return;
        }
        recordMenuImage(to, store.id);
        return;
      } catch (e: unknown) {
        console.error("[mandalo] no se pudo enviar la foto del menú", { message: getErrorMessage(e) });
      }
    } else if (kind === "george") {
      console.error("[mandalo] no está la foto del menú de George");
    } else {
      console.warn("[mandalo] Carnicería La Central sin foto de menú; se manda en texto. Víctor puede dejar el PNG o la URL.");
    }
  }

  if (kind === "carniceria-la-central") {
    const rows = await pedidoRepositoryV2.getProductosTiendaActivos(store.id).catch(() => []);
    if (rows.length) {
      const menu = formatCatalogMenu(
        store.nombre,
        "Menú",
        rows.map((row) => ({ nombre: row.nombreProducto, precio: row.precio })),
      );
      const when = store.abreTexto ? ` (${store.abreTexto})` : "";
      const hours = store.horarioTexto ? ` Horario: ${store.horarioTexto}.` : "";
      const closed = store.abierta
        ? ""
        : `\n\n⏰ *${store.nombre} está cerrada ahora*${when}.${hours}\n\nSi quieres, lo armamos y se programa para cuando abra.`;
      const marker = `*${UX_MENU_MARKER}*`;
      const body = menu.includes(marker) ? menu.replace(`\n\n${marker}`, `${closed}\n\n${marker}`) : `${formatCatalogMenuCaption(store, { photo: false })}\n\n${menu}`;
      await sendWhatsApp(to, body);
      return;
    }
    await sendWhatsApp(to, formatCatalogMenuCaption(store, { photo: false }));
    return;
  }

  await sendWhatsApp(to, text);
}

async function catalogPriceLines(
  businessId: number,
  items: PedidoItemInput[],
): Promise<{ lines: string[]; subtotal: number | null }> {
  const catalog = await pedidoRepositoryV2.getProductosTiendaActivos(businessId);
  return priceCatalogOrder(items, catalog);
}

// --- Cliente ---

// La tienda ya vio el pedido a partir de pendiente_tiendas. El repartidor,
// cuando ya está asignado. El aviso les llega directo por WhatsApp.
const TIENDA_NOTIFIABLE_CANCEL_STATES: OrderState[] = [
  "pendiente_tiendas",
  "ajuste_producto",
  "confirmado_tiendas",
  "dispatch_repartidor_pendiente",
  "repartidor_asignado",
  "recogiendo",
  "en_camino_cliente",
];
const REPARTIDOR_NOTIFIABLE_CANCEL_STATES: OrderState[] = ["repartidor_asignado", "recogiendo", "en_camino_cliente"];

async function cancelOpenPedido(pedido: PedidoV2Record, telefono: string, reason: string): Promise<void> {
  await pedidoRepositoryV2.setPedidoEstado({ pedidoId: pedido.id, estado: "cancelado" });
  await pedidoRepositoryV2.appendPedidoEvento({
    pedidoId: pedido.id,
    tipoEvento: "cancelado",
    estadoOrigen: pedido.estado,
    estadoDestino: "cancelado",
    actorTipo: "cliente",
    payload: { reason },
  });

  await notifyCancelParties(pedido).catch((e: unknown) => {
    console.error("[mandalo] no se pudo avisar la cancelación a tienda o repartidor", {
      pedidoId: pedido.id,
      message: getErrorMessage(e),
    });
  });

  // Reporte semanal (brief sección 5): contador agregado, no guarda nada del
  // pedido en sí. Best-effort — nunca debe tumbar el cierre real del pedido.
  await metricsRepository.incrementMetric("pedidos_cancelados").catch((e: unknown) => {
    console.error("[mandalo] incrementMetric falló (pedidos_cancelados)", { pedidoId: pedido.id, message: getErrorMessage(e) });
  });

  // Retención (CLAUDE.md Sección 4): borra el pedido y reinicia el chat del
  // cliente. Va al final: nada más queda pendiente de encolar sobre este
  // pedidoId después de este punto en ninguno de los dos llamadores.
  await pedidoRepositoryV2.finalizePedidoRetention({ pedidoId: pedido.id, customerPhone: telefono });
}

async function notifyCancelParties(pedido: PedidoV2Record): Promise<void> {
  const full = await pedidoRepositoryV2.getPedidoById(pedido.id).catch(() => null);
  const storePhone = String(full?.tienda?.telefono ?? pedido.snapshot_json.businessPhone ?? "").trim();
  if (TIENDA_NOTIFIABLE_CANCEL_STATES.includes(pedido.estado) && storePhone) {
    await sendWhatsApp(
      ensureMxWhatsappIntl(storePhone),
      `🏪 *Pedido #${pedido.id}*\n\nEste pedido se canceló. Ya no hace falta que le des seguimiento.`,
    );
  }
  const courierId = full?.repartidorId ?? null;
  if (courierId == null && !REPARTIDOR_NOTIFIABLE_CANCEL_STATES.includes(pedido.estado)) return;
  const phone = courierId == null ? "" : await repartidorPhone(courierId);
  if (!phone) return;
  await sendWhatsApp(
    ensureMxWhatsappIntl(phone),
    `🛵 *Pedido #${pedido.id}*\n\nEste pedido se canceló. Ya no hace falta entregarlo.`,
  );
}

async function repartidorPhone(repartidorId: number): Promise<string> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("repartidores").select("telefono").eq("id", repartidorId).maybeSingle();
  if (error || !data?.telefono) return "";
  return String(data.telefono).trim();
}

// Folio corto y visible (brief sección 3): el id numérico del pedido hace de
// folio ("pedido #12") en todo mensaje de seguimiento al cliente, para que
// tenga una referencia rápida a mano si necesita escribir por una queja.
function buildResumenPedido(pedido: PedidoV2Record, feeNote?: string, pricedLines?: string | null): string {
  // El link de mapa se calcula aparte de addressText a propósito (no vive
  // embebido en el texto guardado) — ver buildAddressTextFromCoords en geo.ts.
  // Sin esta línea el cliente dejaba de ver el link por completo al confirmar
  // por GPS (bug reportado en producción agosto 2026).
  return renderPedidoSummary({
    pedidoId: pedido.id,
    snapshot: pedido.snapshot_json,
    feeNote,
    pricedLines,
  });
}

// Un pedido puede esperar por dos razones independientes (Mándalo cerrado,
// tienda cerrada) — describe la que aplique, o ambas, para el resumen antes
// del SÍ, la confirmación de que quedó programado, y el mensaje de
// seguimiento mientras espera. No calcula una hora exacta de despacho conjunta
// (si ambas están cerradas, no hay una sola hora limpia que dar) — el worker
// (scheduledDispatchWorker.ts) ya revisa las dos condiciones en cada tick,
// así que el despacho real ocurre en cuanto ambas se cumplen, sin importar
// qué tan preciso sea este texto.
function describeWhyWaiting(params: {
  tiendaNombre: string;
  tiendaSchedule: TiendaScheduleCheck;
  mandaloSchedule: TiendaScheduleCheck;
}): string {
  const { tiendaNombre, tiendaSchedule, mandaloSchedule } = params;

  if (!mandaloSchedule.withinSchedule && !tiendaSchedule.withinSchedule) {
    return (
      `Por ahora operamos de ${formatHour12(mandaloSchedule.horaApertura)} a ${formatHour12(mandaloSchedule.horaCierre)}, y ahorita está fuera de ese horario — ` +
      `*${tiendaNombre}* también está cerrada (${tiendaSchedule.abreTexto})`
    );
  }
  if (!mandaloSchedule.withinSchedule) {
    return `Por ahora operamos de ${formatHour12(mandaloSchedule.horaApertura)} a ${formatHour12(mandaloSchedule.horaCierre)}, y ahorita está fuera de ese horario`;
  }
  if (!tiendaSchedule.withinSchedule) {
    return `*${tiendaNombre}* está cerrada ahora, ${tiendaSchedule.abreTexto}`;
  }
  return `*${tiendaNombre}* y Mándalo ya deberían estar disponibles`;
}

async function reviseFixedCatalogProductList(
  telefono: string,
  mensaje: string,
  pedido: PedidoV2Record,
  full: PedidoFullRecord,
  ubicacionCoords: Coordinates | null,
): Promise<JsonObject | null> {
  const catalog =
    full.tienda?.tiendaId != null
      ? await pedidoRepositoryV2.getProductosTiendaActivos(full.tienda.tiendaId).catch(() => [])
      : [];
  const base = (pedido.snapshot_json.items ?? []).map((item) => ({ ...item }));
  const assembled = assembleCapturedItems({ prior: base, incoming: [], userMessage: mensaje, catalog });
  const spoken = assembled.catalogSpeech;
  const items = assembled.items;
  const sameList = JSON.stringify(base) === JSON.stringify(items);
  if (sameList && spoken?.applied !== true) return null;
  await guardarMensajeChat({ telefono, texto: String(mensaje ?? ""), estado: "cliente" }).catch(() => {});
  const missing = spoken?.applied === true && spoken.missing;
  const note = spoken?.aside?.trim();
  const kind = pedido.snapshot_json.storeKind ?? "abarrotes";
  const priced =
    full.tienda?.tiendaId != null
      ? await catalogPriceLines(full.tienda.tiendaId, items).catch(() => null)
      : null;
  const listText = priced
    ? formatCatalogFinalTicket({ itemLines: priced.lines, subtotal: priced.subtotal, kind })
    : formatProductListConfirm(items, kind);
  const msg = missing && spoken?.reply ? spoken.reply : [note, listText].filter(Boolean).join("\n\n");
  const snapshot = {
    ...pedido.snapshot_json,
    items,
    flags: {
      ...(pedido.snapshot_json.flags ?? {}),
      productosConfirmados: false,
      awaitingProductConfirm: isProductListConfirmMessage(msg),
      readyForConfirmation: false,
      itemsValidated: !missing,
    },
  };
  if (ubicacionCoords) {
    snapshot.addressText = buildAddressTextFromCoords();
    snapshot.latitud = ubicacionCoords.latitude;
    snapshot.longitud = ubicacionCoords.longitude;
  }
  await pedidoRepositoryV2.updatePedidoSnapshot({
    pedidoId: pedido.id,
    estado: "seleccion_productos",
    snapshot,
    addressText: snapshot.addressText ?? null,
    latitud: snapshot.latitud ?? null,
    longitud: snapshot.longitud ?? null,
    tiendaId: snapshot.businessId ?? full.tienda?.tiendaId ?? null,
  });
  await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items });
  await pedidoRepositoryV2.appendPedidoEvento({
    pedidoId: pedido.id,
    tipoEvento: "productos_corregidos",
    estadoOrigen: "seleccion_productos",
    estadoDestino: "seleccion_productos",
    actorTipo: "cliente",
    payload: { userMessage: mensaje, catalogoFijo: true },
  });
  await sendWhatsApp(telefono, msg);
  await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
  return { ok: true, role: "cliente", accion: "productos_corregidos", pedidoId: pedido.id };
}

async function handleAwaitingProductList(
  telefono: string,
  mensaje: string,
  pedido: PedidoV2Record,
  ubicacionCoords: Coordinates | null,
): Promise<JsonObject | null> {
  const replyKind = classifyProductListReply(mensaje);
  if (replyKind === "ignore") return null;
  if (replyKind === "revise") {
    const full = await pedidoRepositoryV2.getPedidoById(pedido.id).catch(() => null);
    if (full?.tienda?.usaCatalogoFijo === true) {
      const revised = await reviseFixedCatalogProductList(telefono, mensaje, pedido, full, ubicacionCoords);
      if (revised) return revised;
      return null;
    }
  }

  await guardarMensajeChat({ telefono, texto: String(mensaje ?? ""), estado: "cliente" }).catch(() => {});

  if (replyKind === "relist") {
    const items = pedido.snapshot_json.items ?? [];
    const snapshot = {
      ...pedido.snapshot_json,
      flags: {
        ...(pedido.snapshot_json.flags ?? {}),
        awaitingProductConfirm: true,
      },
    };
    await pedidoRepositoryV2.updatePedidoSnapshot({
      pedidoId: pedido.id,
      estado: "seleccion_productos",
      snapshot,
      addressText: snapshot.addressText ?? null,
      latitud: snapshot.latitud ?? null,
      longitud: snapshot.longitud ?? null,
      tiendaId: snapshot.businessId ?? null,
    });
    const msg = formatProductListConfirm(items, pedido.snapshot_json.storeKind ?? "abarrotes");
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "lista_reenviada", pedidoId: pedido.id };
  }

  if (replyKind === "revise") {
    if (orderAgentEnabled() && pedido.snapshot_json.flags?.agentCart === true) return null;
    const knownZoneNames = await fetchZonasCobertura();
    const snapshot = {
      ...pedido.snapshot_json,
      flags: {
        ...(pedido.snapshot_json.flags ?? {}),
        productosConfirmados: false,
        awaitingProductConfirm: true,
      },
    };
    if (ubicacionCoords) {
      snapshot.addressText = buildAddressTextFromCoords();
      snapshot.latitud = ubicacionCoords.latitude;
      snapshot.longitud = ubicacionCoords.longitude;
    }
    const agentCart = orderAgentEnabled() && pedido.snapshot_json.flags?.agentCart === true;
    const validation = validationEngine.validateCaptureForConfirmation({
      snapshot,
      items: snapshot.items ?? [],
      knownZoneNames,
      quoteStore: !agentCart,
      userMessage: mensaje,
      priorItems: pedido.snapshot_json.items ?? [],
      storeKind: pedido.snapshot_json.storeKind ?? "abarrotes",
    });
    const question = validation.issues.find((issue) => issue.customerQuestion)?.customerQuestion ?? "";
    const listText = question || formatProductListConfirm(validation.validatedItems.items, pedido.snapshot_json.storeKind ?? "abarrotes");
    const nextSnapshot = {
      ...snapshot,
      items: validation.validatedItems.items,
      flags: {
        ...(snapshot.flags ?? {}),
        addressValidated: Boolean(validation.validatedAddress?.isValid),
        itemsValidated: validation.validatedItems.allItemsSpecific,
        readyForConfirmation: false,
        productosConfirmados: false,
        awaitingProductConfirm:
          isProductListConfirmMessage(listText) || listText.includes("Si algo está mal, dime:"),
        correccionesSinCambio: validation.correccionesSinCambio ?? 0,
      },
    };
    await pedidoRepositoryV2.updatePedidoSnapshot({
      pedidoId: pedido.id,
      estado: "seleccion_productos",
      snapshot: nextSnapshot,
      addressText: nextSnapshot.addressText ?? null,
      latitud: nextSnapshot.latitud ?? null,
      longitud: nextSnapshot.longitud ?? null,
      tiendaId: validation.validatedBusiness.businessId,
    });
    await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items: validation.validatedItems.items });
    await pedidoRepositoryV2.appendPedidoEvento({
      pedidoId: pedido.id,
      tipoEvento: "productos_corregidos",
      estadoOrigen: "seleccion_productos",
      estadoDestino: "seleccion_productos",
      actorTipo: "cliente",
      payload: { userMessage: mensaje },
    });
    const msg = listText;
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "productos_corregidos", pedidoId: pedido.id };
  }

  if (replyKind === "cancel") {
    await cancelOpenPedido(pedido, telefono, "cliente_rechazo_productos");
    const msg = await customerCancelText(`✅ *Pedido #${pedido.id} cancelado.*\n\nNo se te cobra nada.\n\nCuando quieras hacer uno nuevo, aquí estoy.`);
    await rememberCursor(telefono, "categoria", null);
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "rechazo_productos", pedidoId: pedido.id };
  }

  const snapshot = {
    ...pedido.snapshot_json,
    flags: {
      ...(pedido.snapshot_json.flags ?? {}),
      productosConfirmados: true,
      awaitingProductConfirm: false,
    },
  };
  if (ubicacionCoords) {
    snapshot.addressText = buildAddressTextFromCoords();
    snapshot.latitud = ubicacionCoords.latitude;
    snapshot.longitud = ubicacionCoords.longitude;
  }

  const full = await pedidoRepositoryV2.getPedidoById(pedido.id).catch(() => null);
  const catalog = full?.tienda?.usaCatalogoFijo === true;
  const agentCart = orderAgentEnabled() && pedido.snapshot_json.flags?.agentCart === true;
  const knownZoneNames = await fetchZonasCobertura();
  const validation = validationEngine.validateCaptureForConfirmation({
    snapshot,
    items: snapshot.items ?? [],
    knownZoneNames,
    quoteStore: !catalog && !agentCart,
    userMessage: "",
  });
  const keptItems = agentCart ? (snapshot.items ?? []) : validation.validatedItems.items;
  const addressReady = Boolean(validation.validatedAddress?.isValid);
  const nextState = agentCart
    ? addressReady
      ? "confirmacion_cliente"
      : "seleccion_productos"
    : validation.readyForConfirmation
      ? "confirmacion_cliente"
      : "seleccion_productos";
  const nextSnapshot = {
    ...snapshot,
    items: keptItems,
    flags: {
      ...(snapshot.flags ?? {}),
      addressValidated: Boolean(validation.validatedAddress?.isValid),
      itemsValidated: validation.validatedItems.allItemsSpecific,
      readyForConfirmation: validation.readyForConfirmation,
      productosConfirmados: true,
      awaitingProductConfirm: false,
    },
  };
  await pedidoRepositoryV2.updatePedidoSnapshot({
    pedidoId: pedido.id,
    estado: nextState,
    snapshot: nextSnapshot,
    addressText: validation.validatedAddress?.isValid
      ? validation.validatedAddress.raw || nextSnapshot.addressText || null
      : nextSnapshot.addressText ?? null,
    latitud: nextSnapshot.latitud ?? null,
    longitud: nextSnapshot.longitud ?? null,
    tiendaId: validation.validatedBusiness.businessId,
  });
  await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items: keptItems });
  await pedidoRepositoryV2.appendPedidoEvento({
    pedidoId: pedido.id,
    tipoEvento: "productos_confirmados",
    estadoOrigen: "seleccion_productos",
    estadoDestino: nextState,
    actorTipo: "cliente",
    payload: { userMessage: mensaje },
  });

  if (catalog && validation.readyForConfirmation) {
    const fresh = await pedidoRepositoryV2.getPedidoById(pedido.id);
    if (fresh?.tienda) return commitCatalogDispatch(telefono, fresh);
  }

  let feeNote = formatPreConfirmFeeNote(catalog ? "catalogo" : "cotiza_tienda");
  let pricedLines: string | null = null;
  if ((validation.readyForConfirmation || agentCart) && catalog && full?.tienda?.tiendaId && addressReady) {
    const priced = await catalogPriceLines(full.tienda.tiendaId, keptItems).catch(() => null);
    if (priced) {
      pricedLines = priced.lines.join("\n");
      feeNote = formatCatalogReceiptFee(priced.subtotal);
    }
  }

  const pendingQuestion = validation.issues.find((issue) => issue.customerQuestion)?.customerQuestion ?? "";
  const msg = agentCart
    ? addressReady
      ? confirmationCustomerMessage({
          pedidoId: pedido.id,
          snapshot: nextSnapshot,
          items: keptItems,
          readyForConfirmation: true,
          feeNote,
          pricedLines,
        })
      : ADDRESS_ASK_MESSAGE
    : validation.readyForConfirmation
      ? buildCustomerMessage({
          validation,
          snapshot: nextSnapshot,
          items: keptItems,
          feeNote,
          pricedLines,
        })
      : pendingQuestion && !isProductListConfirmMessage(pendingQuestion) && !pendingQuestion.includes("ubicación por GPS")
        ? pendingQuestion
        : ADDRESS_ASK_MESSAGE;
  await sendWhatsApp(telefono, msg);
  await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
  if (msg.includes("ubicación por GPS")) await rememberCursor(telefono, "ubicacion", null);
  return { ok: true, role: "cliente", accion: "productos_confirmados", stage: nextState, pedidoId: pedido.id };
}

async function handleEsperandoConfirmacionInicial(
  telefono: string,
  mensaje: string,
  pedido: PedidoV2Record,
  ubicacionCoords: Coordinates | null,
): Promise<JsonObject> {
  let snapshot = pedido.snapshot_json;

  // Si el cliente comparte (o vuelve a compartir) su ubicación GPS mientras
  // esperamos confirmación, la usamos como dirección exacta de inmediato.
  if (ubicacionCoords) {
    const addressText = buildAddressTextFromCoords();
    snapshot = { ...snapshot, addressText, latitud: ubicacionCoords.latitude, longitud: ubicacionCoords.longitude };
    await pedidoRepositoryV2.updatePedidoSnapshot({
      pedidoId: pedido.id,
      estado: pedido.estado,
      snapshot,
      addressText,
      latitud: ubicacionCoords.latitude,
      longitud: ubicacionCoords.longitude,
    });
  }

  // Se trae aquí (antes solo se traía tras el SÍ) porque ahora hace falta en
  // las dos ramas: para avisar en el resumen si la tienda está cerrada
  // (Sección 5 regla 6 — Víctor pidió que el cliente se entere antes de
  // confirmar, no después) y para decidir, tras el SÍ, si se despacha ya o
  // se programa.
  const full = await pedidoRepositoryV2.getPedidoById(pedido.id);
  if (!full?.tienda?.telefono) {
    console.error("[ERROR CRÍTICO] No se encontró el teléfono de la tienda.", { pedidoId: pedido.id, tienda: full?.tienda ?? null });

    // Red de seguridad: sin tienda vinculada no hay a quién mandarle la
    // cotización. Antes esto dejaba el pedido varado en confirmacion_cliente
    // para siempre (el cliente no tenía forma de recuperarse). Regresamos a
    // captura con el negocio invalidado para que la IA vuelva a pedirlo y
    // mandaloFlow reintente resolveTiendaStrictByName en el siguiente turno.
    const resetSnapshot = { ...snapshot, businessId: null, businessName: null, businessPhone: null };
    await pedidoRepositoryV2.updatePedidoSnapshot({
      pedidoId: pedido.id,
      estado: "seleccion_productos",
      snapshot: resetSnapshot,
      addressText: snapshot.addressText ?? null,
      latitud: snapshot.latitud ?? null,
      longitud: snapshot.longitud ?? null,
    });
    await pedidoRepositoryV2.appendPedidoEvento({
      pedidoId: pedido.id,
      tipoEvento: "tienda_no_resuelta_reintento",
      estadoOrigen: "confirmacion_cliente",
      estadoDestino: "seleccion_productos",
      actorTipo: "sistema",
    });

    const msg = "🏪 No pude identificar la tienda para tu pedido.\n\nDime el *nombre exacto* del negocio y seguimos.";
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "seleccion_productos", pedidoId: pedido.id };
  }

  const schedule = checkTiendaSchedule({
    horaApertura: full.tienda.horaApertura,
    horaCierre: full.tienda.horaCierre,
    diasCerrado: full.tienda.diasCerrado,
    horarioPorDia: full.tienda.horarioPorDia,
  });
  const mandaloSchedule = checkMandaloSchedule();
  const puedeDespacharAhora = schedule.withinSchedule && mandaloSchedule.withinSchedule;

  if (orderingStepAfterCustomer({ step: "final_ticket", customerMessage: mensaje }) !== "store") {
    if (isBareOrderRejection(mensaje)) {
      await cancelOpenPedido(pedido, telefono, "cliente_rechazo_confirmacion_inicial");
      const msg = await customerCancelText(`✅ *Pedido #${pedido.id} cancelado.*\n\nNo se te cobra nada.\n\nCuando quieras hacer uno nuevo, aquí estoy.`);
      await rememberCursor(telefono, "categoria", null);
      await sendWhatsApp(telefono, msg);
      await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
      return { ok: true, role: "cliente", accion: "rechazo_confirmacion_inicial", pedidoId: pedido.id };
    }

    const avisoCerrada = !puedeDespacharAhora
      ? `\n\n⏰ Ojo: ${describeWhyWaiting({ tiendaNombre: full.tienda.nombre ?? "la tienda", tiendaSchedule: schedule, mandaloSchedule })}. Te lo voy a mandar en cuanto se pueda.`
      : "";
    let feeNote = formatPreConfirmFeeNote(full.tienda.usaCatalogoFijo ? "catalogo" : "cotiza_tienda");
    let pricedLines: string | null = null;
    if (full.tienda.usaCatalogoFijo && full.tienda.tiendaId) {
      const priced = await catalogPriceLines(full.tienda.tiendaId, snapshot.items ?? []).catch(() => null);
      if (priced) {
        pricedLines = priced.lines.join("\n");
        feeNote = formatCatalogReceiptFee(priced.subtotal);
      }
    }

    // Un cambio de productos se queda en este mismo pedido. Lo que no es un
    // producto (ni un sí, que ya se fue por arriba) vuelve a mostrar el resumen.
    // "no pedí X" / "es Y" no se mezclan: se quita o se reemplaza y se vuelve a
    // mostrar el resumen fijo. Con el agente prendido, cualquier otro texto
    // también regresa a selección y lo atiende el agente.
    if (String(mensaje ?? "").trim()) {
      const correction = summaryCorrectionKind(mensaje);
      const quoteAgent = orderAgentEnabled() && Boolean(full.tienda?.tiendaId);
      if (quoteAgent && (correction === "edit" || correction === "other")) {
        try {
          const seeded = applySummaryNegation(snapshot.items ?? [], mensaje);
          const seededItems = seeded.changed ? seeded.items : (snapshot.items ?? []);
          const selecting: PedidoV2Record = {
            ...pedido,
            estado: "seleccion_productos",
            snapshot_json: { ...snapshot, items: seededItems },
          };
          await pedidoRepositoryV2.updatePedidoSnapshot({
            pedidoId: pedido.id,
            estado: "seleccion_productos",
            snapshot: selecting.snapshot_json,
            addressText: snapshot.addressText ?? null,
            latitud: snapshot.latitud ?? null,
            longitud: snapshot.longitud ?? null,
            tiendaId: full.tienda?.tiendaId ?? null,
          });
          await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items: seededItems });
          await rememberCursor(telefono, "pedido", null);
          const agentTurn = await handleOrderAgentQuoteTurn(telefono, mensaje, selecting, ubicacionCoords, {
            suppressSend: true,
            fromSummary: true,
          });
          const fresh = await pedidoRepositoryV2.getPedidoById(pedido.id);
          const agentItems = (fresh?.snapshot.items ?? seededItems) as PedidoItemInput[];
          const cleaned = applySummaryNegation(agentItems, mensaje);
          const finalItems = cleaned.changed ? cleaned.items : agentItems;
          if (agentTurn?.agentPending) {
            const question = String(agentTurn.agentReply ?? "").trim() || "Dime cómo lo dejo y te lo vuelvo a armar.";
            await sendWhatsApp(telefono, question);
            await guardarMensajeChat({ telefono, texto: question, estado: "bot" }).catch(() => {});
            return { ok: true, role: "cliente", stage: "seleccion_productos", pedidoId: pedido.id };
          }
          const nextSnapshot = { ...snapshot, items: finalItems };
          await pedidoRepositoryV2.updatePedidoSnapshot({
            pedidoId: pedido.id,
            estado: "confirmacion_cliente",
            snapshot: nextSnapshot,
            addressText: snapshot.addressText ?? null,
            latitud: snapshot.latitud ?? null,
            longitud: snapshot.longitud ?? null,
            tiendaId: full.tienda?.tiendaId ?? null,
          });
          await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items: finalItems });
          const msg = confirmationCustomerMessage({
            pedidoId: pedido.id,
            snapshot: nextSnapshot,
            items: finalItems,
            readyForConfirmation: finalItems.length > 0,
            feeNote,
            pricedLines,
            scheduleNote: avisoCerrada.trim() || null,
          });
          await rememberCursor(telefono, "resumen", null);
          await sendWhatsApp(telefono, msg);
          await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
          return { ok: true, role: "cliente", stage: "confirmacion_cliente", pedidoId: pedido.id };
        } catch (e: unknown) {
          console.error("[mandalo] el agente no pudo corregir el resumen", { pedidoId: pedido.id, message: getErrorMessage(e) });
          // El estado ya pudo quedar en seleccion_productos. Lo devolvemos al
          // resumen para que el pedido no se quede a medias si el agente truena.
          await pedidoRepositoryV2.updatePedidoSnapshot({
            pedidoId: pedido.id,
            estado: "confirmacion_cliente",
            snapshot,
            addressText: snapshot.addressText ?? null,
            latitud: snapshot.latitud ?? null,
            longitud: snapshot.longitud ?? null,
            tiendaId: full.tienda?.tiendaId ?? null,
          }).catch(() => {});
          await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items: snapshot.items ?? [] }).catch(() => {});
          await rememberCursor(telefono, "resumen", null).catch(() => {});
        }
      } else if (correction === "edit") {
        const edited = applySummaryNegation(snapshot.items ?? [], mensaje);
        const nextSnapshot = { ...snapshot, items: edited.items };
        await pedidoRepositoryV2.updatePedidoSnapshot({
          pedidoId: pedido.id,
          estado: "confirmacion_cliente",
          snapshot: nextSnapshot,
          addressText: snapshot.addressText ?? null,
          latitud: snapshot.latitud ?? null,
          longitud: snapshot.longitud ?? null,
          tiendaId: full.tienda?.tiendaId ?? null,
        });
        await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items: edited.items });
        const msg = confirmationCustomerMessage({
          pedidoId: pedido.id,
          snapshot: nextSnapshot,
          items: edited.items,
          readyForConfirmation: edited.items.length > 0,
          feeNote,
          pricedLines,
          scheduleNote: avisoCerrada.trim() || null,
        });
        await rememberCursor(telefono, "resumen", null);
        await sendWhatsApp(telefono, msg);
        await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
        return { ok: true, role: "cliente", stage: "confirmacion_cliente", pedidoId: pedido.id };
      }
      try {
        const knownZoneNames = await fetchZonasCobertura();
        const zones = knownZoneNames.length ? knownZoneNames : snapshot.addressZone ? [snapshot.addressZone] : [];
        const catalogForPlan =
          full.tienda.usaCatalogoFijo && full.tienda.tiendaId
            ? await pedidoRepositoryV2.getProductosTiendaActivos(full.tienda.tiendaId).catch(() => [])
            : null;
        const plan = planConfirmationAmendment({
          pedidoId: pedido.id,
          message: mensaje,
          snapshot,
          quoteStore: !full.tienda.usaCatalogoFijo,
          knownZoneNames: zones,
          catalog: catalogForPlan,
        });
        if (plan.kind === "amend") {
          if (catalogForPlan?.length) {
            const repriced = priceCatalogOrder(plan.items, catalogForPlan);
            pricedLines = repriced.lines.join("\n");
            if (repriced.subtotal != null) feeNote = formatCatalogReceiptFee(repriced.subtotal);
          }
          const nextState = plan.nextState;
          if (nextState !== pedido.estado && !canTransition(pedido.estado, nextState)) {
            throw new Error(`Transición no permitida: ${pedido.estado} -> ${nextState}`);
          }
          const nextSnapshot = { ...snapshot, items: plan.items };
          await pedidoRepositoryV2.updatePedidoSnapshot({
            pedidoId: pedido.id,
            estado: nextState,
            snapshot: nextSnapshot,
            addressText: snapshot.addressText ?? null,
            latitud: snapshot.latitud ?? null,
            longitud: snapshot.longitud ?? null,
          });
          await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items: plan.items });
          await pedidoRepositoryV2.appendPedidoEvento({
            pedidoId: pedido.id,
            tipoEvento: "captura_actualizada",
            estadoOrigen: "confirmacion_cliente",
            estadoDestino: nextState,
            actorTipo: "cliente",
            payload: {
              userMessage: mensaje,
              itemCount: plan.items.length,
              readyForConfirmation: plan.readyForConfirmation,
            },
          });
          const msg = confirmationCustomerMessage({
            pedidoId: pedido.id,
            snapshot: nextSnapshot,
            items: plan.items,
            readyForConfirmation: plan.readyForConfirmation,
            question: plan.question,
            feeNote,
            pricedLines,
            scheduleNote: avisoCerrada.trim() || null,
          });
          await sendWhatsApp(telefono, msg);
          await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
          return { ok: true, role: "cliente", stage: nextState, pedidoId: pedido.id };
        }
      } catch (e: unknown) {
        console.error("[mandalo] no se pudo sumar productos durante la confirmación", {
          pedidoId: pedido.id,
          message: getErrorMessage(e),
        });
      }
    }

    const msg = `${buildResumenPedido({ ...pedido, snapshot_json: snapshot }, feeNote, pricedLines)}${avisoCerrada}\n\n¿Es correcto? Responde *SÍ* para confirmar.`;
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "confirmacion_cliente", pedidoId: pedido.id };
  }

  // Tienda cerrada y/o fuera del horario de despacho de Mándalo (8am-11:30pm,
  // CLAUDE.md Sección 5 regla 6): no se despacha todavía — se programa.
  // Mismo mecanismo sin importar cuál de las dos condiciones falle; la
  // tienda no se entera hasta que se pueda despachar de verdad (decisión de
  // Víctor); scheduledDispatchWorker.ts revisa ambas condiciones en cada tick.
  if (!puedeDespacharAhora) {
    try {
      await pedidoRepositoryV2.setPedidoEstado({
        pedidoId: full.id,
        estado: "esperando_apertura_tienda",
        metadataPatch: buildEsperandoAperturaMetadata(),
      });
      await pedidoRepositoryV2.appendPedidoEvento({
        pedidoId: full.id,
        tipoEvento: "pedido_programado",
        estadoOrigen: "confirmacion_cliente",
        estadoDestino: "esperando_apertura_tienda",
        actorTipo: "cliente",
      });
    } catch (e: unknown) {
      console.error("[mandalo] no se pudo programar el pedido para apertura de tienda", { pedidoId: full.id, message: getErrorMessage(e) });
      const msg = "⏰ Hubo un problema al programar tu pedido.\n\nInténtalo de nuevo respondiendo *SÍ*. Si vuelve a fallar, avísame.";
      await sendWhatsApp(telefono, msg);
      await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
      return { ok: true, role: "cliente", stage: "confirmacion_cliente", pedidoId: pedido.id };
    }

    const msgCliente = `⏰ *Pedido #${full.id} programado.*\n\n${describeWhyWaiting({ tiendaNombre: full.tienda.nombre ?? "la tienda", tiendaSchedule: schedule, mandaloSchedule })}.\n\nTe aviso apenas se mande.`;
    await sendWhatsApp(telefono, msgCliente);
    await guardarMensajeChat({ telefono, texto: msgCliente, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "esperando_apertura_tienda", pedidoId: full.id };
  }

  if (full.tienda.usaCatalogoFijo) {
    return commitCatalogDispatch(telefono, full);
  }

  const dispatchResult = await dispatchCotizacionToStore(full, { fromEstado: "confirmacion_cliente", actorTipo: "cliente" }).catch(
    (e: unknown) => {
      console.error("[mandalo] no se pudo encolar o transicionar dispatch a tienda", { pedidoId: full.id, message: getErrorMessage(e) });
      return { ok: false as const, reason: "dispatch_failed" as const };
    },
  );

  if (!dispatchResult.ok) {
    const msg = "🏪 Hubo un problema al registrar tu pedido para enviarlo a la tienda.\n\nInténtalo de nuevo respondiendo *SÍ*. Si vuelve a fallar, avísame.";
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "confirmacion_cliente", pedidoId: pedido.id };
  }

  const msgCliente = formatQuoteOrderRegistered(full.id, full.tienda.nombre ?? "la tienda");
  await sendWhatsApp(telefono, msgCliente);
  await guardarMensajeChat({ telefono, texto: msgCliente, estado: "bot" }).catch(() => {});
  return { ok: true, role: "cliente", stage: "pendiente_tiendas", pedidoId: full.id };
}

async function handleConfirmadoTiendas(telefono: string, mensaje: string, pedido: PedidoFullRecord): Promise<JsonObject> {
  if (!isYesConfirmation(mensaje)) {
    // Bug real corregido agosto 2026: antes CUALQUIER respuesta que no fuera
    // un SÍ (incluyendo un "No" clarísimo) repetía este mismo mensaje de
    // "procesando" para siempre, sin avanzar ni cancelar — el cliente
    // quedaba completamente atorado. Un rechazo claro ahora cancela gratis
    // (CLAUDE.md Sección 5 regla 7: el cliente todavía no confirmó el precio
    // final, así que no le cuesta nada a nadie). Cualquier otra respuesta
    // ambigua repite el total y pide de nuevo, en vez de un filler vacío.
    if (isNoConfirmation(mensaje)) {
      await cancelOpenPedido(
        { id: pedido.id, estado: pedido.estado, snapshot_json: pedido.snapshot },
        telefono,
        "cliente_rechazo_precio_final",
      );
      const msg = `🧾 *Pedido #${pedido.id}*\n\nDe acuerdo, no lo confirmamos. No se te cobra nada.\n\nCuando quieras hacer un pedido nuevo, aquí estoy.`;
      await sendWhatsApp(telefono, msg);
      await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
      return { ok: true, role: "cliente", accion: "rechazo_precio_final", pedidoId: pedido.id };
    }

    const msg =
      `🧾 *Pedido #${pedido.id}*\n\n` +
      `Sigue esperando tu confirmación.\n\n` +
      `💵 *Total a pagar: ${formatMoney(pedido.totalCliente ?? 0)}*\n\n` +
      `¿Confirmas? Responde *SÍ* para continuar, o dime si ya no lo quieres.`;
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "confirmado_tiendas", pedidoId: pedido.id };
  }

  if (!pedido.items.length) {
    console.error("Error: Intento de enviar pedido vacío", { pedidoId: pedido.id });
    const msg = "🧾 No pude recuperar tu lista de productos, y prefiero no enviar un pedido incompleto.\n\nDame un momento y te confirmo en breve.";
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: false, role: "cliente", error: "PEDIDO_VACIO", pedidoId: pedido.id };
  }

  const repartidores = await findAvailableCouriers();
  if (!repartidores.length) {
    await cancelBecauseNoCourier({
      pedido,
      customerPhone: telefono,
      notifyStore: Boolean(pedido.tienda?.telefono),
      deliverCustomer: (body) => deliverToCustomer(telefono, body),
    });
    return { ok: true, role: "cliente", accion: "sin_repartidor", pedidoId: pedido.id };
  }

  try {
    // El deadline se fija aquí, al encolar, no en handleDispatchAck (que
    // depende de una ruta de dispatch-worker sin ningún cron/webhook real
    // que la dispare — ver ROADMAP.md). Mismo patrón que storeDispatch.ts
    // usa para "store_quote": el timeout empieza a correr desde que el
    // pedido entra al estado de espera, no desde un ack de envío que puede
    // no llegar nunca. Si hay dos repartidores en horario, los dos reciben
    // el mismo #CONFIRMO; el primero que llega se lo queda.
    await offerOrderToCouriers({
      pedido,
      customerPhone: telefono,
      couriers: repartidores,
      actorTipo: "cliente",
      deliverCustomer: (body) => deliverToCustomer(telefono, body),
    });
  } catch (e: unknown) {
    console.error("[mandalo] no se pudo encolar o transicionar dispatch a repartidor", { pedidoId: pedido.id, message: getErrorMessage(e) });
    const msg = "🛵 No pude registrar tu pedido para enviarlo al repartidor.\n\nInténtalo de nuevo en un momento.";
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "confirmado_tiendas", pedidoId: pedido.id };
  }

  return { ok: true, role: "cliente", stage: "dispatch_repartidor_pendiente", pedidoId: pedido.id };
}

// Producto de reemplazo propuesto por la IA, esperando el "SÍ" del cliente
// (CLAUDE.md Sección 5 regla 5) — atado a itemId a propósito: si el pedido
// vuelve a pasar por ajuste_producto con OTRO item, una propuesta vieja sin
// confirmar no debe aplicarse por error.
type ProductAdjustmentPendingReplacement = {
  itemId: number;
  nombreProducto: string;
  cantidad: number | null;
};

function parsePendingReplacement(metadata: JsonObject, itemId: number): ProductAdjustmentPendingReplacement | null {
  const raw = metadata.product_adjustment_pending_replacement;
  if (!raw || typeof raw !== "object") return null;
  const row = raw as Record<string, unknown>;
  const pendingItemId = Number(row.itemId);
  const nombreProducto = String(row.nombreProducto ?? "").trim();
  if (!Number.isFinite(pendingItemId) || pendingItemId !== itemId || !nombreProducto) return null;
  const cantidad = typeof row.cantidad === "number" && Number.isFinite(row.cantidad) ? row.cantidad : null;
  return { itemId: pendingItemId, nombreProducto, cantidad };
}

function formatCandidateProductText(candidate: PedidoItemInput): string {
  return [candidate.nombre_producto, candidate.marca, candidate.presentacion, candidate.unidad]
    .filter((part): part is string => Boolean(part && String(part).trim()))
    .join(" ")
    .trim();
}

const replacementExtractionSchema = z
  .object({
    nombre_producto: z.string().optional().nullable(),
    marca: z.string().optional().nullable(),
    presentacion: z.string().optional().nullable(),
    cantidad: z.union([z.string(), z.number()]).optional().nullable(),
    unidad: z.string().optional().nullable(),
  })
  .passthrough();

// Extrae el producto real de la respuesta conversacional del cliente durante
// ajuste_producto (CLAUDE.md Sección 5 regla 5: la IA siempre confirma el
// producto entendido antes de continuar). Antes de este fix, el texto crudo
// del cliente se guardaba tal cual como nombre_producto — bug real
// confirmado en producción (pedido #39: nombre_producto quedó como "OK, no
// pasa nada, entonces la pura coca"). Usa una llamada a OpenAI acotada solo
// a este mensaje (no el prompt conversacional completo, que ya ha causado
// bugs de alucinación — ver ROADMAP.md) y reusa extractCandidateItems, el
// mismo normalizador que usa la captura inicial, para heredar sus alias de
// campo ya conocidos ("nombre"/"name"/"qty", etc.).
async function extractReplacementProduct(params: { itemNombre: string; mensaje: string }): Promise<PedidoItemInput | null> {
  const system =
    `Un cliente de Mándalo (delivery de tiendita) está diciendo por cuál producto quiere cambiar ` +
    `"${params.itemNombre}", que no estaba disponible. Extrae SOLO el producto real que pide — ignora ` +
    `saludos, muletillas y explicaciones ("ok", "no pasa nada", "entonces", "nomás", "mejor", "bueno").\n\n` +
    `Responde ÚNICAMENTE un JSON, sin texto alrededor, con esta forma:\n` +
    `{"nombre_producto": string|null, "marca": string|null, "presentacion": string|null, "cantidad": number|null, "unidad": string|null}\n\n` +
    `Si el mensaje no menciona ningún producto reconocible, responde {"nombre_producto": null}.`;

  let text: string;
  try {
    text = await getChatCompletion({
      model: getOpenAIModel(),
      messages: [
        { role: "system", content: system },
        { role: "user", content: params.mensaje },
      ],
      max_completion_tokens: 150,
      temperature: 0,
    });
  } catch (e: unknown) {
    console.error("[mandalo] extractReplacementProduct: fallo la llamada a OpenAI", { message: getErrorMessage(e) });
    return null;
  }

  const jsonMatch = text.trim().match(/\{[\s\S]*\}/);
  if (!jsonMatch?.[0]) return null;

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(jsonMatch[0]);
  } catch {
    return null;
  }

  const parsed = replacementExtractionSchema.safeParse(parsedJson);
  if (!parsed.success) return null;

  const [candidate] = extractCandidateItems({ items: [parsed.data] });
  return candidate ?? null;
}

// Contraparte del cliente para handleTiendaProductoNoDisponible: decide si
// continúa sin el producto (isDropProductIntent) o lo cambia por otro. Si es
// un reemplazo, la IA extrae el producto (extractReplacementProduct) y se
// confirma con el cliente antes de aplicarlo — no se guarda su texto crudo.
// Reusa dispatchCotizacionToStore para volver a pendiente_tiendas y re-cotizar
// con la tienda — mismo mecanismo que el dispatch inicial.
function nombresQuitados(metadata: JsonObject): string[] {
  const raw = metadata.product_adjustment_removed;
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => String(item ?? "").trim()).filter(Boolean);
}

function idsQuitados(metadata: JsonObject): number[] {
  const raw = metadata.product_adjustment_removed_ids;
  if (!Array.isArray(raw)) return [];
  return raw.map((item) => Number(item)).filter((id) => Number.isInteger(id) && id > 0);
}

async function armarMensajeRestante(pedido: PedidoFullRecord, faltantes: string[]): Promise<string> {
  const items = pedido.items.filter((item) => item.disponible !== false);
  const catalogo = pedido.tienda?.usaCatalogoFijo === true;
  let pedidoTexto = formatItemsForMessage(items);
  let subtotal: number | null = null;
  if (catalogo && pedido.tienda?.tiendaId) {
    const menu = await pedidoRepositoryV2.getProductosTiendaActivos(pedido.tienda.tiendaId);
    const priced = priceCatalogOrder(
      items.map((item) => ({ nombre_producto: item.nombreProducto, cantidad: item.cantidad })),
      menu,
    );
    pedidoTexto = priced.lines.join("\n");
    subtotal = priced.subtotal;
  }
  return mensajeClienteConfirmarSinProductos({
    tiendaNombre: pedido.tienda?.nombre,
    faltantes,
    pedidoTexto,
    subtotal,
    catalogo,
  });
}

async function responderConfirmacionRestante(telefono: string, mensaje: string, pedido: PedidoFullRecord): Promise<JsonObject> {
  const faltantes = nombresQuitados(pedido.metadata);
  const decision = decidirConfirmacionRestante(mensaje);
  if (decision === "no") {
    await cancelOpenPedido(
      { id: pedido.id, estado: pedido.estado, snapshot_json: pedido.snapshot },
      telefono,
      "cliente_rechazo_sin_faltante",
    );
    const msg = `🧾 *Pedido #${pedido.id}*\n\nDe acuerdo, lo cancelamos. No se te cobra nada.\n\nCuando quieras hacer un pedido nuevo, aquí estoy.`;
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "rechazo_sin_faltante", pedidoId: pedido.id };
  }

  if (decision === "repetir") {
    const msg = await armarMensajeRestante(pedido, faltantes);
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "ajuste_producto", pedidoId: pedido.id };
  }

  await pedidoRepositoryV2.setPedidoTiendaEstado({ pedidoTiendaId: pedido.tienda!.pedidoTiendaId, estadoTienda: "pendiente" });
  const fresh = await pedidoRepositoryV2.getPedidoById(pedido.id);
  if (!fresh?.tienda) {
    const msg = "🧾 Hubo un problema al actualizar tu pedido.\n\nInténtalo de nuevo en un momento.";
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "ajuste_producto", pedidoId: pedido.id };
  }

  const ids = idsQuitados(pedido.metadata);
  const dispatchResult = await dispatchCotizacionToStore(fresh, {
    fromEstado: "ajuste_producto",
    actorTipo: "cliente",
    catalogAlreadyConfirmed: fresh.tienda.usaCatalogoFijo === true,
    noticeKey: `pedido:${pedido.id}:cotizacion_tienda:ajuste:${ids.join("-") || "restante"}:v1`,
  }).catch((e: unknown) => {
    console.error("[mandalo] no se pudo reenviar el pedido tras un faltante", { pedidoId: pedido.id, message: getErrorMessage(e) });
    return { ok: false as const, reason: "dispatch_failed" as const };
  });

  const tienda = fresh.tienda.nombre ?? "la tienda";
  const aviso = fresh.tienda.usaCatalogoFijo
    ? `Le avisé a *${tienda}* para que confirme el pedido #${pedido.id}.`
    : `Le avisé a *${tienda}* para que confirme el precio del pedido #${pedido.id}.`;
  const msg = dispatchResult.ok
    ? `✅ *Listo.*\n\n${aviso}`
    : `Hubo un problema al avisarle a la tienda. Dame un momento y lo reintento.`;
  await sendWhatsApp(telefono, msg);
  await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
  return { ok: true, role: "cliente", accion: "ajuste_reconfirmado", pedidoId: pedido.id };
}

async function handleAjusteProducto(telefono: string, mensaje: string, pedido: PedidoFullRecord): Promise<JsonObject> {
  if (!pedido.tienda) {
    console.error("[mandalo] ajuste_producto sin tienda vinculada", { pedidoId: pedido.id });
    const msg = "🧾 Hubo un problema con tu pedido.\n\nYa avisé a nuestro equipo.";
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "ajuste_producto", pedidoId: pedido.id };
  }
  if (pedido.metadata.product_adjustment_mode === "confirmar_restante") {
    return responderConfirmacionRestante(telefono, mensaje, pedido);
  }
  const pedidoTiendaId = pedido.tienda.pedidoTiendaId;

  const itemNombre = String(pedido.metadata.product_adjustment_item_nombre ?? "ese producto");
  const itemIdRaw = pedido.metadata.product_adjustment_item_id;
  const itemId = typeof itemIdRaw === "number" ? itemIdRaw : Number(itemIdRaw);

  if (!Number.isFinite(itemId)) {
    const msg = `Sigo esperando tu decisión sobre un producto de tu pedido #${pedido.id}.\n\nEscríbeme "sin él" para quitarlo, o dime por cuál producto lo cambio.`;
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "ajuste_producto", pedidoId: pedido.id };
  }

  async function reDispatchTrasAjuste(resumenCambio: string): Promise<JsonObject> {
    await pedidoRepositoryV2.setPedidoTiendaEstado({ pedidoTiendaId, estadoTienda: "pendiente" });
    const fresh = await pedidoRepositoryV2.getPedidoById(pedido.id);
    if (!fresh) {
      const msg = "🧾 Hubo un problema al actualizar tu pedido.\n\nInténtalo de nuevo en un momento.";
      await sendWhatsApp(telefono, msg);
      await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
      return { ok: true, role: "cliente", stage: "ajuste_producto", pedidoId: pedido.id };
    }

    const dispatchResult = await dispatchCotizacionToStore(fresh, {
      fromEstado: "ajuste_producto",
      actorTipo: "cliente",
      catalogAlreadyConfirmed: fresh.tienda?.usaCatalogoFijo === true,
    }).catch(
      (e: unknown) => {
        console.error("[mandalo] no se pudo re-despachar tras ajuste_producto", { pedidoId: pedido.id, message: getErrorMessage(e) });
        return { ok: false as const, reason: "dispatch_failed" as const };
      },
    );

    const avisoTienda = fresh.tienda?.usaCatalogoFijo
      ? `Ya le avisé a *${pedido.tienda?.nombre ?? "la tienda"}* para que lo prepare.`
      : `Le avisé a *${pedido.tienda?.nombre ?? "la tienda"}* para que confirme el nuevo precio.`;
    const msg = dispatchResult.ok
      ? `${resumenCambio}\n\n🛒 *Tu pedido*\n\n${formatItemsForMessage(fresh.items)}\n\n${avisoTienda}`
      : `${resumenCambio}\n\nHubo un problema al avisarle a la tienda. Dame un momento y lo reintento.`;
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "ajuste_resuelto", pedidoId: pedido.id };
  }

  if (isDropProductIntent(mensaje)) {
    await pedidoRepositoryV2.removePedidoItem(itemId);
    const restantes = pedido.items.filter((it) => it.id !== itemId);

    if (!restantes.length) {
      await cancelOpenPedido(
        { id: pedido.id, estado: pedido.estado, snapshot_json: pedido.snapshot },
        telefono,
        "sin_productos_tras_ajuste",
      );
      const msg =
        `De acuerdo, quité *"${itemNombre}"*.\n\nEra el único producto de tu pedido #${pedido.id}, así que lo cancelé.\n\n` +
        `Cuando quieras, hacemos uno nuevo.`;
      await sendWhatsApp(telefono, msg);
      await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
      return { ok: true, role: "cliente", accion: "cancelado_sin_productos", pedidoId: pedido.id };
    }

    return reDispatchTrasAjuste(`✅ *Listo.*\n\nQuité *"${itemNombre}"* de tu pedido #${pedido.id}.`);
  }

  // Si ya le habíamos propuesto un producto de reemplazo a este mismo item,
  // este turno decide qué hacer con esa propuesta en vez de arrancar de cero.
  const pending = parsePendingReplacement(pedido.metadata, itemId);
  if (pending) {
    if (isYesConfirmation(mensaje)) {
      await pedidoRepositoryV2.replacePedidoItemText(itemId, pending.nombreProducto, pending.cantidad ?? undefined);
      await pedidoRepositoryV2.setPedidoEstado({
        pedidoId: pedido.id,
        estado: pedido.estado,
        metadataPatch: { product_adjustment_pending_replacement: null },
      });
      return reDispatchTrasAjuste(
        `✅ *Listo*\n\nCambié "${itemNombre}" por "${pending.nombreProducto}" en tu pedido #${pedido.id}.`,
      );
    }

    if (isNoConfirmation(mensaje)) {
      await pedidoRepositoryV2.setPedidoEstado({
        pedidoId: pedido.id,
        estado: pedido.estado,
        metadataPatch: { product_adjustment_pending_replacement: null },
      });
      const msg = `🛒 Ok, dime otra vez por cuál producto cambio "${itemNombre}".`;
      await sendWhatsApp(telefono, msg);
      await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
      return { ok: true, role: "cliente", stage: "ajuste_producto", pedidoId: pedido.id };
    }
    // Cualquier otro texto: el cliente está corrigiendo o aclarando —
    // se trata como un intento nuevo y sigue al bloque de extracción de abajo.
  }

  const nuevoTexto = String(mensaje ?? "").trim();
  if (!nuevoTexto) {
    const msg = `🛒 Dime "sin él" para quitar "${itemNombre}" de tu pedido, o el nombre del producto por el que lo cambio.`;
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "ajuste_producto", pedidoId: pedido.id };
  }

  const candidate = await extractReplacementProduct({ itemNombre, mensaje: nuevoTexto });
  const candidateText = candidate ? formatCandidateProductText(candidate) : "";

  if (!candidateText) {
    const msg =
      `🛒 No logré identificar el producto en tu mensaje.\n\n` +
      `Escríbeme solo el nombre del producto por el que cambio *"${itemNombre}"* (ej. "Coca-Cola 600ml"), o *"sin él"* para quitarlo.`;
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "ajuste_producto", pedidoId: pedido.id };
  }

  await pedidoRepositoryV2.setPedidoEstado({
    pedidoId: pedido.id,
    estado: pedido.estado,
    metadataPatch: {
      product_adjustment_pending_replacement: { itemId, nombreProducto: candidateText, cantidad: candidate?.cantidad ?? null },
    },
  });

  const cantidadTexto = candidate?.cantidad != null ? ` x${candidate.cantidad}` : "";
  const msg =
    `🛒 Entendí que en vez de "${itemNombre}" quieres:\n\n` +
    `*${candidateText}${cantidadTexto}*\n\n` +
    `¿Es correcto? Responde *SÍ* para confirmarlo, o dime el producto correcto.`;
  await sendWhatsApp(telefono, msg);
  await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
  return { ok: true, role: "cliente", stage: "ajuste_producto", pedidoId: pedido.id };
}

const TRACKING_MESSAGES: Partial<Record<OrderState, string>> = {
  pendiente_tiendas: `⏰ *Estoy esperando el precio de la tienda.*\n\n${STORE_CONFIRM_WAIT_NOTE} En cuanto me lo confirmen, te aviso con el total.`,
  dispatch_repartidor_pendiente: "🛵 *Tu pedido está confirmado.*\n\nEstoy buscando repartidor.",
  repartidor_asignado: "🛵 *Tu pedido ya va con el repartidor*, en camino a recogerlo.",
  recogiendo: "🛵 *El repartidor ya recogió tu pedido* y va en camino.",
  en_camino_cliente: "🛵 *Tu pedido ya va con el repartidor.*\n\nEn cuanto haya una actualización, te aviso.",
};

function scheduleHoursText(abre: unknown, cierra: unknown): string {
  const open = abre == null ? "" : formatHour12(String(abre));
  const close = cierra == null ? "" : formatHour12(String(cierra));
  if (!open || !close || open === "null" || close === "null") return "";
  return `${open} a ${close}`;
}

async function loadUxStores(): Promise<UxStore[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("tiendas")
    .select("id, nombre, categoria, telefono, hora_apertura, hora_cierre, dias_cerrado, horario_por_dia, usa_catalogo_fijo, activa")
    .eq("activa", true)
    .limit(500);
  if (error) throw error;

  const stores: UxStore[] = [];
  for (const row of data ?? []) {
    const nombre = String((row as { nombre?: unknown }).nombre ?? "").trim();
    const telefono = String((row as { telefono?: unknown }).telefono ?? "").trim();
    if (!nombre || !telefono) continue;
    const schedule = checkTiendaSchedule({
      horaApertura: (row as { hora_apertura?: unknown }).hora_apertura == null ? null : String((row as { hora_apertura?: unknown }).hora_apertura),
      horaCierre: (row as { hora_cierre?: unknown }).hora_cierre == null ? null : String((row as { hora_cierre?: unknown }).hora_cierre),
      diasCerrado: parseDiasCerrado((row as { dias_cerrado?: unknown }).dias_cerrado),
      horarioPorDia: (row as { horario_por_dia?: unknown }).horario_por_dia,
    });
    stores.push({
      id: Number((row as { id?: unknown }).id),
      nombre,
      categoria: (row as { categoria?: unknown }).categoria == null ? null : String((row as { categoria?: unknown }).categoria),
      telefono: ensureMxWhatsappIntl(telefono),
      abierta: schedule.withinSchedule,
      abreTexto: schedule.withinSchedule ? "" : schedule.abreTexto,
      horarioTexto: scheduleHoursText(
        (row as { hora_apertura?: unknown }).hora_apertura,
        (row as { hora_cierre?: unknown }).hora_cierre,
      ),
      usaCatalogoFijo: (row as { usa_catalogo_fijo?: unknown }).usa_catalogo_fijo === true,
    });
  }
  return stores;
}

async function rememberStoreChoice(
  telefono: string,
  mensaje: string,
  store: UxStore,
  replaceItems: boolean,
): Promise<void> {
  await captureEngine.processCustomerCapture({
    customerPhone: telefono,
    userMessage: mensaje,
    currentSnapshot: null,
    forceBusiness: true,
    forceReplaceItems: replaceItems,
    llmOrderState: {
      stage: "collecting",
      business_id: store.id,
      business_name: store.nombre,
      business_phone: store.telefono,
      items: [],
    },
    feeNote: formatPreConfirmFeeNote(store.usaCatalogoFijo ? "catalogo" : "cotiza_tienda"),
    storeKind: storeKindFromCategoria(store.categoria),
  });
}

async function clearActiveStoreChoice(telefono: string, mensaje: string): Promise<void> {
  await captureEngine.processCustomerCapture({
    customerPhone: telefono,
    userMessage: mensaje,
    currentSnapshot: null,
    clearBusiness: true,
    forceReplaceItems: true,
    llmOrderState: { stage: "collecting", items: [] },
    feeNote: formatPreConfirmFeeNote("cotiza_tienda"),
  });
}

async function catalogReplyReplacingMissingMenu(params: {
  telefono: string;
  mensaje: string;
  openPedido: PedidoV2Record | null;
}): Promise<{ store: UxStore; caption: string } | null> {
  const stores = await loadUxStores();
  const snapshot = params.openPedido?.snapshot_json;
  const businessId = typeof snapshot?.businessId === "number" ? snapshot.businessId : null;
  const historial = await fetchHistorialReciente(params.telefono, 6).catch(() => []);
  const lastBotText = historial.find((item) => item.estado === "bot")?.texto ?? "";
  const turn = classifyCustomerTurn({
    message: params.mensaje,
    lastBotText,
    hasBusiness: businessId != null && businessId > 0,
    hasItems: Array.isArray(snapshot?.items) && snapshot.items.length > 0,
    businessId,
    stores,
  });

  const hasItems = Array.isArray(snapshot?.items) && snapshot.items.some((item) => String(item?.nombre_producto ?? "").trim());
  let store: UxStore | null = null;
  if ((turn.type === "ask_menu" || turn.type === "ask_category" || turn.type === "pick_store") && turn.store?.usaCatalogoFijo) {
    store = turn.store;
  } else if (turn.type === "ask_menu" || turn.type === "ask_category") {
    const only = restaurantCatalogStore(stores, null, lastBotText);
    if (only && only !== "list") store = only;
  } else if (!hasItems && businessId && !messageAddsCatalogItems(params.mensaje)) {
    store = stores.find((item) => item.id === businessId && item.usaCatalogoFijo) ?? null;
  }
  if (!store?.usaCatalogoFijo) return null;
  return { store, caption: formatCatalogMenuCaption(store) };
}

async function tryDeterministicCustomerUx(params: {
  telefono: string;
  mensaje: string;
  openPedido: PedidoV2Record | null;
}): Promise<JsonObject | null> {
  const snapshot = params.openPedido?.snapshot_json;
  const businessId = typeof snapshot?.businessId === "number" ? snapshot.businessId : null;
  const hasItems = Array.isArray(snapshot?.items) && snapshot.items.some((item) => String(item?.nombre_producto ?? "").trim());
  const historial = await fetchHistorialReciente(params.telefono, 6).catch(() => []);
  const lastBotText = historial.find((item) => item.estado === "bot")?.texto ?? "";
  const stores = await loadUxStores();
  const turn = classifyCustomerTurn({
    message: params.mensaje,
    lastBotText,
    hasBusiness: businessId != null && businessId > 0,
    hasItems,
    businessId,
    stores,
  });
  if (turn.type === "continue") return null;

  if (turn.type === "running_total") {
    const store = turn.store;
    let body = "Dime de qué tienda y te saco la cuenta. 👀";
    if (store && !store.usaCatalogoFijo) {
      body = formatRunningTotal({ storeName: store.nombre, lines: [], subtotal: null, catalog: false });
    } else if (store) {
      const priced = await catalogPriceLines(store.id, snapshot?.items ?? []);
      body = formatRunningTotal({
        storeName: store.nombre,
        lines: priced.lines,
        subtotal: priced.subtotal,
        catalog: true,
      });
    }
    await guardarMensajeChat({ telefono: params.telefono, texto: String(params.mensaje ?? ""), estado: "cliente" }).catch(() => {});
    await sendWhatsApp(params.telefono, body);
    await guardarMensajeChat({ telefono: params.telefono, texto: body, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "ux_running_total" };
  }

  const rendered = renderCustomerTurn(turn, stores, lastBotText);
  if (!rendered) return null;

  if (rendered.clearActiveStore) {
    await clearActiveStoreChoice(params.telefono, params.mensaje).catch((e: unknown) => {
      console.error("[mandalo] no se pudo soltar la tienda anterior", { message: getErrorMessage(e) });
    });
  } else if (rendered.rememberStore) {
    const switching = businessId != null && rendered.rememberStore.id !== businessId;
    await rememberStoreChoice(params.telefono, params.mensaje, rendered.rememberStore, switching).catch((e: unknown) => {
      console.error("[mandalo] no se pudo recordar la tienda elegida", { message: getErrorMessage(e) });
    });
  }

  await guardarMensajeChat({ telefono: params.telefono, texto: String(params.mensaje ?? ""), estado: "cliente" }).catch(() => {});
  if (rendered.kind === "menu") await sendCatalogMenu(params.telefono, rendered.store, rendered.text);
  else await sendWhatsApp(params.telefono, rendered.text);
  await guardarMensajeChat({ telefono: params.telefono, texto: rendered.text, estado: "bot" }).catch(() => {});
  const cursor = phaseForUxTurn(turn, stores);
  await rememberCursor(params.telefono, cursor.phase, cursor.nicheId);
  return { ok: true, role: "cliente", accion: `ux_${turn.type}` };
}

function catalogPendingOf(snapshot: PedidoV2Record["snapshot_json"]): PendingCatalogAsk | null {
  const pending = snapshot.pendingAsk?.catalog;
  if (!pending || !Array.isArray(pending.candidateIds)) return null;
  return pending;
}

function itemsToCatalogCart(items: PedidoItemInput[] | null | undefined, catalog: ReturnType<typeof buildCatalog>): CartLine[] {
  const lines: CartLine[] = [];
  for (const item of items ?? []) {
    const row = catalog.rows.find((candidate) => foldCatalog(candidate.name) === foldCatalog(item.nombre_producto));
    if (!row) continue;
    const unitName = foldCatalog(item.unidad ?? "");
    const unit = unitName === "kilo" || unitName === "kg" ? "kg" : unitName === "pesos" ? "pesos" : "pz";
    const presentation = String(item.presentacion ?? "").trim();
    const variant = row.variants.find((option) => foldCatalog(option) === foldCatalog(presentation)) ?? null;
    const qty = Number(item.cantidad);
    lines.push({
      productId: row.id,
      qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
      unit,
      variant,
      notes: item.notas ?? null,
    });
  }
  return lines;
}

function catalogCartToItems(cart: CartLine[], catalog: ReturnType<typeof buildCatalog>): PedidoItemInput[] {
  return cart.map((line) => {
    const row = catalog.byId.get(line.productId);
    const unidad = line.unit === "kg" ? "kilo" : line.unit === "pesos" ? "pesos" : "pz";
    const presentacion = line.unit === "pesos" ? `$${line.qty}` : line.variant;
    return {
      nombre_producto: row?.name ?? "producto",
      cantidad: line.qty,
      unidad,
      presentacion,
      marca: null,
      notas: line.notes,
    };
  });
}

async function loadFixedCatalogRows(tiendaId: number): Promise<RawCatalogRow[]> {
  const base = await pedidoRepositoryV2.getProductosTiendaActivos(tiendaId);
  const aliasById = new Map<number, string[]>();
  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from("productos_tienda").select("id, alias").eq("tienda_id", tiendaId);
    if (!error) {
      for (const row of data ?? []) {
        const id = Number((row as { id?: unknown }).id);
        const alias = Array.isArray((row as { alias?: unknown }).alias)
          ? ((row as { alias: unknown[] }).alias).map((item) => String(item))
          : [];
        if (Number.isFinite(id)) aliasById.set(id, alias);
      }
    }
  } catch {
    // La columna alias puede no estar en un entorno viejo. Los alias del código alcanzan.
  }
  return base.map((row) => ({
    id: row.id,
    nombreProducto: row.nombreProducto,
    precio: row.precio,
    categoria: row.categoria,
    alias: aliasById.get(row.id) ?? [],
    disponible: true,
  }));
}

async function catalogProfileFor(
  pedido: PedidoV2Record,
  tiendaId: number,
): Promise<"restaurante" | "carniceria" | null> {
  const kind = pedido.snapshot_json.storeKind;
  if (kind === "abarrotes") return null;
  if (kind === "carniceria" || kind === "restaurante") return kind;
  const stores = await loadUxStores().catch(() => []);
  const store = stores.find((item) => item.id === tiendaId);
  if (!store) return null;
  const resolved = storeKindFromCategoria(store.categoria);
  if (resolved === "abarrotes") return null;
  return resolved;
}

async function deliverToCustomer(telefono: string, body: string): Promise<void> {
  await sendWhatsApp(telefono, body);
}

/**
 * Menú fijo: el SÍ de la lista (con precios y envío y servicio) ya es el último
 * del cliente. La tienda confirma con ORDEN #N CONFIRMO antes del repartidor.
 * Sin repartidor se cancela antes de avisarle a la tienda.
 */
async function commitCatalogDispatch(telefono: string, pedido: PedidoFullRecord): Promise<JsonObject> {
  if (!pedido.tienda) {
    const msg = "🏪 No pude identificar la tienda para tu pedido.\n\nDime el *nombre exacto* del negocio y seguimos.";
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "seleccion_productos", pedidoId: pedido.id };
  }

  const schedule = checkTiendaSchedule({
    horaApertura: pedido.tienda.horaApertura,
    horaCierre: pedido.tienda.horaCierre,
    diasCerrado: pedido.tienda.diasCerrado,
    horarioPorDia: pedido.tienda.horarioPorDia,
  });
  const mandaloSchedule = checkMandaloSchedule();
  if (!schedule.withinSchedule || !mandaloSchedule.withinSchedule) {
    try {
      await pedidoRepositoryV2.setPedidoEstado({
        pedidoId: pedido.id,
        estado: "esperando_apertura_tienda",
        metadataPatch: buildEsperandoAperturaMetadata(),
      });
      await pedidoRepositoryV2.appendPedidoEvento({
        pedidoId: pedido.id,
        tipoEvento: "pedido_programado",
        estadoOrigen: pedido.estado,
        estadoDestino: "esperando_apertura_tienda",
        actorTipo: "cliente",
      });
    } catch (e: unknown) {
      console.error("[mandalo] no se pudo programar el pedido de menú fijo", { pedidoId: pedido.id, message: getErrorMessage(e) });
      const msg = "⏰ Hubo un problema al programar tu pedido.\n\nInténtalo de nuevo respondiendo *SÍ*. Si vuelve a fallar, avísame.";
      await sendWhatsApp(telefono, msg);
      await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
      return { ok: true, role: "cliente", stage: pedido.estado, pedidoId: pedido.id };
    }
    const msgCliente = `⏰ *Pedido #${pedido.id} programado.*\n\n${describeWhyWaiting({ tiendaNombre: pedido.tienda.nombre ?? "la tienda", tiendaSchedule: schedule, mandaloSchedule })}.\n\nTe aviso apenas se mande.`;
    await sendWhatsApp(telefono, msgCliente);
    await guardarMensajeChat({ telefono, texto: msgCliente, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: "esperando_apertura_tienda", pedidoId: pedido.id };
  }

  const couriers = await findAvailableCouriers();
  if (!couriers.length) {
    await cancelBecauseNoCourier({
      pedido,
      customerPhone: telefono,
      notifyStore: false,
      deliverCustomer: (body) => deliverToCustomer(telefono, body),
    });
    return { ok: true, role: "cliente", accion: "sin_repartidor", pedidoId: pedido.id };
  }

  const dispatchResult = await dispatchCotizacionToStore(pedido, {
    fromEstado: pedido.estado,
    actorTipo: "cliente",
    catalogAlreadyConfirmed: true,
  }).catch((e: unknown) => {
    console.error("[mandalo] no se pudo enviar el menú fijo a la tienda", { pedidoId: pedido.id, message: getErrorMessage(e) });
    return { ok: false as const, reason: "dispatch_failed" as const };
  });
  if (!dispatchResult.ok) {
    const msg = "🏪 Hubo un problema al registrar tu pedido para enviarlo a la tienda.\n\nInténtalo de nuevo respondiendo *SÍ*. Si vuelve a fallar, avísame.";
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", stage: pedido.estado, pedidoId: pedido.id };
  }

  const fresh = await pedidoRepositoryV2.getPedidoById(pedido.id);
  if (!fresh) return { ok: false, role: "cliente", error: "PEDIDO_NO_ENCONTRADO", pedidoId: pedido.id };
  if (fresh.estado === "ajuste_producto") {
    return { ok: true, role: "cliente", stage: "ajuste_producto", pedidoId: pedido.id };
  }
  const msgCliente = formatCatalogAwaitingStore(fresh.id, fresh.tienda?.nombre ?? "la tienda");
  await sendWhatsApp(telefono, msgCliente);
  await guardarMensajeChat({ telefono, texto: msgCliente, estado: "bot" }).catch(() => {});
  return { ok: true, role: "cliente", stage: "pendiente_tiendas", pedidoId: pedido.id };
}

async function completeFixedCatalogConfirmation(
  telefono: string,
  mensaje: string,
  pedido: PedidoV2Record,
  ubicacionCoords: Coordinates | null,
): Promise<JsonObject> {
  const snapshot = {
    ...pedido.snapshot_json,
    pendingAsk: null,
    flags: {
      ...(pedido.snapshot_json.flags ?? {}),
      productosConfirmados: true,
      awaitingProductConfirm: false,
    },
  };
  if (ubicacionCoords) {
    snapshot.addressText = buildAddressTextFromCoords();
    snapshot.latitud = ubicacionCoords.latitude;
    snapshot.longitud = ubicacionCoords.longitude;
  }
  const full = await pedidoRepositoryV2.getPedidoById(pedido.id).catch(() => null);
  const knownZoneNames = await fetchZonasCobertura();
  const validation = validationEngine.validateCaptureForConfirmation({
    snapshot,
    items: snapshot.items ?? [],
    knownZoneNames,
    quoteStore: false,
    userMessage: "",
  });
  const nextState = validation.readyForConfirmation ? "confirmacion_cliente" : "seleccion_productos";
  const nextSnapshot = {
    ...snapshot,
    items: validation.validatedItems.items,
    flags: {
      ...(snapshot.flags ?? {}),
      addressValidated: Boolean(validation.validatedAddress?.isValid),
      itemsValidated: validation.validatedItems.allItemsSpecific,
      readyForConfirmation: validation.readyForConfirmation,
      productosConfirmados: true,
      awaitingProductConfirm: false,
    },
  };
  await pedidoRepositoryV2.updatePedidoSnapshot({
    pedidoId: pedido.id,
    estado: nextState,
    snapshot: nextSnapshot,
    addressText: validation.validatedAddress?.isValid
      ? validation.validatedAddress.raw || nextSnapshot.addressText || null
      : nextSnapshot.addressText ?? null,
    latitud: nextSnapshot.latitud ?? null,
    longitud: nextSnapshot.longitud ?? null,
    tiendaId: validation.validatedBusiness.businessId,
  });
  await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items: validation.validatedItems.items });
  await pedidoRepositoryV2.appendPedidoEvento({
    pedidoId: pedido.id,
    tipoEvento: "productos_confirmados",
    estadoOrigen: "seleccion_productos",
    estadoDestino: nextState,
    actorTipo: "cliente",
    payload: { userMessage: mensaje, catalogoFijo: true },
  });

  const tiendaSchedule = full?.tienda
    ? checkTiendaSchedule({
        horaApertura: full.tienda.horaApertura,
        horaCierre: full.tienda.horaCierre,
        diasCerrado: full.tienda.diasCerrado,
        horarioPorDia: full.tienda.horarioPorDia,
      })
    : null;
  const mandaloSchedule = checkMandaloSchedule();
  const canDispatchNow = Boolean(tiendaSchedule?.withinSchedule && mandaloSchedule.withinSchedule);
  const hasLocation = Boolean(validation.validatedAddress?.isValid);
  const step = fixedCatalogStepAfterList({ hasLocation, canDispatchNow: full?.tienda ? canDispatchNow : hasLocation });
  if (step !== "ask_location" && validation.readyForConfirmation && full?.tienda) {
    const fresh = await pedidoRepositoryV2.getPedidoById(pedido.id);
    if (fresh?.tienda) return commitCatalogDispatch(telefono, fresh);
  }
  const scheduleNote =
    full?.tienda && tiendaSchedule && !canDispatchNow
      ? `⏰ ${describeWhyWaiting({ tiendaNombre: full.tienda.nombre ?? "la tienda", tiendaSchedule, mandaloSchedule })}. Tu pedido se programa y te lo mando en cuanto se pueda.`
      : null;
  const pendingQuestion = validation.issues.find((issue) => issue.customerQuestion)?.customerQuestion ?? "";
  const msg =
    pendingQuestion && !isProductListConfirmMessage(pendingQuestion) && !pendingQuestion.includes("ubicación por GPS")
      ? pendingQuestion
      : formatScheduledLocationAsk(scheduleNote);
  await sendWhatsApp(telefono, msg);
  await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
  if (msg.includes("ubicación por GPS")) await rememberCursor(telefono, "ubicacion", null);
  return { ok: true, role: "cliente", accion: "productos_confirmados", stage: nextState, pedidoId: pedido.id };
}

/** Menú cerrado (George y La Central). CATALOG_ENGINE=legacy no entra. CATALOG_ENGINE=v1 usa el motor anterior. */
async function runFixedCatalogAgent(params: {
  telefono: string;
  mensaje: string;
  pedidoId: number;
  tiendaId: number;
  tiendaNombre: string;
  profile: "restaurante" | "carniceria";
  catalog: ReturnType<typeof buildCatalog>;
  cart: CartLine[];
  pending: PendingCatalogAsk | null;
  history: Array<{ role: "user" | "assistant"; text: string }>;
  awaitingList: boolean;
}): Promise<{ cart: CartLine[]; pending: PendingCatalogAsk | null; reply: string; confirmedList: boolean }> {
  const history = params.history.length
    ? params.history
    : (await fetchHistorialReciente(params.telefono, 8).catch(() => []))
        .slice()
        .reverse()
        .map((item) => ({
          role: item.estado === "bot" ? ("assistant" as const) : ("user" as const),
          text: String(item.texto ?? ""),
        }))
        .filter((item) => item.text.trim());
  const agent = await runOrderAgentTurn({
    message: params.mensaje,
    cart: agentLinesFromCatalogCart(params.cart, params.catalog),
    pending: agentPendingFromCatalog(params.pending),
    history,
    store: {
      id: params.tiendaId,
      name: params.tiendaNombre,
      category: params.profile,
      catalogMode: "fixed",
    },
    products: agentProductsFromCatalog(params.catalog),
    pedidoId: params.pedidoId,
    awaitingList: params.awaitingList,
  });
  return {
    cart: catalogCartFromAgent(agent.cart),
    pending: catalogPendingFromAgent(agent.pending),
    reply: agent.reply,
    confirmedList: agent.confirmedList,
  };
}

async function handleOrderAgentQuoteTurn(
  telefono: string,
  mensaje: string,
  pedido: PedidoV2Record,
  ubicacionCoords: Coordinates | null,
  options?: { suppressSend?: boolean; fromSummary?: boolean },
): Promise<JsonObject | null> {
  if (!orderAgentEnabled()) return null;
  if (pedido.estado !== "seleccion_productos") return null;
  const full = await pedidoRepositoryV2.getPedidoById(pedido.id).catch(() => null);
  if (!full?.tienda?.tiendaId) return null;
  if (full.tienda.usaCatalogoFijo) {
    return handleFixedCatalogTurn(telefono, mensaje, pedido, ubicacionCoords, {
      skipDeterministicUx: true,
      suppressSend: options?.suppressSend,
    });
  }
  const kind = pedido.snapshot_json.storeKind ?? "abarrotes";
  const category = kind === "restaurante" || kind === "carniceria" ? kind : "abarrotes";
  const text = String(mensaje ?? "").trim();
  if (!text) return null;

  const historial = await fetchHistorialReciente(telefono, 8).catch(() => []);
  const pendingAsk = pedido.snapshot_json.pendingAsk;
  const hasProductList = await pedidoRepositoryV2.tiendaUsaListaProductos(full.tienda.tiendaId).catch(() => false);
  const agent = await runOrderAgentTurn({
    message: text,
    cart: agentLinesFromItems(pedido.snapshot_json.items ?? []),
    pending: agentPendingFromStoredAsk(pendingAsk),
    history: historial
      .slice()
      .reverse()
      .map((item) => ({
        role: item.estado === "bot" ? ("assistant" as const) : ("user" as const),
        text: String(item.texto ?? ""),
      }))
      .filter((item) => item.text.trim()),
    store: {
      id: full.tienda.tiendaId,
      name: full.tienda.nombre ?? "la tienda",
      category,
      catalogMode: "list",
      hasProductList,
    },
    products: [],
    search: async (query) => {
      const rows = await pedidoRepositoryV2.getListaProductosTienda(full.tienda!.tiendaId, query);
      return rows.map((row) => ({
        id: row.id,
        name: row.nombreProducto,
        price: row.precio,
        available: true,
        unit: "pz" as const,
        variants: [],
        brand: row.marca,
        presentation: row.presentacion,
        alias: row.alias,
        category: row.categoria,
      }));
    },
    pedidoId: pedido.id,
    awaitingList: pedido.snapshot_json.flags?.awaitingProductConfirm === true,
  });

  const drafted = itemsFromAgentLines(agent.cart);
  const corrected = options?.fromSummary ? applySummaryNegation(drafted, text) : { items: drafted, changed: false };
  const items = corrected.items;
  const showedList = !options?.fromSummary && !agent.pending && agent.reply.includes("¿Están bien estos productos?");
  const storedPending = agent.pending ? snapshotFieldsFromAgentPending(agent.pending) : null;
  const nextSnapshot = {
    ...pedido.snapshot_json,
    items,
    pendingAsk: agent.pending
      ? {
          itemKey: "agent",
          slots: [],
          question: storedPending?.question ?? agent.pending.question,
          count: storedPending?.count ?? 1,
          mode: "ask" as const,
          catalog: catalogPendingFromAgent(agent.pending),
          agentUnit: storedPending?.agentUnit,
          agentQty: storedPending?.agentQty,
          agentAxis: storedPending?.agentAxis,
          agentQuery: storedPending?.agentQuery,
          agentQueue: storedPending?.agentQueue,
        }
      : null,
    flags: {
      ...(pedido.snapshot_json.flags ?? {}),
      productosConfirmados: agent.confirmedList,
      awaitingProductConfirm: showedList,
      itemsValidated: agent.cart.length > 0 && !agent.pending,
      agentCart: true,
    },
  };
  if (ubicacionCoords) {
    nextSnapshot.addressText = buildAddressTextFromCoords();
    nextSnapshot.latitud = ubicacionCoords.latitude;
    nextSnapshot.longitud = ubicacionCoords.longitude;
  }
  await guardarMensajeChat({ telefono, texto: text, estado: "cliente" }).catch(() => {});
  await pedidoRepositoryV2.updatePedidoSnapshot({
    pedidoId: pedido.id,
    estado: "seleccion_productos",
    snapshot: nextSnapshot,
    addressText: nextSnapshot.addressText ?? null,
    latitud: nextSnapshot.latitud ?? null,
    longitud: nextSnapshot.longitud ?? null,
    tiendaId: full.tienda.tiendaId,
  });
  await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items });
  await rememberCursor(telefono, agent.pending ? "pedido" : "pedido", null);
  if (options?.suppressSend) {
    return {
      ok: true,
      role: "cliente",
      accion: "order_agent",
      pedidoId: pedido.id,
      agentReply: agent.reply,
      agentPending: Boolean(agent.pending),
      items,
    };
  }
  if (agent.confirmedList) {
    return handleAwaitingProductList(telefono, mensaje, { ...pedido, snapshot_json: nextSnapshot }, ubicacionCoords);
  }
  const msg = agent.reply.trim() || "Dime qué se te antoja, con marca y tamaño si lo tienes.";
  await sendWhatsApp(telefono, msg);
  await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
  return { ok: true, role: "cliente", accion: "order_agent", pedidoId: pedido.id };
}

async function handleFixedCatalogTurn(
  telefono: string,
  mensaje: string,
  pedido: PedidoV2Record,
  ubicacionCoords: Coordinates | null,
  options?: { skipDeterministicUx?: boolean; suppressSend?: boolean },
): Promise<JsonObject | null> {
  if (catalogEngineIsLegacy() && !orderAgentEnabled()) return null;
  if (pedido.estado !== "seleccion_productos") return null;
  const full = await pedidoRepositoryV2.getPedidoById(pedido.id).catch(() => null);
  if (!full?.tienda?.usaCatalogoFijo || !full.tienda.tiendaId) return null;
  const profile = await catalogProfileFor(pedido, full.tienda.tiendaId);
  if (!profile) return null;

  const text = String(mensaje ?? "").trim();
  const flags = pedido.snapshot_json.flags;
  const waitingAddress =
    flags?.productosConfirmados === true &&
    pedido.snapshot_json.latitud == null &&
    !String(pedido.snapshot_json.addressText ?? "").trim();

  if (!text && ubicacionCoords && waitingAddress) {
    return completeFixedCatalogConfirmation(telefono, mensaje, pedido, ubicacionCoords);
  }
  if (!text && ubicacionCoords) {
    const snapshot = {
      ...pedido.snapshot_json,
      addressText: buildAddressTextFromCoords(),
      latitud: ubicacionCoords.latitude,
      longitud: ubicacionCoords.longitude,
    };
    await pedidoRepositoryV2.updatePedidoSnapshot({
      pedidoId: pedido.id,
      estado: "seleccion_productos",
      snapshot,
      addressText: snapshot.addressText,
      latitud: snapshot.latitud,
      longitud: snapshot.longitud,
      tiendaId: full.tienda.tiendaId,
    });
    const msg = "Ya guardé el pin.\n\nPrimero confirmamos los productos con un *sí*.";
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "pin_antes_de_productos", pedidoId: pedido.id };
  }
  if (!text) return null;

  if (flags?.awaitingProductConfirm === true && confirmsShownProductList(text)) {
    await guardarMensajeChat({ telefono, texto: mensaje, estado: "cliente" }).catch(() => {});
    return completeFixedCatalogConfirmation(telefono, mensaje, pedido, ubicacionCoords);
  }

  if (!ubicacionCoords && !options?.skipDeterministicUx && !orderAgentEnabled()) {
    const early = await tryDeterministicCustomerUx({ telefono, mensaje, openPedido: pedido }).catch((e: unknown) => {
      console.error("[mandalo] UX determinista falló en menú cerrado", { message: getErrorMessage(e) });
      return null;
    });
    if (early) return early;
  }

  const pending = catalogPendingOf(pedido.snapshot_json);
  const replyKind = classifyProductListReply(mensaje);
  if (!pending && flags?.awaitingProductConfirm && replyKind === "cancel") {
    await cancelOpenPedido(pedido, telefono, "cliente_rechazo_productos");
    const msg = await customerCancelText(`✅ *Pedido #${pedido.id} cancelado.*\n\nNo se te cobra nada.\n\nCuando quieras hacer uno nuevo, aquí estoy.`);
    await rememberCursor(telefono, "categoria", null);
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "rechazo_productos", pedidoId: pedido.id };
  }
  if (!pending && flags?.awaitingProductConfirm && replyKind === "relist") {
    const priced = await catalogPriceLines(full.tienda.tiendaId, pedido.snapshot_json.items ?? []).catch(() => null);
    const msg = priced
      ? formatCatalogFinalTicket({ itemLines: priced.lines, subtotal: priced.subtotal, kind: profile })
      : formatProductListConfirm(pedido.snapshot_json.items ?? [], profile);
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "lista_reenviada", pedidoId: pedido.id };
  }
  if (waitingAddress && !pending && replyKind === "confirm" && !ubicacionCoords) {
    await sendWhatsApp(telefono, ADDRESS_ASK_MESSAGE);
    await guardarMensajeChat({ telefono, texto: ADDRESS_ASK_MESSAGE, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "pide_ubicacion", pedidoId: pedido.id };
  }

  let rows: RawCatalogRow[];
  try {
    rows = await loadFixedCatalogRows(full.tienda.tiendaId);
  } catch (e: unknown) {
    console.error("[mandalo] no pude leer el menú cerrado", { message: getErrorMessage(e) });
    const msg = "No pude abrir el menú en este momento. Inténtalo de nuevo en un minuto.";
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "catalogo_no_disponible", pedidoId: pedido.id };
  }
  const catalog = buildCatalog(rows, profile, "priced");
  const history: Array<{ role: "user" | "assistant"; text: string }> = [];
  if (catalogEngineMode() === "v1") {
    const historial = await fetchHistorialReciente(telefono, 6).catch(() => []);
    history.push(
      ...historial
        .slice()
        .reverse()
        .map((item) => ({
          role: item.estado === "bot" ? ("assistant" as const) : ("user" as const),
          text: String(item.texto ?? ""),
        }))
        .filter((item) => item.text.trim()),
    );
  }

  const catalogCart = itemsToCatalogCart(pedido.snapshot_json.items, catalog);
  const result = orderAgentEnabled()
    ? await runFixedCatalogAgent({
        telefono,
        mensaje,
        pedidoId: pedido.id,
        tiendaId: full.tienda.tiendaId,
        tiendaNombre: full.tienda.nombre ?? "la tienda",
        profile,
        catalog,
        cart: catalogCart,
        pending,
        history,
        awaitingList: flags?.awaitingProductConfirm === true,
      })
    : await runCatalogOrderTurn({
        message: mensaje,
        cart: catalogCart,
        pending,
        history,
        catalog,
        awaitingList: flags?.awaitingProductConfirm === true,
      });

  const items = catalogCartToItems(result.cart, catalog);
  const showedList = result.reply.includes("¿Están bien estos productos?");
  const nextSnapshot = {
    ...pedido.snapshot_json,
    items,
    pendingAsk: result.pending
      ? {
          itemKey: "catalog",
          slots: [],
          question: result.pending.question,
          count: result.pending.count,
          mode: result.pending.count >= 2 ? ("options" as const) : ("ask" as const),
          catalog: result.pending,
        }
      : null,
    flags: {
      ...(pedido.snapshot_json.flags ?? {}),
      productosConfirmados: result.confirmedList,
      awaitingProductConfirm: showedList,
      itemsValidated: result.cart.length > 0 && !result.pending,
    },
  };
  if (ubicacionCoords) {
    nextSnapshot.addressText = buildAddressTextFromCoords();
    nextSnapshot.latitud = ubicacionCoords.latitude;
    nextSnapshot.longitud = ubicacionCoords.longitude;
  }

  await guardarMensajeChat({ telefono, texto: mensaje, estado: "cliente" }).catch(() => {});
  await pedidoRepositoryV2.updatePedidoSnapshot({
    pedidoId: pedido.id,
    estado: "seleccion_productos",
    snapshot: nextSnapshot,
    addressText: nextSnapshot.addressText ?? null,
    latitud: nextSnapshot.latitud ?? null,
    longitud: nextSnapshot.longitud ?? null,
    tiendaId: full.tienda.tiendaId,
  });
  await pedidoRepositoryV2.replacePedidoItems({ pedidoId: pedido.id, items });

  if (options?.suppressSend) {
    return {
      ok: true,
      role: "cliente",
      accion: "order_agent",
      pedidoId: pedido.id,
      agentReply: result.reply,
      agentPending: Boolean(result.pending),
      items,
    };
  }

  if (result.confirmedList) {
    return completeFixedCatalogConfirmation(
      telefono,
      mensaje,
      { ...pedido, snapshot_json: nextSnapshot },
      ubicacionCoords,
    );
  }

  const msg = result.reply.trim() || (profile === "carniceria"
    ? "Dime el corte y los kilos, o cuántos pesos."
    : "Dime qué se te antoja del menú y cuántos.");
  await sendWhatsApp(telefono, msg);
  await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
  return { ok: true, role: "cliente", accion: "catalogo_fijo", pedidoId: pedido.id };
}

function customerFlowPhase(params: {
  openPedido: PedidoV2Record | null;
  storedPhase: string | null;
  storedNiche: string | null;
  lastBotText: string;
  waitingAddress: boolean;
  hasBusiness: boolean;
  hasItems: boolean;
}): CustomerFlowPhase {
  const pedido = params.openPedido;
  if (!pedido || isTerminalState(pedido.estado)) {
    const inferred = inferOrderPhase({
      hasOpenOrder: false,
      estado: null,
      hasBusiness: params.hasBusiness,
      hasItems: params.hasItems,
      lastBotText: params.lastBotText,
      awaitingAddress: false,
    });
    const phase = effectiveOrderPhase(isOrderPhase(params.storedPhase) ? params.storedPhase : null, inferred, false);
    return phase;
  }
  if (pedido.estado === "confirmacion_cliente") return "resumen";
  if (pedido.estado === "confirmado_tiendas") return "precio";
  if (pedido.estado === "ajuste_producto") return "ajuste";
  if (pedido.estado === "pendiente_tiendas" || pedido.estado === "esperando_apertura_tienda") return "esperando_tienda";
  if (
    pedido.estado === "dispatch_repartidor_pendiente" ||
    pedido.estado === "repartidor_asignado" ||
    pedido.estado === "recogiendo" ||
    pedido.estado === "en_camino_cliente"
  ) {
    return "esperando_repartidor";
  }
  if (params.waitingAddress && pedido.estado === "seleccion_productos") return "ubicacion";
  const inferred = inferOrderPhase({
    hasOpenOrder: true,
    estado: pedido.estado,
    hasBusiness: params.hasBusiness,
    hasItems: params.hasItems,
    lastBotText: params.lastBotText,
    awaitingAddress: params.waitingAddress,
  });
  return effectiveOrderPhase(isOrderPhase(params.storedPhase) ? params.storedPhase : null, inferred, true);
}

async function persistWrittenAddress(params: {
  openPedido: PedidoV2Record;
  addressText: string;
  latitude?: number | null;
  longitude?: number | null;
  unconfirmed?: boolean;
}): Promise<string | null> {
  const pedido = params.openPedido;
  if (isTerminalState(pedido.estado)) return null;
  const knownZoneNames = await fetchZonasCobertura();
  const addressZone = validationEngine.matchCoverageZone(params.addressText, knownZoneNames);
  const snapshot = {
    ...pedido.snapshot_json,
    addressText: params.addressText,
    addressZone: addressZone ?? pedido.snapshot_json.addressZone ?? null,
    latitud: params.latitude ?? null,
    longitud: params.longitude ?? null,
  };
  const full = await pedidoRepositoryV2.getPedidoById(pedido.id).catch(() => null);
  const catalog = full?.tienda?.usaCatalogoFijo === true;
  const validation = validationEngine.validateCaptureForConfirmation({
    snapshot,
    items: snapshot.items ?? [],
    knownZoneNames,
    acceptWrittenText: true,
    allowUnconfirmed: params.unconfirmed === true,
    quoteStore: false,
    userMessage: "",
  });
  const canAdvance = pedido.estado === "seleccion_productos" || pedido.estado === "confirmacion_cliente";
  const nextState = canAdvance && validation.readyForConfirmation ? "confirmacion_cliente" : pedido.estado;
  await pedidoRepositoryV2.updatePedidoSnapshot({
    pedidoId: pedido.id,
    estado: nextState,
    snapshot: {
      ...snapshot,
      flags: {
        ...(snapshot.flags ?? {}),
        addressValidated: Boolean(validation.validatedAddress?.isValid),
        readyForConfirmation: canAdvance && validation.readyForConfirmation,
        intentosDireccion: 0,
        direccionPorConfirmar: params.unconfirmed === true,
      },
    },
    addressText: params.addressText,
    latitud: params.latitude ?? null,
    longitud: params.longitude ?? null,
    tiendaId: validation.validatedBusiness.businessId,
  });
  if (!canAdvance || !validation.readyForConfirmation) return null;
  let feeNote = formatPreConfirmFeeNote(catalog ? "catalogo" : "cotiza_tienda");
  let pricedLines: string | null = null;
  if (catalog && full?.tienda?.tiendaId) {
    const priced = await catalogPriceLines(full.tienda.tiendaId, validation.validatedItems.items).catch(() => null);
    if (priced) {
      pricedLines = priced.lines.join("\n");
      feeNote = formatCatalogReceiptFee(priced.subtotal);
    }
  }
  return buildCustomerMessage({
    validation,
    snapshot,
    items: validation.validatedItems.items,
    feeNote,
    pricedLines,
  });
}

function fixedMenuStore(decision: FlowDecision, stores: UxStore[], text: string): UxStore | null {
  const chosen = decision.rememberStoreId ? stores.find((store) => store.id === decision.rememberStoreId) ?? null : null;
  if (
    chosen &&
    catalogUsesMenuImage(chosen) &&
    (decision.action === "switch_store" || storeWelcomeMatchesMenu(chosen, text))
  ) {
    return chosen;
  }
  if (decision.action !== "reprompt" && decision.action !== "switch_store" && decision.action !== "back") return null;
  return stores.find((store) => catalogUsesMenuImage(store) && storeWelcomeMatchesMenu(store, text)) ?? null;
}

async function steerCustomerFlow(params: {
  telefono: string;
  mensaje: string;
  openPedido: PedidoV2Record | null;
  ubicacionCoords: Coordinates | null;
  media: CustomerMedia;
}): Promise<{ kind: "done"; body: JsonObject } | { kind: "next"; action: FlowAction } | null> {
  const snapshot = params.openPedido?.snapshot_json;
  const businessId = typeof snapshot?.businessId === "number" ? snapshot.businessId : null;
  const hasBusiness = businessId != null && businessId > 0;
  const items = Array.isArray(snapshot?.items) ? snapshot.items : [];
  const hasItems = items.some((item) => String(item?.nombre_producto ?? "").trim());
  const waitingAddress =
    snapshot?.flags?.productosConfirmados === true &&
    snapshot.latitud == null &&
    !String(snapshot.addressText ?? "").trim();
  const cursor = await readOrderCursor(params.telefono).catch(() => ({ phase: null, nicheId: null }));
  const historial = await fetchHistorialReciente(params.telefono, 4).catch(() => []);
  const lastBotText = historial.find((item) => item.estado === "bot")?.texto ?? "";
  const stores = await loadUxStores().catch(() => []);
  const store = hasBusiness ? (stores.find((item) => item.id === businessId) ?? null) : null;
  const phase = customerFlowPhase({
    openPedido: params.openPedido,
    storedPhase: cursor.phase,
    storedNiche: cursor.nicheId,
    lastBotText,
    waitingAddress,
    hasBusiness,
    hasItems,
  });
  const media = params.media === "text" && params.ubicacionCoords ? "location" : params.media;
  const decision = routeCustomerFlow({
    message: params.mensaje,
    phase,
    nicheId: cursor.nicheId,
    store,
    stores,
    items: items
      .map((item) => ({
        nombre_producto: String(item?.nombre_producto ?? "").trim(),
        cantidad: Number(item?.cantidad ?? 1) || 1,
      }))
      .filter((item) => item.nombre_producto),
    lastBotText,
    awaitingProductConfirm: snapshot?.flags?.awaitingProductConfirm === true,
    agentPending: Boolean(snapshot?.pendingAsk?.question),
    media,
    locationInsideCoverage: media === "location" && params.ubicacionCoords ? isWithinCoverageArea(params.ubicacionCoords) : null,
    locationHasCoords: media === "location" ? Boolean(params.ubicacionCoords) : true,
    orderId: params.openPedido?.id ?? null,
    addressMisses: Number(snapshot?.flags?.intentosDireccion ?? 0) || 0,
    orderEstado: params.openPedido?.estado ?? null,
  });
  if (decision.effect === "fallthrough") return { kind: "next", action: decision.action };

  let outgoing = decision.text;
  if (decision.addressMisses != null && decision.action !== "accept_address" && params.openPedido && !isTerminalState(params.openPedido.estado)) {
    const current = params.openPedido.snapshot_json;
    await pedidoRepositoryV2.updatePedidoSnapshot({
      pedidoId: params.openPedido.id,
      estado: params.openPedido.estado,
      snapshot: {
        ...current,
        flags: {
          ...(current.flags ?? {}),
          intentosDireccion: decision.addressMisses,
        },
      },
      addressText: current.addressText ?? null,
      latitud: current.latitud ?? null,
      longitud: current.longitud ?? null,
    }).catch((e: unknown) => {
      console.error("[mandalo] no se pudo guardar el intento de dirección", { message: getErrorMessage(e) });
    });
  }
  if (decision.action === "accept_address" && params.openPedido && decision.addressText) {
    const saved = await persistWrittenAddress({
      openPedido: params.openPedido,
      addressText: decision.addressText,
      latitude: decision.latitude,
      longitude: decision.longitude,
      unconfirmed: decision.addressUnconfirmed,
    }).catch((e: unknown) => {
      console.error("[mandalo] no se pudo guardar la dirección escrita", { message: getErrorMessage(e) });
      return null;
    });
    if (saved) outgoing = saved;
  }

  if ((decision.action === "cancel" || decision.action === "restart") && params.openPedido && !isTerminalState(params.openPedido.estado)) {
    await cancelOpenPedido(params.openPedido, params.telefono, decision.action === "restart" ? "hard_reset" : "cliente_cancelo").catch(
      (e: unknown) => {
        console.error("[mandalo] cancelOpenPedido falló", { pedidoId: params.openPedido?.id, message: getErrorMessage(e) });
      },
    );
  }

  if (decision.clearStore && !decision.rememberStoreId && decision.action !== "cancel" && decision.action !== "restart") {
    await clearActiveStoreChoice(params.telefono, params.mensaje).catch((e: unknown) => {
      console.error("[mandalo] no se pudo soltar la tienda anterior", { message: getErrorMessage(e) });
    });
  }
  if (decision.rememberStoreId) {
    const next = stores.find((item) => item.id === decision.rememberStoreId) ?? null;
    if (next) {
      const switching = !store || store.id !== next.id;
      await rememberStoreChoice(params.telefono, params.mensaje, next, switching || decision.clearCart).catch((e: unknown) => {
        console.error("[mandalo] no se pudo recordar la tienda elegida", { message: getErrorMessage(e) });
      });
    }
  }

  const orderPhase = isOrderPhase(decision.phase) ? decision.phase : "categoria";
  if (decision.action === "cancel" || decision.action === "restart" || isOrderPhase(decision.phase)) {
    await rememberCursor(params.telefono, orderPhase, decision.nicheId);
  }
  if (decision.action === "ignore") {
    return {
      kind: "done",
      body: { ok: true, role: "cliente", accion: "media_ignorada", phase: decision.phase },
    };
  }
  await guardarMensajeChat({ telefono: params.telefono, texto: String(params.mensaje ?? ""), estado: "cliente" }).catch(() => {});
  if (decision.relayNote && params.openPedido) {
    await relayInProgressCustomerNote({
      pedidoId: params.openPedido.id,
      message: params.mensaje,
      estado: params.openPedido.estado,
    }).catch((e: unknown) => {
      console.error("[mandalo] no se pudo pasar la nota del cliente", { message: getErrorMessage(e) });
    });
  }
  const menuStore = fixedMenuStore(decision, stores, outgoing);
  if (menuStore) {
    await sendCatalogMenu(params.telefono, menuStore, outgoing);
  } else {
    await sendWhatsApp(params.telefono, outgoing);
  }
  await guardarMensajeChat({ telefono: params.telefono, texto: outgoing, estado: "bot" }).catch(() => {});
  return {
    kind: "done",
    body: { ok: true, role: "cliente", accion: `flow_${decision.action}`, phase: decision.phase },
  };
}

function isPinCaption(text: string): boolean {
  const trimmed = String(text ?? "").trim();
  if (!trimmed) return true;
  return trimmed === GPS_PLACEHOLDER || trimmed === "📍";
}

async function handleClienteMessage(
  telefono: string,
  mensaje: string,
  ubicacion?: unknown,
  media: CustomerMedia = "text",
): Promise<JsonObject> {
  const ubicacionCoords = extractCoordsFromUbicacion(ubicacion);
  if (ubicacionCoords && isPinCaption(mensaje)) mensaje = "";

  // Regla de oro #1: si la ubicación cae fuera del radio de cobertura, cancelamos aquí
  // mismo, antes de tocar la base de datos (ni leer ni crear ningún registro de pedido).
  if (ubicacionCoords && !isWithinCoverageArea(ubicacionCoords)) {
    const distanceKm = Math.round(haversineDistanceKm(ubicacionCoords, IXTLAHUACAN_CENTER) * 1000) / 1000;
    console.warn("[mandalo] pin fuera de cobertura", {
      latitude: ubicacionCoords.latitude,
      longitude: ubicacionCoords.longitude,
      distanceKm,
      radiusKm: COVERAGE_RADIUS_KM,
      center: IXTLAHUACAN_CENTER,
    });
    const openForPin = await pedidoRepositoryV2.getOpenPedidoByCustomerPhone(telefono).catch(() => null);
    if (openForPin && !isTerminalState(openForPin.estado)) {
      await pedidoRepositoryV2
        .setPedidoEstado({
          pedidoId: openForPin.id,
          estado: openForPin.estado,
          metadataPatch: {
            rejected_pin: {
              latitude: ubicacionCoords.latitude,
              longitude: ubicacionCoords.longitude,
              distance_km: distanceKm,
              at: new Date().toISOString(),
            },
          },
        })
        .catch((e: unknown) => {
          console.error("[mandalo] no se pudo guardar el pin rechazado", { message: getErrorMessage(e) });
        });
      await rememberCursor(telefono, "ubicacion", null);
    }
    await sendWhatsApp(telefono, COVERAGE_REJECT_MESSAGE);
    await guardarMensajeChat({ telefono, texto: COVERAGE_REJECT_MESSAGE, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "rechazado_fuera_de_zona" };
  }

  // Un número que ya recibió el tope de este minuto no vuelve a disparar
  // el modelo ni otra repregunta. La tienda y el repartidor no pasan por aquí.
  if (outboundSendsLeft(telefono) === 0) {
    console.warn("[outbound-guard] sin cupo para este número; no sigo el mensaje", { to: telefono });
    return { ok: true, role: "cliente", ignored: "RATE" };
  }

  let openPedido = await pedidoRepositoryV2.getOpenPedidoByCustomerPhone(telefono).catch((e: unknown) => {
    console.error("[mandalo] getOpenPedidoByCustomerPhone falló", { message: getErrorMessage(e) });
    return null;
  });
  let hasActivePedido = Boolean(openPedido && !isTerminalState(openPedido.estado));

  // Escalamiento de quejas (brief sección 4 paso 9): prioridad más alta que
  // el hard reset — si alguien está molesto o algo salió mal, no lo recibimos
  // con "¿qué se te antoja hoy?": lo conectamos directo con el admin, con o
  // sin pedido activo (puede llegar después de que la retención ya borró el
  // pedido que originó la queja).
  const editingOrder =
    hasActivePedido &&
    openPedido != null &&
    (openPedido.estado === "seleccion_productos" || openPedido.estado === "confirmacion_cliente");
  if (shouldEscalateComplaint(mensaje, { editingOrder })) {
    await guardarMensajeChat({ telefono, texto: String(mensaje ?? ""), estado: "cliente" }).catch(() => {});
    const menuStores = await loadUxStores().catch(() => undefined);
    const msg = formatComplaintFollowup(menuStores);
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "queja_atendida" };
  }

  // Un saludo sobre un pedido que lleva más de 2 horas sin moverse no reabre
  // la lista vieja: se cancela en silencio y la conversación empieza de cero.
  if (
    openPedido &&
    shouldRestartOnGreeting(openPedido.estado, mensaje, buildingIdleMs(openPedido.updatedAt, Date.now()))
  ) {
    const pedidoId = openPedido.id;
    const released = await pedidoRepositoryV2
      .cancelPedidoInactivo({
        pedidoId,
        fromState: openPedido.estado,
        customerPhone: telefono,
      })
      .catch((e: unknown) => {
        console.error("[mandalo] no se pudo soltar el pedido inactivo", { pedidoId, message: getErrorMessage(e) });
        return false;
      });
    if (released) {
      openPedido = null;
      hasActivePedido = false;
    }
  }

  // "pedido nuevo" en captura reinicia de una vez. Cancelar, en cualquier
  // fase, primero pregunta sí o no. Si el ruteo ya contestó, no llega aquí.
  const steered = await steerCustomerFlow({
    telefono,
    mensaje,
    openPedido,
    ubicacionCoords,
    media,
  }).catch((e: unknown) => {
    console.error("[mandalo] ruteo determinista falló, sigo con el flujo de siempre", { message: getErrorMessage(e) });
    return null;
  });
  if (steered?.kind === "done") return steered.body;
  const flowAction = steered?.kind === "next" ? steered.action : null;

  const wantsNewOrder = isNewOrderIntent(mensaje);
  const wantsCancel = isCancelIntent(mensaje);
  if (wantsNewOrder || wantsCancel) {
    const PAST_FREE_CANCEL_WINDOW: OrderState[] = [
      "dispatch_repartidor_pendiente",
      "repartidor_asignado",
      "recogiendo",
      "en_camino_cliente",
    ];
    const pastFreeCancelWindow =
      hasActivePedido && openPedido != null && PAST_FREE_CANCEL_WINDOW.includes(openPedido.estado);

    if (wantsCancel || (pastFreeCancelWindow && wantsNewOrder)) {
      await guardarMensajeChat({ telefono, texto: String(mensaje ?? ""), estado: "cliente" }).catch(() => {});
      const msg = "¿Quieres cancelar el pedido? Sí o No";
      await sendWhatsApp(telefono, msg);
      await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
      return { ok: true, role: "cliente", accion: "confirmar_cancelacion", pedidoId: openPedido?.id ?? null };
    }

    if (hasActivePedido && openPedido) {
      await cancelOpenPedido(openPedido, telefono, wantsNewOrder ? "hard_reset" : "cliente_cancelo").catch((e: unknown) => {
        console.error("[mandalo] cancelOpenPedido falló", { pedidoId: openPedido.id, message: getErrorMessage(e) });
      });
    }
    setSessionFlag(telefono, { pedido_en_proceso: true });
    const menuStores = await loadUxStores().catch(() => undefined);
    const msg = wantsNewOrder
      ? `✅ *Pedido anterior cancelado.*\n\n${buildGreeting(new Date(), menuStores)}`
      : await customerCancelText("✅ *Listo, cancelé tu pedido.*\n\nCuando quieras hacer uno nuevo, aquí estoy.");
    await rememberCursor(telefono, "categoria", null);
    await sendWhatsApp(telefono, msg);
    await guardarMensajeChat({ telefono, texto: msg, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: wantsNewOrder ? "hard_reset" : "cancelado_por_cliente" };
  }

  if (hasActivePedido && openPedido) {
    // Ubicación GPS compartida en cualquier punto del flujo: si el pedido ya
    // tiene tienda confirmada, no hay nada más que actualizar con ella aquí
    // (solo aplica mientras seguimos en fase de captura/confirmación).
    if (openPedido.estado === "confirmacion_cliente") {
      return handleEsperandoConfirmacionInicial(telefono, mensaje, openPedido, ubicacionCoords);
    }

    if (openPedido.estado === "confirmado_tiendas") {
      const full = await pedidoRepositoryV2.getPedidoById(openPedido.id);
      if (full) return handleConfirmadoTiendas(telefono, mensaje, full);
    }

    // A diferencia de pendiente_tiendas/esperando_apertura_tienda (estados
    // pasivos, el cliente solo espera), en ajuste_producto SÍ hay algo que
    // decidir — no puede caer en el branch genérico de abajo, que solo manda
    // un mensaje de "tu pedido sigue en proceso" sin procesar la respuesta.
    if (openPedido.estado === "ajuste_producto") {
      const full = await pedidoRepositoryV2.getPedidoById(openPedido.id);
      if (full) return handleAjusteProducto(telefono, mensaje, full);
    }

    if (openPedido.estado !== "seleccion_productos") {
      const flag = getSessionFlag(telefono);
      if (isRedundantConfirmationMessage(mensaje) || isOrderTrackingQuestion(mensaje) || !flag?.pedido_en_proceso) {
        // esperando_apertura_tienda es un estado pasivo como pendiente_tiendas
        // (el cliente no tiene nada que responder, solo espera) — a diferencia
        // de confirmacion_cliente/confirmado_tiendas, que sí necesitan
        // interpretar isYesConfirmation. El mensaje no puede ser estático
        // porque depende de qué tienda y a qué hora abre, así que se arma
        // dinámico aquí en vez de vivir en TRACKING_MESSAGES.
        let trackingBody = TRACKING_MESSAGES[openPedido.estado] ?? "Tu pedido sigue en proceso.\n\nTe aviso en cuanto haya una actualización.";
        if (openPedido.estado === "pendiente_tiendas") {
          const full = await pedidoRepositoryV2.getPedidoById(openPedido.id);
          if (full?.tienda?.usaCatalogoFijo) {
            trackingBody = `⏰ *Tu pedido ya está anotado.*\n\n${STORE_CONFIRM_WAIT_NOTE} Te aviso en cuanto vaya en camino.`;
          }
        }
        if (openPedido.estado === "esperando_apertura_tienda") {
          const full = await pedidoRepositoryV2.getPedidoById(openPedido.id);
          const tiendaNombre = full?.tienda?.nombre ?? "la tienda";
          const schedule = full?.tienda
            ? checkTiendaSchedule({
                horaApertura: full.tienda.horaApertura,
                horaCierre: full.tienda.horaCierre,
                diasCerrado: full.tienda.diasCerrado,
                horarioPorDia: full.tienda.horarioPorDia,
              })
            : null;
          const mandaloSchedule = checkMandaloSchedule();
          const sigueEsperando = (schedule && !schedule.withinSchedule) || !mandaloSchedule.withinSchedule;
          trackingBody = sigueEsperando
            ? `Sigue programado.\n\n${describeWhyWaiting({ tiendaNombre, tiendaSchedule: schedule ?? { withinSchedule: true }, mandaloSchedule })}.\n\nTe lo mando en cuanto se pueda.`
            : `*${tiendaNombre}* ya debería estar abierta.\n\nEn un momento te aviso que se mandó tu pedido.`;
        }
        const trackingMsg = `🧾 *Pedido #${openPedido.id}*\n\n${trackingBody}`;
        await sendWhatsApp(telefono, trackingMsg);
        await guardarMensajeChat({ telefono, texto: trackingMsg, estado: "bot" }).catch(() => {});
        return { ok: true, role: "cliente", stage: openPedido.estado, pedidoId: openPedido.id };
      }
    }
    // estado === "seleccion_productos": seguimos abajo con el flujo de captura.
  }

  if (openPedido && openPedido.estado === "seleccion_productos" && !catalogEngineIsLegacy()) {
    const catalogTurn = await handleFixedCatalogTurn(telefono, mensaje, openPedido, ubicacionCoords, {
      skipDeterministicUx: flowAction === "agent",
    }).catch((e: unknown) => {
      console.error("[mandalo] menú cerrado falló, sigo con el flujo de siempre", { message: getErrorMessage(e) });
      return null;
    });
    if (catalogTurn) return catalogTurn;
  }

  if (
    openPedido &&
    openPedido.estado === "seleccion_productos" &&
    !String(mensaje ?? "").trim() &&
    ubicacionCoords &&
    openPedido.snapshot_json.flags?.productosConfirmados === true &&
    openPedido.snapshot_json.flags?.agentCart === true &&
    openPedido.snapshot_json.latitud == null &&
    !String(openPedido.snapshot_json.addressText ?? "").trim()
  ) {
    const addressText = buildAddressTextFromCoords();
    const snapshot = {
      ...openPedido.snapshot_json,
      addressText,
      latitud: ubicacionCoords.latitude,
      longitud: ubicacionCoords.longitude,
    };
    await pedidoRepositoryV2.updatePedidoSnapshot({
      pedidoId: openPedido.id,
      estado: "confirmacion_cliente",
      snapshot,
      addressText,
      latitud: ubicacionCoords.latitude,
      longitud: ubicacionCoords.longitude,
    });
    const moved = await pedidoRepositoryV2.getOpenPedidoByCustomerPhone(telefono).catch(() => null);
    if (moved) return handleEsperandoConfirmacionInicial(telefono, "sí", moved, ubicacionCoords);
  }

  if (openPedido && openPedido.estado === "seleccion_productos" && String(mensaje ?? "").trim()) {
    const flags = openPedido.snapshot_json.flags;
    const onList = flags?.awaitingProductConfirm === true;
    const waitingAddress =
      flags?.productosConfirmados === true &&
      openPedido.snapshot_json.latitud == null &&
      !String(openPedido.snapshot_json.addressText ?? "").trim();
    const replyKind = classifyProductListReply(mensaje);
    const agentRevise = orderAgentEnabled() && flags?.agentCart === true && replyKind === "revise";
    if (!agentRevise && ((onList && replyKind !== "ignore") || (waitingAddress && (replyKind === "relist" || replyKind === "revise")))) {
      const productReply = await handleAwaitingProductList(telefono, mensaje, openPedido, ubicacionCoords);
      if (productReply) return productReply;
    }
  }

  const inCapture = !openPedido || openPedido.estado === "seleccion_productos";
  const agentOwnsOrder =
    orderAgentEnabled() &&
    Boolean(openPedido) &&
    (openPedido?.estado === "seleccion_productos" || openPedido?.estado === "confirmacion_cliente");
  if (inCapture && !agentOwnsOrder && !ubicacionCoords && String(mensaje ?? "").trim() && flowAction !== "agent") {
    const early = await tryDeterministicCustomerUx({ telefono, mensaje, openPedido }).catch((e: unknown) => {
      console.error("[mandalo] UX determinista falló, sigo con la IA", { message: getErrorMessage(e) });
      return null;
    });
    if (early) return early;
  }

  if (inCapture && !agentOwnsOrder && !ubicacionCoords && String(mensaje ?? "").trim()) {
    const held = await holdGeneralBot(telefono, mensaje, openPedido, false);
    if (held) return held;
  }

  // Modo conversación: si el usuario está charlando o expresando emociones,
  // contestamos con IA y NO aplicamos la lógica de captura en este turno.
  // Con el agente prendido, el pedido y el resumen no se los queda el bot general.
  if (!agentOwnsOrder && flowAction !== "agent" && isConversationModeMessage(mensaje)) {
    await guardarMensajeChat({ telefono, texto: String(mensaje ?? ""), estado: "cliente" }).catch(() => {});

    const historial = await fetchHistorialReciente(telefono, 12).catch(() => []);
    const currentOrderState = await getCurrentOrderStateForAgent(telefono);
    const respuesta = await getLLMResponse({
      historialReciente: (historial ?? [])
        .slice()
        .reverse()
        .map((m) => ({ role: m.estado === "bot" ? ("assistant" as const) : ("user" as const), content: String(m.texto ?? "") }))
        .filter((m) => m.content.trim()),
      supabaseJson: { maps_url: ubicacionCoords ? buildMapsLinkFromCoords(ubicacionCoords) : null },
      currentOrderState,
      userMessage: mensaje,
    });

    // A diferencia del flujo de captura (que puede caer al mensaje
    // estructurado de captureEngine si la IA no trae customer_reply), este
    // modo no tiene ningún respaldo estructurado propio — necesita su propio
    // mensaje genérico para no mandar un WhatsApp vacío.
    const customerReplyClean =
      sanitizeCustomerReply(String(respuesta.customer_reply ?? "")) ||
      "¿En qué te ayudo? Cuéntame qué se te antoja o qué necesitas. 🛒";
    await sendWhatsApp(telefono, customerReplyClean);
    await guardarMensajeChat({ telefono, texto: customerReplyClean, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "modo_conversacion" };
  }

  if (openPedido && openPedido.estado === "seleccion_productos" && orderAgentEnabled() && String(mensaje ?? "").trim()) {
    const agentTurn = await handleOrderAgentQuoteTurn(telefono, mensaje, openPedido, ubicacionCoords).catch((e: unknown) => {
      console.error("[mandalo] agente de abarrotes falló, sigo con el flujo de siempre", { message: getErrorMessage(e) });
      return null;
    });
    if (agentTurn) return agentTurn;
  }

  if (inCapture && orderAgentEnabled() && !ubicacionCoords && String(mensaje ?? "").trim() && !agentOwnsOrder) {
    const held = await holdGeneralBot(telefono, mensaje, openPedido, true);
    if (held) return held;
  }

  if (orderAgentEnabled() && inCapture && String(mensaje ?? "").trim()) {
    await guardarMensajeChat({ telefono, texto: String(mensaje ?? ""), estado: "cliente" }).catch(() => {});
    await sendWhatsApp(telefono, AGENT_REPEAT);
    await guardarMensajeChat({ telefono, texto: AGENT_REPEAT, estado: "bot" }).catch(() => {});
    return { ok: true, role: "cliente", accion: "agente_repite" };
  }

  // Flujo de captura (IA + captureEngine): solo cuando el agente de pedido está apagado.
  await guardarMensajeChat({ telefono, texto: String(mensaje ?? ""), estado: "cliente" }).catch((e: unknown) => {
    console.error("[mandalo] guardarMensajeChat(cliente) falló", { message: getErrorMessage(e) });
  });

  const historial = await fetchHistorialReciente(telefono, 12).catch((e: unknown): HistorialMessage[] => {
    console.error("[mandalo] fetchHistorialReciente falló", { message: getErrorMessage(e) });
    return [];
  });

  const currentOrderState = await getCurrentOrderStateForAgent(telefono);
  const respuesta = await getLLMResponse({
    historialReciente: (historial ?? [])
      .slice()
      .reverse()
      .map((m) => ({ role: m.estado === "bot" ? ("assistant" as const) : ("user" as const), content: String(m.texto ?? "") }))
      .filter((m) => m.content.trim()),
    supabaseJson: { maps_url: ubicacionCoords ? buildMapsLinkFromCoords(ubicacionCoords) : null },
    currentOrderState,
    userMessage: mensaje,
  });

  // El pin de GPS (si vino) es la fuente de verdad para la dirección: siempre gana
  // sobre cualquier dirección de texto que la IA haya interpretado en este turno.
  let llmOrderState: Record<string, unknown> | null = ubicacionCoords
    ? {
        ...ensureSafeLlmOrderState(respuesta.order_state),
        address_text: buildAddressTextFromCoords(),
        latitud: ubicacionCoords.latitude,
        longitud: ubicacionCoords.longitude,
      }
    : ((respuesta.order_state ?? null) as Record<string, unknown> | null);

  // La IA puede alucinar un business_id numérico que no corresponde a
  // ninguna fila real (bug confirmado en producción, 2026-09-12: la IA
  // mandó businessId:2 para "Hamburguesas Hotdogs George" — ese id no
  // existe en tiendas para NINGÚN negocio — y pedidoRepositoryV2 truena con
  // una violación de foreign key al crear pedido_tiendas, sin ningún
  // mensaje de vuelta al cliente, silencio total). Antes esto solo se
  // resolvía por nombre cuando la IA NO mandaba ID — dejaba pasar sin
  // validar cualquier número que sí mandara. Ahora SIEMPRE se revalida
  // contra la tabla real en cuanto hay un nombre, sin importar qué id haya
  // puesto la IA — el id de la IA nunca se usa directo para nada que toque
  // la base de datos.
  let usaCatalogoFijo = false;
  const llmBusinessName = String(llmOrderState?.business_name ?? llmOrderState?.businessName ?? "").trim();
  if (llmOrderState && llmBusinessName) {
    const resolved = await resolveTiendaStrictByName(llmBusinessName).catch(
      (): TiendaResolution => ({ status: "not_found" }),
    );

    // Horario de tienda (Sección 5 regla 6, agosto 2026): una tienda cerrada
    // ya NO rechaza el pedido — se sigue armando igual (items, dirección) y
    // se programa para dispararse en cuanto abra. El aviso de "está cerrada,
    // se le mandará a las X" se lo decimos en el resumen de confirmación
    // (handleEsperandoConfirmacionInicial), no aquí — ahí es donde Víctor
    // pidió que el cliente se entere, antes de decir SÍ.
    const attachedId = Number((currentOrderState as { businessId?: unknown }).businessId);
    const attachedName = String((currentOrderState as { businessName?: unknown }).businessName ?? "").trim();
    const sameAttached =
      (resolved.status === "found" || resolved.status === "closed") &&
      Number.isFinite(attachedId) &&
      attachedId > 0 &&
      resolved.id === attachedId;
    // El business_name del bot general no elige tienda a media charla.
    // Solo se conserva si ya se había pegado con un match determinista.
    if (sameAttached) {
      usaCatalogoFijo = resolved.usaCatalogoFijo;
      llmOrderState = {
        ...llmOrderState,
        business_id: resolved.id,
        businessId: resolved.id,
        business_name: resolved.nombre,
        businessName: resolved.nombre,
        business_phone: resolved.telefono,
        businessPhone: resolved.telefono,
      };
    } else if (Number.isFinite(attachedId) && attachedId > 0) {
      llmOrderState = {
        ...llmOrderState,
        business_id: attachedId,
        businessId: attachedId,
        business_name: attachedName || null,
        businessName: attachedName || null,
      };
    } else {
      llmOrderState = {
        ...llmOrderState,
        business_id: null,
        businessId: null,
        business_name: null,
        businessName: null,
        business_phone: null,
        businessPhone: null,
      };
    }
  }

  if (!usaCatalogoFijo) {
    const snapId = Number(
      (llmOrderState as { business_id?: unknown } | null)?.business_id ??
        (currentOrderState as { businessId?: unknown }).businessId,
    );
    if (Number.isFinite(snapId) && snapId > 0) {
      const { data, error } = await getSupabaseAdmin()
        .from("tiendas")
        .select("usa_catalogo_fijo")
        .eq("id", snapId)
        .maybeSingle();
      if (!error) usaCatalogoFijo = (data as { usa_catalogo_fijo?: unknown } | null)?.usa_catalogo_fijo === true;
    }
  }

  let forceBusiness = false;
  let forceReplaceItems = false;
  let storeKind: StoreKind | null = null;
  try {
    const uxStores = await loadUxStores();
    const currentId = Number((currentOrderState as { businessId?: unknown }).businessId);
    const currentItems = Array.isArray((currentOrderState as { items?: unknown }).items)
      ? (currentOrderState as { items: unknown[] }).items
      : [];
    const mentioned = storeSwitchFromCapture({
      message: mensaje,
      stores: uxStores,
      currentStoreId: Number.isFinite(currentId) && currentId > 0 ? currentId : null,
      orderInProgress: currentItems.length > 0,
    });
    const kindId = Number(
      (llmOrderState as { business_id?: unknown } | null)?.business_id ??
        (currentOrderState as { businessId?: unknown }).businessId,
    );
    const currentStore = uxStores.find((store) => store.id === (mentioned?.id ?? (Number.isFinite(currentId) && currentId > 0 ? currentId : kindId)));
    if (currentStore) storeKind = storeKindFromCategoria(currentStore.categoria);
    if (mentioned && (!Number.isFinite(currentId) || currentId <= 0 || mentioned.id !== currentId)) {
      const text = normalizeUxText(mensaje);
      const rawItems = Array.isArray((llmOrderState as { items?: unknown } | null)?.items)
        ? (llmOrderState as { items: unknown[] }).items
        : [];
      const kept = rawItems.filter((item) => {
        const row = item as { nombre_producto?: unknown; nombre?: unknown; name?: unknown };
        const nombre = normalizeUxText(String(row.nombre_producto ?? row.nombre ?? row.name ?? ""));
        const probe = nombre.slice(0, Math.min(12, nombre.length));
        return probe.length >= 4 && text.includes(probe);
      });
      llmOrderState = {
        ...(llmOrderState ?? {}),
        business_id: mentioned.id,
        businessId: mentioned.id,
        business_name: mentioned.nombre,
        businessName: mentioned.nombre,
        business_phone: mentioned.telefono,
        businessPhone: mentioned.telefono,
        items: kept,
      };
      usaCatalogoFijo = mentioned.usaCatalogoFijo;
      forceBusiness = true;
      forceReplaceItems = true;
    }
  } catch (e: unknown) {
    console.error("[mandalo] no se pudo cambiar de tienda en la captura", { message: getErrorMessage(e) });
  }

  const knownZoneNames = await fetchZonasCobertura();
  let catalogRows: CatalogPriceRow[] | undefined;
  if (usaCatalogoFijo) {
    const catalogId = Number(
      (llmOrderState as { business_id?: unknown } | null)?.business_id ??
        (currentOrderState as { businessId?: unknown }).businessId,
    );
    if (Number.isFinite(catalogId) && catalogId > 0) {
      catalogRows = await pedidoRepositoryV2.getProductosTiendaActivos(catalogId).catch(() => []);
    }
  }
  const captureResult = await captureEngine.processCustomerCapture({
    customerPhone: telefono,
    customerName: String(currentOrderState?.customerName ?? "").trim() || null,
    userMessage: mensaje,
    currentSnapshot: null,
    llmOrderState: llmOrderState as Record<string, unknown> | null,
    knownZoneNames,
    feeNote: formatPreConfirmFeeNote(usaCatalogoFijo ? "catalogo" : "cotiza_tienda"),
    forceBusiness,
    forceReplaceItems,
    quoteStore: !usaCatalogoFijo,
    catalog: catalogRows,
    storeKind,
    pinnedLocation: ubicacionCoords,
  });

  console.log("[captureEngine] pedido:", {
    pedidoId: captureResult.pedidoId,
    nextState: captureResult.nextState,
    readyForConfirmation: captureResult.readyForConfirmation,
    itemCount: captureResult.items.length,
    missingFields: captureResult.validation.missingFields,
  });

  // Mientras falte información, dejamos que hable la IA: ya trae el hilo de la
  // conversación (historial + order_state) y el prompt le pide preguntar una
  // sola cosa a la vez sin repetirse. El mensaje fijo de captureEngine se
  // reserva para el resumen final de confirmación, donde sí necesitamos texto
  // exacto/estructurado (tienda, productos, dirección) y no una paráfrasis.
  const llmReplyClean = sanitizeCustomerReply(String(respuesta.customer_reply ?? ""));
  // Respaldo determinista de BLOQUE 7 (mandaloPrompt.ts): si el pedido NO está
  // listo de verdad (según el backend) pero la IA de todos modos sonó a que
  // ya quedó confirmado ("tu pedido está confirmado", "pedido listo"...), no
  // se manda ese texto — bug real confirmado en producción (pedido #40: la
  // IA dijo "confirmado" dos veces la noche anterior sin que el pedido
  // llegara nunca a confirmacion_cliente, y el cliente se quedó creyendo que
  // ya estaba hecho).
  const llmReplySafe =
    !captureResult.readyForConfirmation && containsFalseConfirmationClaim(llmReplyClean)
      ? "Voy anotando tu pedido. En cuanto tenga todo listo te paso el resumen para que lo confirmes. 🛒"
      : llmReplyClean;
  // En tienda que cotiza, una línea vaga no se cierra con el texto de la IA:
  // se pregunta marca, tamaño o cantidad. En menú fijo, la misma pregunta
  // sale solo del hueco que el cliente no dijo (sin anotar chica ni una pieza
  // de más).
  const quoteQuestion = captureResult.validation.issues.find((issue) => issue.customerQuestion)?.customerQuestion;
  const missingStore = captureResult.validation.missingFields.includes("negocio");
  let customerMessage =
    captureResult.readyForConfirmation || (Boolean(quoteQuestion) && !missingStore)
      ? captureResult.customerMessage
      : llmReplySafe || captureResult.customerMessage;

  if (captureResult.readyForConfirmation && usaCatalogoFijo && captureResult.snapshot.businessId) {
    const priced = await catalogPriceLines(captureResult.snapshot.businessId, captureResult.items).catch(() => null);
    if (priced) {
      customerMessage = buildCustomerMessage({
        validation: captureResult.validation,
        snapshot: captureResult.snapshot,
        items: captureResult.items,
        pricedLines: priced.lines.join("\n"),
        feeNote: formatCatalogReceiptFee(priced.subtotal),
      });
    }
  }

  if (!captureResult.readyForConfirmation && replyClaimsMissingMenu(customerMessage)) {
    const replacement = await catalogReplyReplacingMissingMenu({ telefono, mensaje, openPedido }).catch((e: unknown) => {
      console.error("[mandalo] respaldo de menú falló", { message: getErrorMessage(e) });
      return null;
    });
    if (replacement) {
      const currentId = Number(captureResult.snapshot.businessId);
      await rememberStoreChoice(
        telefono,
        mensaje,
        replacement.store,
        !Number.isFinite(currentId) || currentId !== replacement.store.id,
      ).catch(() => {});
      await sendCatalogMenu(telefono, replacement.store, replacement.caption);
      await guardarMensajeChat({ telefono, texto: replacement.caption, estado: "bot" }).catch(() => {});
      return {
        ok: true,
        role: "cliente",
        pedidoId: captureResult.pedidoId,
        stage: captureResult.nextState,
        readyForConfirmation: false,
      };
    }
  }

  await sendWhatsApp(telefono, customerMessage);
  await guardarMensajeChat({ telefono, texto: customerMessage, estado: "bot" }).catch((e: unknown) => {
    console.error("[mandalo] guardarMensajeChat(bot) falló", { message: getErrorMessage(e) });
  });

  return {
    ok: true,
    role: "cliente",
    pedidoId: captureResult.pedidoId,
    stage: captureResult.nextState,
    readyForConfirmation: captureResult.readyForConfirmation,
  };
}

// --- Tienda ---

// Cierra el estado ajuste_producto (CLAUDE.md Sección 6 paso 5, existía en la
// máquina de estados sin lógica real detrás): la tienda reporta que un
// producto puntual no está disponible mientras cotiza, ANTES de mandar
// #PRECIO. El pedido completo no se cancela — se pausa solo ese producto y el
// cliente decide (handleAjusteProducto abajo). Mismas validaciones de
// ownership/estado que handleTiendaMessage porque comparte el mismo
// remitente/comando de "ORDEN #<id> ...".
const MENSAJE_PEDIDO_NO_ENCONTRADO = (ordenId: number) =>
  `🏪 No encontré el pedido *#${ordenId}*.\n\nVerifica el número e intenta de nuevo.`;

async function replyPedidoAusente(telefono: string, ordenId: number): Promise<JsonObject> {
  const vencido = await pedidoRepositoryV2.findRecentTimeoutArchive(ordenId).catch((e: unknown) => {
    console.error("[mandalo] no se pudo leer el archivo del pedido", { ordenId, message: getErrorMessage(e) });
    return false;
  });
  const msg = vencido ? mensajeTiendaPedidoVencido(ordenId) : MENSAJE_PEDIDO_NO_ENCONTRADO(ordenId);
  await sendWhatsApp(telefono, msg);
  return {
    ok: true,
    role: "tienda",
    ordenId,
    error: vencido ? "PEDIDO_CANCELADO_POR_TIEMPO" : "PEDIDO_NO_ENCONTRADO",
  };
}

async function handleTiendaProductoNoDisponible(
  telefono: string,
  tiendaId: number,
  ordenId: number,
  productoTexto: string,
): Promise<JsonObject> {
  const pedido = await pedidoRepositoryV2.getPedidoById(ordenId);
  if (!pedido) return replyPedidoAusente(telefono, ordenId);

  if (!pedido.tienda || pedido.tienda.tiendaId !== tiendaId) {
    const msg = "🏪 Ese pedido no corresponde a tu negocio.\n\nVerifica el número de orden.";
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, error: "TIENDA_NO_CORRESPONDE" };
  }

  if (pedido.estado !== "pendiente_tiendas") {
    const msg = `🏪 Ese pedido ya no está esperando cotización.\n\nEstado actual: *${pedido.estado}*.`;
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, error: "ESTADO_INVALIDO" };
  }

  const nombres = partirProductosNoDisponibles(productoTexto);
  const found: Array<{ id: number; nombreProducto: string }> = [];
  const missing: string[] = [];
  for (const nombre of nombres) {
    const item = await pedidoRepositoryV2.findPedidoItemByText(pedido.tienda.pedidoTiendaId, nombre);
    if (!item || found.some((row) => row.id === item.id)) {
      if (!item) missing.push(nombre);
      continue;
    }
    const row = pedido.items.find((it) => it.id === item.id);
    if (row?.disponible === false) {
      missing.push(nombre);
      continue;
    }
    found.push(item);
  }

  const activos = pedido.items.filter((item) => item.disponible !== false);
  if (!found.length || missing.length) {
    const msg = mensajeTiendaProductoNoEncontrado(
      ordenId,
      missing.join(", ") || productoTexto,
      formatItemsForMessage(activos),
      activos[0]?.nombreProducto ?? "producto",
    );
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, error: "PRODUCTO_NO_ENCONTRADO" };
  }

  const restantes = activos.filter((item) => !found.some((row) => row.id === item.id));
  if (!restantes.length) {
    for (const item of found) {
      await pedidoRepositoryV2.removePedidoItem(item.id);
    }
    await cancelOpenPedido(
      { id: pedido.id, estado: pedido.estado, snapshot_json: pedido.snapshot },
      pedido.clienteTelefono,
      "sin_productos_tras_faltante_tienda",
    );
    const msgCliente = mensajeClientePedidoVacioPorFaltante({
      tiendaNombre: pedido.tienda.nombre,
      pedidoId: pedido.id,
      faltantes: found.map((item) => item.nombreProducto),
    });
    await sendWhatsApp(pedido.clienteTelefono, msgCliente);
    await guardarMensajeChat({ telefono: pedido.clienteTelefono, texto: msgCliente, estado: "bot" }).catch(() => {});
    return { ok: true, role: "tienda", ordenId, accion: "cancelado_sin_productos" };
  }

  const catalogo = pedido.tienda.usaCatalogoFijo === true;
  let pedidoTexto = formatItemsForMessage(restantes);
  let subtotal: number | null = null;
  if (catalogo) {
    const menu = await pedidoRepositoryV2.getProductosTiendaActivos(pedido.tienda.tiendaId);
    const priced = priceCatalogOrder(
      restantes.map((item) => ({ nombre_producto: item.nombreProducto, cantidad: item.cantidad })),
      menu,
    );
    pedidoTexto = priced.lines.join("\n");
    subtotal = priced.subtotal;
  }
  const body = mensajeClienteConfirmarSinProductos({
    tiendaNombre: pedido.tienda.nombre,
    faltantes: found.map((item) => item.nombreProducto),
    pedidoTexto,
    subtotal,
    catalogo,
  });
  await askCustomerAboutRemovedItems({ pedido, removed: found, body });
  const lista = found.map((item) => `*${item.nombreProducto}*`).join(", ");
  await sendWhatsApp(
    telefono,
    `✅ *Recibido, gracias.*\n\nYa le avisé al cliente que no hay: ${lista}.\n\nEn cuanto me diga si lo dejamos así, seguimos.`,
  );

  return { ok: true, role: "tienda", ordenId, accion: "producto_no_disponible", itemId: found[0]?.id ?? null };
}

async function handleTiendaConfirmo(telefono: string, tiendaId: number, ordenId: number): Promise<JsonObject> {
  const pedido = await pedidoRepositoryV2.getPedidoById(ordenId);
  if (!pedido) return replyPedidoAusente(telefono, ordenId);
  if (!pedido.tienda || pedido.tienda.tiendaId !== tiendaId) {
    const msg = "🏪 Ese pedido no corresponde a tu negocio.\n\nVerifica el número de orden.";
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, error: "TIENDA_NO_CORRESPONDE" };
  }
  if (pedido.estado !== "pendiente_tiendas") {
    const msg = `🏪 Ese pedido ya no está esperando confirmación.\n\nEstado actual: *${pedido.estado}*.`;
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, error: "ESTADO_INVALIDO" };
  }
  if (!pedido.tienda.usaCatalogoFijo) {
    const msg = `🏪 Este pedido se cotiza con precio.\n\n*Responde así:*\nORDEN #${ordenId} PRECIO 150`;
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, accion: "guia_formato" };
  }

  const activos = pedido.items.filter((item) => item.disponible !== false);
  const menu = await pedidoRepositoryV2.getProductosTiendaActivos(pedido.tienda.tiendaId);
  const priced = priceCatalogOrder(
    activos.map((item) => ({ nombre_producto: item.nombreProducto, cantidad: item.cantidad })),
    menu,
  );
  if (priced.subtotal == null) {
    const msg = `🏪 No pude cerrar el precio del menú del pedido #${ordenId}.\n\nRevisa que los productos sigan en el menú.`;
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, error: "SIN_PRECIO" };
  }

  const couriers = await findAvailableCouriers();
  if (!couriers.length) {
    await cancelBecauseNoCourier({
      pedido,
      customerPhone: pedido.clienteTelefono,
      notifyStore: true,
      deliverCustomer: (body) => deliverToCustomer(pedido.clienteTelefono, body),
    });
    return { ok: true, role: "tienda", ordenId, accion: "sin_repartidor" };
  }

  await finalizeStoreQuote({
    pedido,
    subtotal: priced.subtotal,
    actorTipo: "tienda",
    itemLines: priced.lines,
    customerUpdate: "none",
  });
  const fresh = await pedidoRepositoryV2.getPedidoById(pedido.id);
  if (!fresh) return { ok: false, role: "tienda", ordenId, error: "PEDIDO_NO_ENCONTRADO" };

  try {
    await offerOrderToCouriers({
      pedido: fresh,
      customerPhone: fresh.clienteTelefono,
      couriers,
      actorTipo: "sistema",
      deliverCustomer: (body) => deliverToCustomer(fresh.clienteTelefono, body),
    });
  } catch (e: unknown) {
    console.error("[mandalo] la tienda confirmó pero no se ofreció al repartidor", { pedidoId: pedido.id, message: getErrorMessage(e) });
    const msg = `🏪 Recibí la confirmación del pedido #${ordenId}, pero no pude avisarle al repartidor.\n\nAvísame y lo reintento.`;
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, error: "DISPATCH_REPARTIDOR" };
  }

  await sendWhatsApp(telefono, `✅ *Recibido, gracias.*\n\nPedido *#${ordenId}* confirmado. Ya lo mando al repartidor.`);
  return { ok: true, role: "tienda", ordenId, accion: "confirmado_tienda" };
}

async function handleTiendaAcuse(telefono: string, tiendaId: number, ordenId: number): Promise<JsonObject> {
  const pedido = await pedidoRepositoryV2.getPedidoById(ordenId);
  if (!pedido) return replyPedidoAusente(telefono, ordenId);
  if (!pedido.tienda || pedido.tienda.tiendaId !== tiendaId) {
    const msg = "🏪 Ese pedido no corresponde a tu negocio.\n\nVerifica el número de orden.";
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, error: "TIENDA_NO_CORRESPONDE" };
  }
  await pedidoRepositoryV2.appendPedidoEvento({
    pedidoId: pedido.id,
    tipoEvento: "acuse_tienda",
    estadoOrigen: pedido.estado,
    estadoDestino: pedido.estado,
    actorTipo: "tienda",
    payload: { command: "OK", ordenId },
  });
  const msg = formatStoreOkAck(ordenId);
  await sendWhatsApp(telefono, msg);
  return { ok: true, role: "tienda", ordenId, accion: "acuse_ok" };
}

async function handleTiendaMessage(telefono: string, mensaje: string, tiendaId: number): Promise<JsonObject> {
  const chatter = classifyRoleChatter(String(mensaje));
  if (chatter !== "message") {
    console.log("[mandalo] tienda: no contesto un eco ni un acuse suelto", { chatter });
    return { ok: true, role: "tienda", ignored: chatter === "echo" ? "ECHO" : "ACK" };
  }

  const acuse = extraerAcuseOk(String(mensaje));
  if (acuse) return handleTiendaAcuse(telefono, tiendaId, acuse);

  const noDisponible = extraerComandoNoDisponible(String(mensaje));

  if (noDisponible) {
    return handleTiendaProductoNoDisponible(telefono, tiendaId, noDisponible.ordenId, noDisponible.productoTexto);
  }

  const confirmoId = extraerComandoConfirmoTienda(String(mensaje));
  if (confirmoId) return handleTiendaConfirmo(telefono, tiendaId, confirmoId);

  let ordenId = extraerOrdenId(String(mensaje));
  let precio = extraerPrecio(String(mensaje));
  if (!ordenId || precio == null || Number.isNaN(precio)) {
    const openIds = await pedidoRepositoryV2.listPedidoIdsAwaitingStoreQuote(tiendaId).catch((e: unknown) => {
      console.error("[mandalo] no se pudieron leer los pedidos abiertos de la tienda", { message: getErrorMessage(e) });
      return [] as number[];
    });
    const plan = planStoreFreeText({ text: String(mensaje), openOrderIds: openIds });
    if (plan.action === "ignore") {
      return { ok: true, role: "tienda", ignored: "ECHO" };
    }
    if (plan.action === "guide") {
      await sendWhatsApp(telefono, plan.body);
      return { ok: true, role: "tienda", accion: "guia_formato" };
    }
    ordenId = plan.pedidoId;
    precio = plan.amount;
  }

  const pedido = await pedidoRepositoryV2.getPedidoById(ordenId);
  if (!pedido) return replyPedidoAusente(telefono, ordenId);

  if (!pedido.tienda || pedido.tienda.tiendaId !== tiendaId) {
    const msg = "🏪 Ese pedido no corresponde a tu negocio.\n\nVerifica el número de orden.";
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, error: "TIENDA_NO_CORRESPONDE" };
  }

  if (pedido.estado !== "pendiente_tiendas") {
    const msg = `🏪 Ese pedido ya no está esperando cotización.\n\nEstado actual: *${pedido.estado}*.`;
    await sendWhatsApp(telefono, msg);
    return { ok: true, role: "tienda", ordenId, error: "ESTADO_INVALIDO" };
  }

  const subtotal = Number(precio);
  const activos = pedido.items.filter((item) => item.disponible !== false);
  let catalogEstimate: number | null = null;
  try {
    const menu = await pedidoRepositoryV2.getProductosTiendaActivos(pedido.tienda.tiendaId);
    catalogEstimate = priceCatalogOrder(
      activos.map((item) => ({ nombre_producto: item.nombreProducto, cantidad: item.cantidad })),
      menu,
    ).subtotal;
  } catch (e: unknown) {
    console.error("[mandalo] no se pudo estimar el precio del catálogo", { ordenId, message: getErrorMessage(e) });
  }
  const preguntado = Number(pedido.metadata.precio_bajo_pedido);
  if (
    debePedirConfirmacionDePrecio({
      subtotal,
      itemCount: activos.length,
      catalogEstimate,
      precioYaPreguntado: Number.isFinite(preguntado) ? preguntado : null,
    })
  ) {
    await pedidoRepositoryV2
      .setPedidoEstado({
        pedidoId: pedido.id,
        estado: pedido.estado,
        metadataPatch: { precio_bajo_pedido: subtotal },
      })
      .catch((e: unknown) => {
        console.error("[mandalo] no se pudo anotar el precio bajo", { ordenId, message: getErrorMessage(e) });
      });
    await sendWhatsApp(telefono, mensajeTiendaPrecioDudoso(ordenId, subtotal));
    return { ok: true, role: "tienda", ordenId, error: "PRECIO_BAJO", accion: "confirmar_precio" };
  }

  const { total } = await finalizeStoreQuote({ pedido, subtotal, actorTipo: "tienda" });

  // Confirmación corta a la tienda misma — sin esto, el dueño manda el precio
  // y no vuelve a saber nada, no tiene forma de confirmar que su mensaje se
  // procesó bien (a diferencia del repartidor, que sí recibe un ack aquí abajo).
  await sendWhatsApp(telefono, `✅ *Recibido, gracias.*\n\nYa le avisé al cliente el total del pedido *#${ordenId}*.`);

  return { ok: true, role: "tienda", ordenId, total };
}

// --- Repartidor ---

async function handleRepartidorMessage(telefono: string, mensaje: string): Promise<JsonObject> {
  const text = String(mensaje ?? "");
  const chatter = classifyRoleChatter(text);
  if (chatter !== "message") {
    console.log("[mandalo] repartidor: no contesto un eco ni un acuse suelto", { chatter });
    return { ok: true, role: "repartidor", ignored: chatter === "echo" ? "ECHO" : "ACK" };
  }
  const parseResult = await courierCommandParser.handleIncomingCommand({ senderPhone: telefono, text });

  if (!parseResult.ok) {
    await sendWhatsApp(telefono, parseResult.courierMessage);
    return { ok: true, role: "repartidor", accion: parseResult.action, ordenId: parseResult.pedidoId ?? null };
  }

  const pedido = await pedidoRepositoryV2.getPedidoById(parseResult.pedidoId);
  const telefonoCliente = pedido?.clienteTelefono ?? null;
  const telefonoClienteWa = telefonoCliente ? ensureMxWhatsappIntl(telefonoCliente) : null;

  if (parseResult.action === "confirmed") {
    if (telefonoCliente) {
      const msgCliente = `✅ *Pedido #${parseResult.pedidoId}*\n\n¡Excelente! *${parseResult.courierName}* aceptó tu pedido.\n\nEn cuanto lo recoja, te aviso.`;
      await outboxRepository.enqueueOutboundMessage({
        pedidoId: parseResult.pedidoId,
        tipoMensaje: "notificacion_cliente",
        destinatarioTipo: "cliente",
        telefonoDestino: telefonoClienteWa ?? telefonoCliente,
        payload: { body: msgCliente },
        idempotencyKey: `pedido:${parseResult.pedidoId}:cliente:repartidor_confirmado:v1`,
      });
      await guardarMensajeChat({ telefono: telefonoCliente, texto: msgCliente, estado: "bot" }).catch(() => {});
    }

    if (parseResult.tiendaTelefono) {
      const msgTienda = `🛵 *Pedido #${parseResult.pedidoId}*\n\nLo tomó el repartidor *${parseResult.courierName}*.`;
      const tiendaTelefono = ensureMxWhatsappIntl(parseResult.tiendaTelefono);
      logBusinessDispatch({ orderId: parseResult.pedidoId, tiendaId: parseResult.tiendaId, tiendaNombre: parseResult.tiendaNombre, tiendaTelefono, to: tiendaTelefono, body: msgTienda });
      await outboxRepository.enqueueOutboundMessage({
        pedidoId: parseResult.pedidoId,
        tipoMensaje: "cotizacion_tienda",
        destinatarioTipo: "negocio",
        destinatarioId: parseResult.tiendaId,
        telefonoDestino: tiendaTelefono,
        payload: { body: msgTienda },
        idempotencyKey: `pedido:${parseResult.pedidoId}:store_notice_courier_accepted:v1`,
      });
    }

    const ack = `✅ *Aceptación registrada*\n\nPedido *#${parseResult.pedidoId}*.`;
    await sendWhatsApp(telefono, ack);
    return { ok: true, role: "repartidor", accion: "aceptado", ordenId: parseResult.pedidoId, repartidorNombre: parseResult.courierName };
  }

  if (parseResult.action === "picked_up") {
    if (telefonoCliente) {
      const msgCliente = `🛵 *Pedido #${parseResult.pedidoId}*\n\n*${parseResult.courierName}* ya tiene tu pedido y está en camino.`;
      await outboxRepository.enqueueOutboundMessage({
        pedidoId: parseResult.pedidoId,
        tipoMensaje: "notificacion_cliente",
        destinatarioTipo: "cliente",
        telefonoDestino: telefonoClienteWa ?? telefonoCliente,
        payload: { body: msgCliente },
        idempotencyKey: `pedido:${parseResult.pedidoId}:cliente:pedido_recogido:v1`,
      });
      await guardarMensajeChat({ telefono: telefonoCliente, texto: msgCliente, estado: "bot" }).catch(() => {});
    }
    const ack = `✅ *Recogida registrada*\n\nPedido *#${parseResult.pedidoId}*.`;
    await sendWhatsApp(telefono, ack);
    return { ok: true, role: "repartidor", accion: "en_camino", ordenId: parseResult.pedidoId };
  }

  // delivered
  if (telefonoCliente) {
    const msgCliente = `✅ *Pedido #${parseResult.pedidoId} entregado.*\n\n¡*Gracias por tu compra y por confiar en nosotros*!\n\nBuen provecho.`;
    await outboxRepository.enqueueOutboundMessage({
      pedidoId: parseResult.pedidoId,
      tipoMensaje: "notificacion_cliente",
      destinatarioTipo: "cliente",
      telefonoDestino: telefonoClienteWa ?? telefonoCliente,
      payload: { body: msgCliente },
      idempotencyKey: `pedido:${parseResult.pedidoId}:cliente:pedido_entregado:v1`,
    });
    await guardarMensajeChat({ telefono: telefonoCliente, texto: msgCliente, estado: "bot" }).catch(() => {});
  }
  const ack = `✅ *Entrega registrada*\n\nPedido *#${parseResult.pedidoId}*.`;
  await sendWhatsApp(telefono, ack);

  // Reporte semanal (brief sección 5): contador agregado, no guarda nada del
  // pedido en sí.
  await metricsRepository.incrementMetric("pedidos_entregados").catch((e: unknown) => {
    console.error("[mandalo] incrementMetric falló (pedidos_entregados)", { pedidoId: parseResult.pedidoId, message: getErrorMessage(e) });
  });
  if (pedido?.totalCliente != null) {
    await metricsRepository.incrementMetric("ingresos_entregados", pedido.totalCliente).catch((e: unknown) => {
      console.error("[mandalo] incrementMetric falló (ingresos_entregados)", { pedidoId: parseResult.pedidoId, message: getErrorMessage(e) });
    });
  }

  // Retención (CLAUDE.md Sección 4): va al final, después de encolar el
  // mensaje de cierre al cliente — admin_notificaciones.pedido_id no acepta
  // un id que ya no exista.
  if (telefonoCliente) {
    await pedidoRepositoryV2
      .finalizePedidoRetention({ pedidoId: parseResult.pedidoId, customerPhone: telefonoCliente })
      .catch((e: unknown) => {
        console.error("[mandalo] finalizePedidoRetention falló tras entrega", {
          pedidoId: parseResult.pedidoId,
          message: getErrorMessage(e),
        });
      });
  }
  return { ok: true, role: "repartidor", accion: "completado", ordenId: parseResult.pedidoId };
}

export async function processMandaloWebhook(incoming: IncomingWhatsAppMessage): Promise<JsonObject> {
  // Backdoor admin: RESET_BOT <NUMERO_TELEFONO>
  const bodyTextRaw = String(incoming.body ?? "");
  if (await isAdminSender(incoming.from)) {
    const m = bodyTextRaw.match(/^\s*RESET_BOT\s+([0-9+\-\s]{8,})\s*$/i);
    if (m?.[1]) {
      const target = normalizePhone(m[1]);
      const openPedido = await pedidoRepositoryV2.getOpenPedidoByCustomerPhone(target).catch(() => null);
      if (openPedido && !isTerminalState(openPedido.estado)) {
        await cancelOpenPedido(openPedido, target, "reset_bot_admin").catch(() => {});
      }
      sessionFlags.delete(target);
      const msg = `✅ RESET aplicado. Número desbloqueado: ${target}`;
      await sendWhatsApp(normalizePhone(incoming.from), msg);
      await guardarMensajeChat({ telefono: normalizePhone(incoming.from), texto: msg, estado: "bot" }).catch(() => {});
      return { ok: true, role: "admin", accion: "reset_bot", target };
    }
  }

  const actor = await detectActorByPhone(incoming.from);

  if (actor.role === "tienda") {
    return handleTiendaMessage(actor.telefono, incoming.body, actor.tiendaId);
  }

  if (actor.role === "repartidor") {
    return handleRepartidorMessage(actor.telefono, incoming.body);
  }

  // Fallback conservador: mensaje con forma "ORDEN ... PRECIO ..." desde un
  // número que no se reconoció por rol pero sí está en la tabla de tiendas
  // (protege contra staleness de la caché de 60s de detectActorByPhone).
  const bodyText = bodyTextRaw;
  const looksLikeTiendaPrecio = /\borden\b/i.test(bodyText) && /\bprecio\b/i.test(bodyText);
  if (looksLikeTiendaPrecio) {
    const senderPhone = normalizePhone(String(incoming.from));
    const okTienda = await isTiendaSenderPhone(incoming.from);
    if (okTienda) {
      const explicitOrderId = extraerOrdenId(bodyText);
      const pedido = explicitOrderId ? await pedidoRepositoryV2.getPedidoById(explicitOrderId) : null;
      if (pedido?.tienda) {
        return handleTiendaMessage(senderPhone, bodyText, pedido.tienda.tiendaId);
      }
    } else {
      console.error("[mandalo] ORDEN+PRECIO recibido desde número no validado como tienda; ignorando fallback", { from: incoming.from });
    }
  }

  // Fallback: si detectActorByPhone no reconoce al repartidor (caché stale),
  // intentamos matchear directo contra repartidores.
  const courier = await findCourierByPhone(incoming.from);
  if (courier) {
    return handleRepartidorMessage(normalizePhone(String(incoming.from)), incoming.body);
  }

  const media: CustomerMedia = incoming.liveLocation
    ? "live_location"
    : incoming.location || incoming.locationAttempt
      ? "location"
      : incoming.mediaKind
        ? incoming.mediaKind
        : "text";
  return handleClienteMessage(actor.telefono, incoming.body, incoming.location, media);
}
