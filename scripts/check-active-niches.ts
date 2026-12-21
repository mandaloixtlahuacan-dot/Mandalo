/**
 * Categorías con tienda activa. Sin OpenAI, sin WhatsApp y sin Supabase real.
 *
 *   npx tsx scripts/check-active-niches.ts
 */
import { readFileSync } from "node:fs";

import type { SupabaseClient } from "@supabase/supabase-js";

import { categoriesWithStores } from "../src/lib/app/categories";
import { listAppCategories } from "../src/lib/app/catalog";
import {
  buildGreeting,
  classifyCustomerTurn,
  formatComplaintFollowup,
  formatFiltrosNegocio,
  formatUnavailableNiche,
  lastBotAskedForNiche,
  matchNicheChoice,
  type UxStore,
} from "../src/lib/customerUx";
import { buildMandaloSystemPrompt } from "../src/lib/mandaloPrompt";
import { routeCustomerFlow, type FlowRouteInput } from "../src/lib/flowRouter";
import { MemoryDatabase } from "./sim/memory-db";

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function store(partial: Pick<UxStore, "id" | "nombre" | "categoria"> & Partial<UxStore>): UxStore {
  return {
    telefono: "5213300000000",
    abierta: true,
    abreTexto: "",
    usaCatalogoFijo: partial.categoria?.toLowerCase().includes("abarrotes") ? false : true,
    ...partial,
  };
}

const george = store({ id: 5, nombre: "Hamburguesas Hotdogs George", categoria: "Restaurantes" });
const central = store({ id: 6, nombre: "Carnicería La Central", categoria: "Carnicerías", abierta: false, abreTexto: "abre mañana a las 9am" });
const pekes = store({ id: 3, nombre: "Mini Super Peke's", categoria: "Abarrotes", usaCatalogoFijo: false });
const two = [george, central];
const all = [pekes, george, central];

function route(partial: Partial<FlowRouteInput> & Pick<FlowRouteInput, "message" | "phase" | "stores">): ReturnType<typeof routeCustomerFlow> {
  return routeCustomerFlow({
    nicheId: null,
    store: null,
    items: [],
    lastBotText: "",
    awaitingProductConfirm: false,
    media: "text",
    locationInsideCoverage: null,
    orderId: null,
    ...partial,
  });
}

function nicheOf(message: string, lastBotText: string, stores: UxStore[]): string {
  const turn = classifyCustomerTurn({
    message,
    lastBotText,
    hasBusiness: false,
    hasItems: false,
    businessId: null,
    stores,
  });
  return turn.type === "show_niche" ? turn.nicheId : turn.type;
}

const fullMenu = buildGreeting(new Date("2026-12-21T18:00:00Z"));
assert(fullMenu.includes("1. *Abarrotes*") && fullMenu.includes("2. *Restaurantes*") && fullMenu.includes("3. *Carnicerías*"), "sin tiendas cargadas el menú sigue completo");
assert(buildGreeting(new Date(), all) === fullMenu, "las tres activas arman el mismo saludo");
assert(lastBotAskedForNiche(fullMenu), "el saludo completo sigue siendo pregunta de categoría");
assert(nicheOf("1", fullMenu, all) === "abarrotes", "con las tres, 1 sigue siendo abarrotes");
assert(nicheOf("2", fullMenu, all) === "restaurantes", "con las tres, 2 es restaurantes");
assert(nicheOf("3", fullMenu, all) === "carnicerias", "con las tres, 3 es carnicerías");

const twoMenu = buildGreeting(new Date(), two);
assert(twoMenu.includes("1. *Restaurantes*") && twoMenu.includes("2. *Carnicerías*"), "sin abarrotes el menú se renumera");
assert(!twoMenu.includes("Abarrotes"), "abarrotes no sale si no hay tienda activa");
assert(lastBotAskedForNiche(twoMenu), "el menú corto también es pregunta de categoría");
assert(!twoMenu.startsWith("1. *Abarrotes*") && !twoMenu.includes("1. *Abarrotes*"), "el 1 ya no es abarrotes");
assert(nicheOf("1", twoMenu, two) === "restaurantes", "1 del menú corto es restaurantes");
assert(nicheOf("2", twoMenu, two) === "carnicerias", "2 del menú corto es carnicerías");
assert(matchNicheChoice("3", { stores: two, lastBotText: twoMenu }) == null, "el 3 ya no existe en el menú corto");

const picked = route({ message: "1", phase: "categoria", stores: two, lastBotText: twoMenu });
assert(picked.action === "show_niche" && picked.phase === "tienda" && picked.nicheId === "restaurantes", "el ruteo manda el 1 a restaurantes");
assert(picked.text.includes("Hamburguesas Hotdogs George") && !picked.text.includes("Peke"), "lista a George y no a Peke's");

const named = route({ message: "abarrotes", phase: "categoria", stores: two, lastBotText: twoMenu });
assert(named.phase === "categoria" && named.nicheId == null, "una categoría vacía no deja la fase en tienda");
assert(named.text.includes("no hay tiendas activas") && named.text.includes("*Abarrotes*"), "dice que abarrotes no tiene tienda activa");
assert(named.text.includes("1. *Restaurantes*") && named.text.includes("2. *Carnicerías*"), "ofrece las que sí están");
assert(lastBotAskedForNiche(named.text), "la respuesta de categoría vacía se puede contestar con número");
const afterEmpty = route({ message: "1", phase: named.phase, stores: two, lastBotText: named.text });
assert(afterEmpty.nicheId === "restaurantes" && afterEmpty.text.includes("George"), "después de abarrotes, el 1 es restaurantes");

const complaint = formatComplaintFollowup(two);
assert(complaint.includes("Si vas a pedir, elige: *Restaurantes* o *Carnicerías*."), "la queja ofrece solo las activas");
assert(!complaint.includes("Abarrotes"), "la queja no nombra abarrotes");
assert(
  formatComplaintFollowup(all).includes("Si vas a pedir, elige: *Abarrotes*, *Restaurantes* o *Carnicerías*."),
  "con las tres, la queja no cambia el texto",
);

const only = buildGreeting(new Date(), [central]);
assert(only.includes("1. *Carnicerías*") && !/\n2\. /.test(only), "una sola categoría no deja un 2");
assert(lastBotAskedForNiche(only), "una sola categoría sigue siendo el menú");
assert(nicheOf("1", only, [central]) === "carnicerias", "el 1 de una sola categoría es esa");
assert(matchNicheChoice("2", { stores: [central], lastBotText: only }) == null, "no hay segunda opción");
const missing = formatUnavailableNiche(
  { id: "abarrotes", label: "Tiendas de abarrotes", menuLabel: "Abarrotes", choicePhrases: [], categoriaAliases: [] },
  [central],
);
assert(missing.includes("*Abarrotes*") && missing.includes("1. *Carnicerías*"), "nombrar abarrotes con una sola activa ofrece esa");

const none = buildGreeting(new Date(), []);
assert(!none.includes("¿De dónde quieres?") && none.includes("no tengo tiendas activas"), "sin tiendas no hay menú numerado");
assert(!lastBotAskedForNiche(none), "sin categorías el saludo no espera un número");
const noneNumber = route({ message: "1", phase: "categoria", stores: [], lastBotText: none });
assert(noneNumber.action !== "show_niche" && noneNumber.nicheId == null, "el 1 no elige una categoría imaginaria");
const noneName = route({ message: "restaurantes", phase: "categoria", stores: [], lastBotText: none });
assert(noneName.text.includes("no hay tiendas activas") && noneName.text.includes("Tampoco tengo otra"), "nombrar una categoría sin ninguna activa lo dice claro");
assert(formatComplaintFollowup([]).includes("no tengo tiendas activas") && !formatComplaintFollowup([]).includes("Si vas a pedir"), "la queja sin tiendas no inventa filtros");

const georgeCerrado: UxStore = { ...george, abierta: false };
const closedStill = buildGreeting(new Date(), [georgeCerrado]);
assert(closedStill.includes("1. *Restaurantes*"), "una tienda activa pero cerrada mantiene su categoría");

const ordering = route({
  message: "1",
  phase: "pedido",
  stores: two,
  store: george,
  nicheId: "restaurantes",
  items: [{ nombre_producto: "Hamburguesa sencilla", cantidad: 1 }],
  lastBotText: "¿Cuántas?",
});
assert(ordering.effect === "fallthrough" && ordering.action === "agent", "un 1 con el pedido armado no cambia de categoría");
const summary = route({
  message: "sí",
  phase: "resumen",
  stores: two,
  store: george,
  nicheId: "restaurantes",
  items: [{ nombre_producto: "Hamburguesa sencilla", cantidad: 1 }],
  lastBotText: "¿Están bien estos productos?",
});
assert(summary.effect === "fallthrough" && summary.action === "summary", "el sí del resumen sigue siendo confirmación");
const pin = route({
  message: "",
  phase: "ubicacion",
  stores: two,
  store: george,
  nicheId: "restaurantes",
  items: [{ nombre_producto: "Hamburguesa sencilla", cantidad: 1 }],
  media: "location",
  locationInsideCoverage: true,
  lastBotText: "¿Me compartes tu ubicación?",
});
assert(pin.effect === "fallthrough" && pin.action === "summary", "el pin en ubicación no se va al menú de categorías");

const filtros = formatFiltrosNegocio(two);
assert(filtros === 'solo "Restaurantes" y "Carnicerías"', filtros);
const prompt = buildMandaloSystemPrompt({
  negociosDisponibles: "George",
  negociosCerrados: "La Central",
  repartidoresActivos: "(ninguno)",
  zonasCobertura: "Centro",
  historial: "",
  saludoInicial: twoMenu,
  horarioMandaloText: "de 8am a 11:30pm",
  filtrosNegocio: filtros,
});
assert(prompt.includes(filtros), "el prompt usa los filtros activos");
assert(prompt.includes("ahorita no hay tiendas activas ahí"), "el prompt no ofrece una categoría vacía");

const blocks = [
  { id: "abarrotes", tiendas: [] },
  { id: "restaurantes", tiendas: [{ id: 5 }] },
  { id: "carnicerias", tiendas: [{ id: 6 }] },
];
assert(
  categoriesWithStores(blocks).map((item) => item.id).join(",") === "restaurantes,carnicerias",
  "la app esconde la categoría sin tiendas",
);
assert(categoriesWithStores([]).length === 0, "sin bloques no hay tarjetas");

async function main(): Promise<void> {
const db = new MemoryDatabase();
db.insertRows("tiendas", [
  { id: 5, nombre: "Hamburguesas Hotdogs George", categoria: "Restaurantes", telefono: "5213311111111", activa: true, usa_catalogo_fijo: true, hora_apertura: "08:00", hora_cierre: "23:00" },
  { id: 6, nombre: "Carnicería La Central", categoria: "Carnicerías", telefono: "5213322222222", activa: true, usa_catalogo_fijo: true, hora_apertura: "08:00", hora_cierre: "21:00" },
  { id: 3, nombre: "Mini Super Peke's", categoria: "Abarrotes", telefono: "5213333333333", activa: false, usa_catalogo_fijo: false, hora_apertura: "08:00", hora_cierre: "22:00" },
  { id: 9, nombre: "Taquería El Grillo", categoria: "taqueria", telefono: "5213344444444", activa: true, hora_apertura: "18:00", hora_cierre: "23:00" },
]);
const listed = await listAppCategories(db.client() as unknown as SupabaseClient);
const visible = categoriesWithStores(listed);
assert(listed.some((item) => item.id === "abarrotes" && item.tiendas.length === 0), "la url directa sigue recibiendo abarrotes vacío");
assert(visible.map((item) => item.id).join(",") === "restaurantes,carnicerias", `visibles: ${visible.map((item) => item.id).join(",")}`);
assert(visible.every((item) => item.tiendas.length > 0), "cada tarjeta visible tiene tienda");
assert(!visible.some((item) => item.tiendas.some((tienda) => /peke|grillo/i.test(tienda.nombre))), "Peke's pausada y la taquería no salen");

const inicio = readFileSync("src/app/app/page.tsx", "utf8");
const categoria = readFileSync("src/app/app/categoria/[id]/page.tsx", "utf8");
const routeSrc = readFileSync("src/app/api/app/categorias/route.ts", "utf8");
assert(inicio.includes('cache: "no-store"') && inicio.includes("categoriesWithStores"), "el inicio no pinta el catálogo fijo");
assert(categoria.includes('cache: "no-store"') && categoria.includes("Todavía no hay una tienda activa aquí."), "la categoría directa avisa si no hay tienda");
assert(routeSrc.includes("no-store") && routeSrc.includes('dynamic = "force-dynamic"'), "la API de categorías no se cachea");
assert(readFileSync("public/sw.js", "utf8").includes("mandalo-app-v2"), "el service worker suelta el cascarón viejo de /app");

console.log("categorías activas ok");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
