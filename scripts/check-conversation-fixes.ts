/**
 * Regresiones de las conversaciones #249 (15 dic 2026) y #248 (10 dic 2026).
 * No llama a OpenAI, no manda WhatsApp y no escribe en Supabase.
 */
import { formatNicheStoreList, nicheById, type UxStore } from "../src/lib/customerUx";
import { liveOrderText, routeCustomerFlow, type FlowRouteInput } from "../src/lib/flowRouter";
import { canonicalCustomerPhone, parseAppPhone } from "../src/lib/app/phone";
import { planCustomerNoteRelays } from "../src/lib/customerNote";
import { customerRecordKeys, mergeChatHistories } from "../src/lib/messages";
import { composeMessage, lineFromDecision } from "../src/lib/orderAgent/compose";
import { parseGroceryFreeText } from "../src/lib/orderAgent/grocery";
import { looksLikeProductAsk, orderClauses } from "../src/lib/orderAgent/match";
import { formatMissingProduct, itemsFromAgentLines } from "../src/lib/orderAgent/reply";
import { runOrderAgentTurn, type AgentLine, type AgentProduct, type AgentStore } from "../src/lib/orderAgent";
import { buildCustomerCourierCoordinatingMessage } from "../src/lib/services/courierAvailability";
import { formatMexicoClock, formatMexicoDateTime } from "../src/lib/services/businessHours";
import { serializeUnknownError } from "../src/lib/serializeError";
import { createWeeklyReportWorker } from "../src/lib/services/weeklyReportWorker";
import { customerMergeAllowed } from "./merge-customer-phones";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const pekes: UxStore = {
  id: 7,
  nombre: "Mini Super Peke's",
  categoria: "abarrotes",
  telefono: "5213300000007",
  abierta: true,
  abreTexto: "",
  usaCatalogoFijo: false,
};
const stores = [pekes];
const abarrotes = nicheById("abarrotes");
if (!abarrotes) throw new Error("falta el nicho de abarrotes");
const abarrotesList = formatNicheStoreList(abarrotes, stores);

function route(partial: Partial<FlowRouteInput> & Pick<FlowRouteInput, "message" | "phase">) {
  const input: FlowRouteInput = {
    message: partial.message,
    phase: partial.phase,
    nicheId: partial.nicheId ?? null,
    store: partial.store ?? null,
    stores: partial.stores ?? stores,
    items: partial.items ?? [],
    lastBotText: partial.lastBotText ?? "",
    awaitingProductConfirm: false,
    media: "text",
    locationInsideCoverage: null,
    orderId: partial.orderId ?? null,
    orderEstado: partial.orderEstado ?? null,
  };
  return routeCustomerFlow(input);
}

const store: AgentStore = {
  id: 7,
  name: "Mini Super Peke's",
  category: "abarrotes",
  catalogMode: "list",
  hasProductList: true,
};

function product(over: Partial<AgentProduct> & Pick<AgentProduct, "id" | "name">): AgentProduct {
  return {
    price: 10,
    available: true,
    unit: "pz",
    variants: [],
    brand: null,
    presentation: null,
    alias: [],
    category: "abarrotes",
    ...over,
  };
}

function line(over: Partial<AgentLine> & Pick<AgentLine, "lineId" | "name">): AgentLine {
  return {
    productId: null,
    freeText: null,
    qty: 1,
    unit: "pz",
    variant: null,
    note: null,
    unitPrice: null,
    brand: null,
    presentation: null,
    ...over,
  };
}

const greetingOnList = route({
  message: "Hola puedo hacer un pedido",
  phase: "tienda",
  nicheId: "abarrotes",
  lastBotText: abarrotesList,
  orderId: null,
});
assert(greetingOnList.action === "greeting", "un saludo con pedido en la lista de tiendas se guía");
assert(!greetingOnList.text.includes("No entendí"), `no debe repetir el texto del cliente:\n${greetingOnList.text}`);
assert(/claro/i.test(greetingOnList.text), `falta la guía:\n${greetingOnList.text}`);
assert(greetingOnList.text.includes("Peke"), `no volvió a mostrar la tienda:\n${greetingOnList.text}`);

const bareOrder = route({
  message: "puedo hacer un pedido",
  phase: "categoria",
  lastBotText: "¿De dónde quieres?\n\n1. Abarrotes",
});
assert(!bareOrder.text.includes("No entendí"), `«puedo hacer un pedido» no se entiende:\n${bareOrder.text}`);
assert(bareOrder.text.includes("¿De dónde quieres?"), "la guía vuelve a las categorías");

const wantOrder = route({ message: "quiero pedir", phase: "categoria", lastBotText: "¿De dónde quieres?" });
assert(!wantOrder.text.includes("No entendí"), `«quiero pedir» no se entiende:\n${wantOrder.text}`);

const onTheWay = route({
  message: "Hola se hizo un pedido a cerrada de la mora 10",
  phase: "esperando_repartidor",
  orderId: 249,
  orderEstado: "en_camino_cliente",
  store: pekes,
  items: [{ nombre_producto: "Huevo", cantidad: 1 }],
});
assert(onTheWay.relayNote === true, "la nota del cliente se marca para el equipo");
assert(/ya va en camino/i.test(onTheWay.text), `falta el estado:\n${onTheWay.text}`);
assert(!/no lo puedo cambiar/i.test(onTheWay.text), `sigue la respuesta cortante:\n${onTheWay.text}`);
assert(!onTheWay.text.includes("No entendí"), "no repite el mensaje del cliente");
assert(liveOrderText({ phase: "esperando_repartidor", orderId: 249, orderEstado: "recogiendo" }).includes("recogiendo"), "recogiendo se dice en claro");

const relays = planCustomerNoteRelays({
  pedidoId: 249,
  message: "Hola se hizo un pedido a cerrada de la mora 10",
  estado: "en_camino_cliente",
  adminPhone: "5213399990000",
  courier: { id: 4, telefono: "5213314705434", nombre: "Moy" },
});
assert(relays.length === 2, "la nota va al admin y al repartidor");
assert(relays.some((row) => row.destinatarioTipo === "admin" && row.contenido.includes("cerrada de la mora 10")), "el admin ve la nota");
assert(relays.some((row) => row.destinatarioTipo === "repartidor" && row.telefono === "5213314705434"), "el repartidor asignado la recibe");
assert(new Set(relays.map((row) => row.idempotencyKey)).size === 2, "cada destino tiene su llave");
const again = planCustomerNoteRelays({
  pedidoId: 249,
  message: "Hola se hizo un pedido a cerrada de la mora 10",
  estado: "en_camino_cliente",
  adminPhone: "5213399990000",
  courier: { id: 4, telefono: "5213314705434", nombre: "Moy" },
});
assert(again[0].idempotencyKey === relays[0].idempotencyKey, "la misma nota no se encola dos veces");
assert(
  planCustomerNoteRelays({
    pedidoId: 249,
    message: "Hola se hizo un pedido a cerrada de la mora 10",
    estado: "en_camino_cliente",
    adminPhone: "5213399990000",
    courier: null,
  }).every((row) => row.destinatarioTipo === "admin"),
  "sin repartidor solo se avisa al admin",
);

const groceryMessage = "Me agregas dos kilos de tortillas de harina, Tia roja";
const clauses = orderClauses(groceryMessage);
assert(clauses.length === 1, `la marca se separó: ${JSON.stringify(clauses)}`);
assert(/tortilla/i.test(clauses[0]) && /tia/i.test(clauses[0]), `se perdió la tortilla o la marca: ${clauses[0]}`);
const parsedTortilla = parseGroceryFreeText(clauses[0]);
assert(parsedTortilla.qty === 2 && parsedTortilla.unit === "kg", `se perdieron los dos kilos: ${JSON.stringify(parsedTortilla)}`);
assert(parsedTortilla.brand === "Tía Rosa", `la marca no se quedó: ${parsedTortilla.brand}`);
assert(formatMissingProduct("agregas", true) === "", "no se dice que no hay «agregas»");
assert(formatMissingProduct("kilos", true) === "", "no se dice que no hay «kilos»");
assert(!looksLikeProductAsk("agregas") && !looksLikeProductAsk("me agregas"), "un verbo no es un producto");

const huevo = parseGroceryFreeText("Una cartera de huevos");
assert(huevo.name === "Huevo" && huevo.qty === 1 && huevo.pack === "cartera", `la cartera se perdió: ${JSON.stringify(huevo)}`);
const paquetes = parseGroceryFreeText("dos paquetes de tortillas de harina");
assert(paquetes.qty === 2 && paquetes.pack === "paquete", `los paquetes se perdieron: ${JSON.stringify(paquetes)}`);

const pool = [
  product({ id: 1, name: "Tortillas de harina", unit: "kg", alias: ["tortillas de harina"] }),
  product({ id: 2, name: "Huevo", alias: ["huevo", "huevos"] }),
];
async function main(): Promise<void> {
const composed = await composeMessage({ message: groceryMessage, store, pool });
assert(
  !composed.some((row) => row.kind === "missing" && /agregas|kilos de tortillas/i.test(row.label)),
  `el faltante sigue mal: ${JSON.stringify(composed)}`,
);
const tortillaAdd = composed.find((row) => row.kind === "add" && /tortilla/i.test(row.kind === "add" ? row.product.name : ""));
assert(tortillaAdd && tortillaAdd.kind === "add" && tortillaAdd.qty === 2 && tortillaAdd.unit === "kg", `no anotó 2 kg: ${JSON.stringify(composed)}`);
const shownTortilla = itemsFromAgentLines([lineFromDecision("l1", tortillaAdd)])[0];
assert(shownTortilla.cantidad === 2 && shownTortilla.unidad === "kilo", `la línea de tortillas no trae los kilos: ${shownTortilla.cantidad} ${shownTortilla.unidad}`);

const eggDecisions = await composeMessage({ message: "Una cartera de huevos", store, pool });
const eggAdd = eggDecisions.find((row) => row.kind === "add");
assert(eggAdd && eggAdd.kind === "add" && eggAdd.qty === 1, `el huevo no se anotó: ${JSON.stringify(eggDecisions)}`);
const eggLine = itemsFromAgentLines([lineFromDecision("l2", eggAdd)])[0];
assert(eggLine.unidad === "cartera" && eggLine.cantidad === 1, `salió pieza en vez de cartera: ${eggLine.unidad} ${eggLine.cantidad}`);

const packDecisions = await composeMessage({ message: "dos paquetes de tortillas de harina", store, pool });
const packAdd = packDecisions.find((row) => row.kind === "add");
assert(packAdd && packAdd.kind === "add" && packAdd.qty === 2, `el paquete quedó en 1: ${JSON.stringify(packDecisions)}`);
const packLine = itemsFromAgentLines([lineFromDecision("l3", packAdd)])[0];
assert(packLine.unidad === "paquete" && packLine.cantidad === 2, `salió ${packLine.cantidad} ${packLine.unidad}`);

const cart = [
  line({ lineId: "l1", productId: 10, name: "Coca-Cola 600 ml" }),
  line({ lineId: "l2", productId: 11, name: "Leche Lala 1 L" }),
  line({ lineId: "l3", productId: 12, name: "Huevo" }),
];

async function removed(message: string) {
  return runOrderAgentTurn({
    message,
    cart: cart.map((item) => ({ ...item })),
    pending: null,
    history: [],
    store,
    products: pool,
    model: null,
    logEvent: () => {},
  });
}

const quita = await removed("Quita la coca");
assert(!quita.cart.some((item) => /coca/i.test(item.name)), "Quita la coca no quitó la coca");
assert(quita.cart.some((item) => /leche/i.test(item.name)) && quita.cart.some((item) => /huevo/i.test(item.name)), "Quita la coca se llevó otra cosa");

const quitale = await removed("Quítale el huevo");
assert(!quitale.cart.some((item) => /huevo/i.test(item.name)), "Quítale el huevo no hizo nada");
assert(quitale.cart.some((item) => /coca/i.test(item.name)), "Quítale el huevo borró la coca");

const yaNo = await removed("ya no quiero la leche");
assert(!yaNo.cart.some((item) => /leche/i.test(item.name)), "ya no quiero la leche no quitó la leche");

const sinCoca = await removed("sin la coca");
assert(!sinCoca.cart.some((item) => /coca/i.test(item.name)), "sin la coca no quitó la coca");

const lactosa = await runOrderAgentTurn({
  message: "leche sin lactosa",
  cart: [line({ lineId: "l2", productId: 11, name: "Leche Lala 1 L" })],
  pending: null,
  history: [],
  store,
  products: pool,
  model: null,
  logEvent: () => {},
});
assert(lactosa.cart.some((item) => /leche/i.test(item.name)), "«sin lactosa» borró la leche");

const quitar = await runOrderAgentTurn({
  message: "QUITAR",
  cart: [line({ lineId: "l9", productId: 2, name: "Huevo" })],
  pending: {
    question: "😔 *Perdón, no contamos con kombucha.*\n\n*¿Deseas quitarlo de la lista?*",
    candidateIds: [],
    qty: null,
    unit: null,
    axis: null,
    query: "kombucha",
  },
  history: [],
  store,
  products: pool,
  model: null,
  logEvent: () => {},
});
assert(quitar.pending == null, "QUITAR no soltó la pregunta");
assert(quitar.cart.some((item) => /huevo/i.test(item.name)), "QUITAR borró el huevo que sí estaba");

assert(parseAppPhone("3310184790") === "5213310184790", "la app sigue guardando 52");
assert(parseAppPhone("523310184790") === "5213310184790", "el 52 viejo no se reconoce");
assert(canonicalCustomerPhone("5213310184790") === "5213310184790", "WhatsApp ya estaba en 521");
const keys = customerRecordKeys("5213310184790");
assert(keys.includes("523310184790") && keys.includes("5213310184790"), "el cierre no ve las dos filas del mismo cliente");
const merged = mergeChatHistories([
  [{ texto: "pedido de la app", estado: "cliente", created_at: "2026-12-10T18:00:00.000Z" }],
  [
    { texto: "pedido de la app", estado: "cliente", created_at: "2026-12-10T18:00:00.000Z" },
    { texto: "hola por whatsapp", estado: "cliente", created_at: "2026-12-15T19:34:00.000Z" },
  ],
]);
assert(merged.length === 2, "se perdió una de las dos conversaciones o se duplicó");
assert(!customerMergeAllowed(["node", "merge-customer-phones.ts"]), "el script de fusión no debe correr solo");
assert(customerMergeAllowed(["node", "merge-customer-phones.ts", "--apply"], "yes"), "con las dos señales sí se permite");

let consumed: unknown = null;
const failedRead = createWeeklyReportWorker({
  readMetrics: async () => {
    throw { message: 'column reference "valor" is ambiguous', code: "42702" };
  },
  enqueueReport: async () => true,
  consumeMetrics: async (snapshot) => {
    consumed = snapshot;
  },
});
let readError = "";
try {
  await failedRead.run();
} catch (error) {
  readError = serializeUnknownError(error);
}
assert(readError.includes("ambiguous") && readError.includes("42702"), `el log sigue opaco: ${readError}`);
assert(!readError.includes("[object Object]"), "el error de Supabase se serializó mal");
assert(consumed == null, "un fallo de lectura no debe resetear las métricas");

let consumedAfterEnqueue: unknown = "pending";
const failedEnqueue = createWeeklyReportWorker({
  readMetrics: async () => ({ pedidos_entregados: 4, pedidos_cancelados: 1, ingresos_entregados: 80 }),
  enqueueReport: async () => false,
  consumeMetrics: async () => {
    consumedAfterEnqueue = "reset";
  },
});
let enqueueError = "";
try {
  await failedEnqueue.run();
} catch (error) {
  enqueueError = serializeUnknownError(error);
}
assert(/no se encoló/i.test(enqueueError), "si no se encola, el error lo dice");
assert(consumedAfterEnqueue === "pending", "sin reporte encolado no se reinician las métricas");

let sentBody = "";
let resetSnapshot: unknown = null;
const monday = new Date("2026-12-14T15:00:00.000Z");
const okReport = createWeeklyReportWorker({
  readMetrics: async () => ({ pedidos_entregados: 4, pedidos_cancelados: 1, ingresos_entregados: 80 }),
  enqueueReport: async (body) => {
    sentBody = body;
    return true;
  },
  consumeMetrics: async (snapshot) => {
    resetSnapshot = snapshot;
  },
  now: () => monday,
});
const ok = await okReport.run();
assert(ok.sent === true && sentBody.includes("Pedidos entregados: 4"), "el reporte no se armó");
assert(JSON.stringify(resetSnapshot) === JSON.stringify(ok.snapshot), "el reset tiene que ir después de encolar");

const eta = buildCustomerCourierCoordinatingMessage({
  pedidoId: 249,
  etaText: "7:35 p.m.",
  courierNames: ["Moy"],
});
assert(eta.includes("7:35 p.m.") && !eta.includes("p.m.."), `el ETA trae doble punto:\n${eta}`);
const clock = formatMexicoClock(new Date("2026-12-16T01:35:00.000Z"));
assert(clock === "7:35 p.m", `la hora de México salió mal: ${clock}`);
const delivered = formatMexicoDateTime("2026-12-16T01:42:11.959Z");
assert(delivered.includes("15 de diciembre") && delivered.includes("7:42") && delivered.includes("p.m."), `la hora del admin sigue en ISO: ${delivered}`);
assert(!delivered.includes("T01:42"), "el admin sigue viendo UTC");

console.log("check-conversation-fixes ok");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
