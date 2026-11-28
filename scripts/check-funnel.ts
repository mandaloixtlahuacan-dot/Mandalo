/**
 * Historial de pedidos y arreglos del embudo.
 * No llama a OpenAI, no manda WhatsApp y no escribe en Supabase real.
 *
 *   npx tsx --import ./scripts/sim/preload.mjs scripts/check-funnel.ts
 */
import { getSupabaseAdmin } from "../src/lib/supabaseAdmin";
import { deriveCaptureStep, stampCaptureSnapshot } from "../src/lib/captureFunnel";
import { isCancelIntent } from "../src/lib/messages";
import { questionShaped, validateToolCall } from "../src/lib/orderAgent/validate";
import { runOrderAgentTurn } from "../src/lib/orderAgent/loop";
import type { AgentModel, AgentProduct, AgentStore } from "../src/lib/orderAgent/types";
import { finalizePedidoRetention, historialRelationMissing, updatePedidoSnapshot } from "../src/lib/repositories/pedidoRepositoryV2";
import {
  BUILDING_NUDGE_AFTER_MS,
  BUILDING_NUDGE_TEXT,
  INACTIVE_AFTER_MS,
  buildingNudgeEnabled,
  isOwnOutboundCopy,
  shouldSendBuildingNudge,
} from "../src/lib/reliability";
import { createOrderTimeoutWorker } from "../src/lib/services/orderTimeoutWorker";
import { MemoryDatabase, type MemoryRow } from "./sim/memory-db";

const failures: string[] = [];
function check(name: string, ok: boolean, detail = ""): void {
  if (ok) return;
  failures.push(detail ? `${name}: ${detail}` : name);
}

const db = new MemoryDatabase();
const sim = globalThis as { __MANDALO_SIM__?: { supabase: unknown } };
sim.__MANDALO_SIM__ = { supabase: db.client() };
if (getSupabaseAdmin() !== sim.__MANDALO_SIM__.supabase) {
  console.error("check-funnel tiene que correr con el simulador en memoria, no contra Supabase.");
  process.exit(1);
}

const pekes: AgentStore = {
  id: 7,
  name: "Mini Super Peke's",
  category: "abarrotes",
  catalogMode: "list",
  hasProductList: true,
};

function product(id: number, name: string, brand: string | null = null): AgentProduct {
  return {
    id,
    name,
    brand,
    presentation: null,
    price: null,
    available: true,
    unit: "pz",
    variants: [],
    alias: [],
    category: null,
  };
}

const nescafe = [
  product(1, "Nescafe Clasico 120 g", "Nescafe"),
  product(2, "Nescafe Decaf 100 g", "Nescafe"),
];

const garbled = validateToolCall({
  call: {
    id: "q",
    name: "ask_customer",
    arguments: { text: "¿Qué tipo de Nescafe quieres?", candidate_ids: [1, 2] },
  },
  store: pekes,
  products: nescafe,
  cart: [],
  pending: null,
  nextLineId: "l1",
  searches: [{ query: "nescafe", products: nescafe }],
  customerMessage: "nescafe",
});
check("pregunta-no-filtra", garbled.ok === true, garbled.ok ? "" : garbled.error);
if (garbled.ok && garbled.question) {
  check("muestra-nescafe", garbled.question.question.includes("Nescafe Clasico") && garbled.question.question.includes("Nescafe Decaf"));
  check("no-encontre-tipo", !/No encontré/i.test(garbled.question.question) && !/Tipo Nescafe/i.test(garbled.question.question));
  check("query-no-es-pregunta", !questionShaped(String(garbled.question.query ?? "")) && garbled.question.query === "nescafe");
  check("siguen-los-ids", garbled.question.candidateIds.includes(1) && garbled.question.candidateIds.includes(2));
}

const tamano = validateToolCall({
  call: {
    id: "q2",
    name: "ask_customer",
    arguments: { text: "¿De qué tamaño quieres?", candidate_ids: [1, 2] },
  },
  store: pekes,
  products: nescafe,
  cart: [],
  pending: null,
  nextLineId: "l1",
  searches: [{ query: "nescafe", products: nescafe }],
  customerMessage: "nescafe",
});
check("tamano-ok", tamano.ok === true);
if (tamano.ok && tamano.question) {
  check(
    "no-encontre-tamano",
    !/No encontré/i.test(tamano.question.question) && !/Tamano Quieres/i.test(tamano.question.question),
    tamano.question.question,
  );
  check("tamano-query", !questionShaped(String(tamano.question.query ?? "")));
}

check("canela-no-cancela", isCancelIntent("canela") === false && isCancelIntent("quiero canela en polvo") === false);
check("camselar-cancela", isCancelIntent("Camselar") && isCancelIntent("camselar por favor"));
check("cansela-sigue", isCancelIntent("cansela"));

async function main(): Promise<void> {
const silent: AgentModel = {
  name: "silent",
  async complete() {
    return { toolCalls: [], text: null };
  },
};
const quietStore: AgentStore = {
  id: 3,
  name: "Abarrotes Agua Santa",
  category: "abarrotes",
  catalogMode: "list",
  hasProductList: false,
};
const multiline = await runOrderAgentTurn({
  message: "Coca 600\nSabritas adobadas\nLeche Lala 1 litro\nPan Bimbo",
  cart: [],
  pending: null,
  history: [],
  store: quietStore,
  products: [],
  model: silent,
  escalationModel: null,
  logEvent: () => {},
});
check(
  "varias-lineas-no-invitan",
  !/Dime qué se te antoja/i.test(multiline.reply) && (multiline.cart.length > 0 || /coca|sabritas|leche|bimbo/i.test(multiline.reply)),
  multiline.reply,
);
const camselar = await runOrderAgentTurn({
  message: "Camselar",
  cart: [{ lineId: "l1", productId: null, freeText: "coca", name: "Coca", qty: 1, unit: "pz", variant: null, note: null, unitPrice: null, brand: null, presentation: null }],
  pending: null,
  history: [],
  store: quietStore,
  products: [],
  model: silent,
  escalationModel: null,
  logEvent: () => {},
});
check("camselar-pregunta", camselar.reply === "¿Quieres cancelar el pedido? Sí o No" && camselar.cart.length === 1, camselar.reply);

const afternoon = Date.parse("2026-11-28T21:00:00.000Z");
const early = Date.parse("2026-11-28T13:00:00.000Z");
delete process.env.BUILDING_NUDGE;
check("flag-apagado", buildingNudgeEnabled() === false);
process.env.BUILDING_NUDGE = "off";
check("flag-off", buildingNudgeEnabled() === false);
process.env.BUILDING_NUDGE = "on";
check("flag-prendido", buildingNudgeEnabled());
delete process.env.BUILDING_NUDGE;
check(
  "nudge-si",
  shouldSendBuildingNudge({
    enabled: true,
    estado: "seleccion_productos",
    idleMs: BUILDING_NUDGE_AFTER_MS + 1000,
    nudgedAt: null,
    withinMandaloHours: true,
    storeOpen: true,
    lastBotText: "¿Cuál de estos?",
    customerSaidStop: false,
  }),
);
check(
  "nudge-no-si-ya",
  !shouldSendBuildingNudge({
    enabled: true,
    estado: "seleccion_productos",
    idleMs: BUILDING_NUDGE_AFTER_MS + 1000,
    nudgedAt: new Date(afternoon).toISOString(),
    withinMandaloHours: true,
    storeOpen: true,
    lastBotText: "",
    customerSaidStop: false,
  }),
);
check(
  "nudge-no-ya-no",
  !shouldSendBuildingNudge({
    enabled: true,
    estado: "seleccion_productos",
    idleMs: BUILDING_NUDGE_AFTER_MS + 1000,
    nudgedAt: null,
    withinMandaloHours: true,
    storeOpen: null,
    lastBotText: "",
    customerSaidStop: true,
  }),
);
check(
  "nudge-no-tienda-cerrada",
  !shouldSendBuildingNudge({
    enabled: true,
    estado: "seleccion_productos",
    idleMs: BUILDING_NUDGE_AFTER_MS + 1000,
    nudgedAt: null,
    withinMandaloHours: true,
    storeOpen: false,
    lastBotText: "",
    customerSaidStop: false,
  }),
);
check(
  "nudge-no-cancelar",
  !shouldSendBuildingNudge({
    enabled: true,
    estado: "seleccion_productos",
    idleMs: BUILDING_NUDGE_AFTER_MS + 1000,
    nudgedAt: null,
    withinMandaloHours: true,
    storeOpen: true,
    lastBotText: "¿Quieres cancelar el pedido? Sí o No",
    customerSaidStop: false,
  }),
);
check(
  "nudge-no-a-las-3h",
  !shouldSendBuildingNudge({
    enabled: true,
    estado: "seleccion_productos",
    idleMs: INACTIVE_AFTER_MS + 1,
    nudgedAt: null,
    withinMandaloHours: true,
    storeOpen: true,
    lastBotText: "",
    customerSaidStop: false,
  }),
);
check("eco-del-recordatorio", isOwnOutboundCopy(BUILDING_NUDGE_TEXT));

const first = stampCaptureSnapshot({
  previous: {},
  next: { businessId: 7, items: [] },
  estado: "seleccion_productos",
  nowIso: "2026-11-28T20:00:00.000Z",
});
const again = stampCaptureSnapshot({
  previous: { ...first, nudgedAt: "2026-11-28T20:10:00.000Z" },
  next: { businessId: 7, items: [] },
  estado: "seleccion_productos",
  nowIso: "2026-11-28T20:12:00.000Z",
});
const moved = stampCaptureSnapshot({
  previous: again,
  next: { businessId: 7, items: [{ nombre_producto: "Coca" }], flags: { productosConfirmados: true } },
  estado: "seleccion_productos",
  nowIso: "2026-11-28T20:20:00.000Z",
});
check("paso-productos", first.step === "productos" && first.reprompts === 0 && first.stepAt === "2026-11-28T20:00:00.000Z");
check("reprompt", again.step === "productos" && again.reprompts === 1 && again.stepAt === first.stepAt && again.nudgedAt === "2026-11-28T20:10:00.000Z");
check("paso-nuevo", moved.step === "ubicacion" && moved.reprompts === 0 && moved.nudgedAt === "2026-11-28T20:10:00.000Z");
check("derivar-confirmacion", deriveCaptureStep("confirmacion_cliente", {}) === "confirmacion");

check("tabla-falta", historialRelationMissing({ code: "PGRST205", message: "Could not find the table public.pedidos_historial in the schema cache" }));
check("otro-error-no-falta", historialRelationMissing({ code: "23505", message: "duplicate key" }) === false);

const phone = "5213310000080";
const idleAt = new Date(afternoon - 11 * 60 * 1000).toISOString();
function seedOrder(id: number, patch: MemoryRow = {}): void {
  db.tables.get("pedidos")?.push({
    id,
    cliente_telefono: phone,
    estado: "seleccion_productos",
    metadata_json: { capture_snapshot: {} },
    updated_at: idleAt,
    created_at: idleAt,
    servicio_mandalo: 10,
    servicio_repartidor: 15,
    ...patch,
  });
}

delete process.env.BUILDING_NUDGE;
db.seed("clientes", [{ telefono: phone, metadata_json: { chat_history: [{ texto: "una coca", estado: "cliente", created_at: idleAt }] } }]);
seedOrder(80);
const worker = createOrderTimeoutWorker();
await worker.run({ nowMs: afternoon, limit: 10 });
check("apagado-no-sale", db.rows("admin_notificaciones").length === 0);

process.env.BUILDING_NUDGE = "on";
for (let tick = 0; tick < 5; tick += 1) {
  await worker.run({ nowMs: afternoon, limit: 10 });
}
const nudges = db.rows("admin_notificaciones").filter((row) => row.idempotency_key === "pedido:80:building_nudge:v1");
check("cinco-ticks-un-aviso", nudges.length === 1, String(nudges.length));
check("texto-del-aviso", nudges[0]?.contenido === BUILDING_NUDGE_TEXT, String(nudges[0]?.contenido ?? ""));
check("sigue-abierto", db.rows("pedidos").find((row) => row.id === 80)?.estado === "seleccion_productos");
const nudgedSnap = ((db.rows("pedidos").find((row) => row.id === 80)?.metadata_json as MemoryRow | undefined)?.capture_snapshot ?? {}) as MemoryRow;
check("nudged-at", typeof nudgedSnap.nudgedAt === "string" && nudgedSnap.nudgedAt.length > 0);

await worker.run({ nowMs: afternoon + INACTIVE_AFTER_MS + 60_000, limit: 10 });
check("cancela-a-las-3h", db.rows("pedidos").find((row) => row.id === 80)?.estado === "cancelado");
check(
  "no-repite-al-cancelar",
  db.rows("admin_notificaciones").filter((row) => row.idempotency_key === "pedido:80:building_nudge:v1").length === 1,
);

db.resetOperational();
db.seed("clientes", [{ telefono: phone, metadata_json: { chat_history: [{ texto: "ya no", estado: "cliente", created_at: idleAt }] } }]);
seedOrder(82);
await worker.run({ nowMs: afternoon, limit: 10 });
check("ya-no-no-avisa", db.rows("admin_notificaciones").length === 0);

db.resetOperational();
db.seed("clientes", [{
  telefono: phone,
  metadata_json: { chat_history: [{ texto: "¿Quieres cancelar el pedido? Sí o No", estado: "bot", created_at: idleAt }] },
}]);
seedOrder(83);
await worker.run({ nowMs: afternoon, limit: 10 });
check("pregunta-de-cancelar-no-avisa", db.rows("admin_notificaciones").length === 0);

db.resetOperational();
db.seed("tiendas", [{ id: 7, nombre: "Mini Super Peke's", telefono: "5213300000007", hora_apertura: "09:00", hora_cierre: "14:00", activa: true }]);
db.seed("pedido_tiendas", [{ id: 1, pedido_id: 81, tienda_id: 7, estado_tienda: "pendiente" }]);
db.seed("clientes", [{ telefono: phone, metadata_json: { chat_history: [] } }]);
seedOrder(81);
await worker.run({ nowMs: afternoon, limit: 10 });
check("tienda-cerrada-no-avisa", db.rows("admin_notificaciones").length === 0);

db.resetOperational();
db.seed("clientes", [{ telefono: phone, metadata_json: { chat_history: [] } }]);
seedOrder(86);
await worker.run({ nowMs: early, limit: 10 });
check("fuera-de-horario-no-avisa", db.rows("admin_notificaciones").length === 0);

db.resetOperational();
db.seed("clientes", [{ telefono: phone, metadata_json: { chat_history: [{ texto: "hola", estado: "cliente", created_at: idleAt }] } }]);
db.seed("pedidos", [{
  id: 50,
  cliente_telefono: phone,
  estado: "cancelado",
  metadata_json: { cancelled_reason: "cliente", capture_snapshot: { step: "productos" } },
  created_at: idleAt,
  updated_at: idleAt,
  servicio_mandalo: 10,
  servicio_repartidor: 15,
  total_cliente: 40,
}]);
db.seed("pedido_tiendas", [{ id: 9, pedido_id: 50, tienda_id: 7, estado_tienda: "cancelado", subtotal_tienda: 40 }]);
db.seed("pedido_items", [{ id: 3, pedido_tienda_id: 9, nombre_producto: "Coca 600", cantidad: 1, disponible: true }]);
await finalizePedidoRetention({ pedidoId: 50, customerPhone: phone });
const history = db.rows("pedidos_historial");
check("historial-uno", history.length === 1 && history[0]?.pedido_id === 50);
check("historial-motivo", history[0]?.motivo === "cliente" && history[0]?.estado_final === "cancelado");
const archivedStores = history[0]?.pedido_tiendas as MemoryRow[] | undefined;
const archivedItems = (archivedStores?.[0]?.pedido_items ?? []) as MemoryRow[];
check("historial-producto", archivedItems[0]?.nombre_producto === "Coca 600");
check("pedido-borrado", db.rows("pedidos").length === 0);
check("chat-archivado", db.rows("conversaciones_archivo").length === 1);

db.seed("pedidos", [{
  id: 70,
  cliente_telefono: phone,
  estado: "seleccion_productos",
  metadata_json: {},
  created_at: idleAt,
  updated_at: idleAt,
}]);
await updatePedidoSnapshot({ pedidoId: 70, estado: "seleccion_productos", snapshot: { businessId: 7 } });
const stamped = ((db.rows("pedidos").find((row) => row.id === 70)?.metadata_json as MemoryRow | undefined)?.capture_snapshot ?? {}) as MemoryRow;
check("snapshot-paso", stamped.step === "productos" && stamped.reprompts === 0 && typeof stamped.lastCustomerAt === "string");
await updatePedidoSnapshot({ pedidoId: 70, estado: "seleccion_productos", snapshot: { businessId: 7 } });
const restamped = ((db.rows("pedidos").find((row) => row.id === 70)?.metadata_json as MemoryRow | undefined)?.capture_snapshot ?? {}) as MemoryRow;
check("snapshot-reprompt", restamped.reprompts === 1 && restamped.stepAt === stamped.stepAt);

delete process.env.BUILDING_NUDGE;

if (failures.length) {
  console.error(`Embudo: ${failures.length} fallo(s)`);
  for (const failure of failures) console.error(`  - ${failure}`);
  process.exit(1);
}
console.log("Embudo: ok");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.stack ?? error.message : error);
  process.exit(1);
});
