/**
 * Copy y decisiones deterministas del cliente (filtros, listas, menú, envío y servicio).
 *
 * WhatsApp se lleva mal con listas armadas por la IA: el modelo aplana saltos
 * de línea y, un turno después de elegir tienda, el catálogo a veces todavía
 * no está inyectado en el prompt. Estas plantillas salen del backend con
 * newlines reales y con datos de `tiendas` / `productos_tienda`.
 *
 * Nichos nuevos (farmacia, ferretería, taquería): agrega un objeto a
 * CUSTOMER_STORE_NICHES y etiqueta la tienda en `tiendas.categoria` con un
 * alias de ese nicho, o con el valor exacto `nicho:<id>`. No hace falta
 * hardcodear el nombre del negocio. Carnicerías ya está: la tienda entra
 * con `categoria` Carnicerías (o `nicho:carnicerias`).
 */

import { formatLongEditHelp, formatShortEditHelp, type StoreKind } from "@/lib/categoryCopy";
import { formatCheckedLine, formatCheckedLines, joinBlocks } from "@/lib/messageStyle";
import { formatMoney, MANDALO_DELIVERY_FEE, MANDALO_SERVICE_FEE } from "@/lib/ordenes";

export type { StoreKind };

export const CUSTOMER_FACING_FEE = MANDALO_SERVICE_FEE + MANDALO_DELIVERY_FEE;

export type StoreNicheId = string;

export type StoreNiche = {
  id: StoreNicheId;
  /** Texto que ve el cliente en el filtro. */
  label: string;
  /** Nombre corto del menú numerado (1. Abarrotes). */
  menuLabel: string;
  /**
   * Frases cortas con las que elige este nicho. No incluyas palabras sueltas
   * que también sean productos ("papas", "agua").
   */
  choicePhrases: string[];
  /**
   * Valores normalizados de `tiendas.categoria` que caen aquí. Se comparan
   * por texto completo o por palabra, de la frase más larga a la más corta.
   */
  categoriaAliases: string[];
};

export const CUSTOMER_STORE_NICHES: StoreNiche[] = [
  {
    id: "abarrotes",
    label: "Tiendas de abarrotes",
    menuLabel: "Abarrotes",
    choicePhrases: [
      "tiendas de abarrotes",
      "tienda de abarrotes",
      "abarrotes",
      "abarrote",
      "de la tienda",
      "algo de la tienda",
    ],
    categoriaAliases: [
      "tiendas de abarrotes",
      "tienda de abarrotes",
      "abarrotes",
      "abarrote",
      "minisuper",
      "mini super",
    ],
  },
  {
    id: "restaurantes",
    label: "Restaurantes",
    menuLabel: "Restaurantes",
    choicePhrases: ["restaurantes", "restaurante", "comida preparada", "antojo de comida", "para comer"],
    categoriaAliases: [
      "comida preparada",
      "restaurantes",
      "restaurante",
      "hamburguesas",
      "hamburguesa",
      "hot dogs",
      "hotdogs",
      "hotdog",
    ],
  },
  {
    id: "carnicerias",
    label: "Carnicerías",
    menuLabel: "Carnicerías",
    choicePhrases: ["carnicerias", "carniceria", "de la carniceria", "la carniceria"],
    categoriaAliases: ["carnicerias", "carniceria", "carnes"],
  },
];

export const UX_STORE_LIST_MARKER = "¿De cuál te hago el mandado?";
export const UX_CATEGORY_MARKER = "¿Cuál categoría te late?";
export const UX_MENU_MARKER = "¿Cuál te encargo?";
/** Pie de la foto del menú. El siguiente turno lo usa para no volver a filtrar categorías. */
export const UX_MENU_IMAGE_MARKER = "Te paso el menú de";
/** Pies de foto ya mandados. El viejo sigue anclando la tienda en chats a medias. */
const MENU_IMAGE_MARKERS = [UX_MENU_IMAGE_MARKER, "Te dejo el menú de"];

export type UxStore = {
  id: number;
  nombre: string;
  categoria: string | null;
  telefono: string;
  abierta: boolean;
  /** "abre mañana a las 8am" cuando está cerrada; vacío si está abierta. */
  abreTexto: string;
  /** "8am a 9pm" con el horario de la tienda, si está cargado. */
  horarioTexto?: string;
  usaCatalogoFijo: boolean;
};

export type CustomerTurn =
  | { type: "greeting" }
  | { type: "show_niche"; nicheId: StoreNicheId; releaseHeldStore?: boolean }
  | { type: "switch_niche"; nicheId: StoreNicheId }
  | { type: "pick_store"; store: UxStore }
  | { type: "ask_menu"; store: UxStore | null }
  | { type: "ask_category"; store: UxStore | null; hint: string }
  | { type: "running_total"; store: UxStore | null }
  | { type: "continue" };

export function normalizeUxText(text: string): string {
  return String(text ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[¿?¡!.,]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Las dos líneas del cargo. Solo van en el resumen y en el ticket, no antes. */
export function formatCustomerFeeLine(): string {
  return `🛵 *Envío: ${formatMoney(MANDALO_DELIVERY_FEE)}*\nservicio ${formatMoney(MANDALO_SERVICE_FEE)}`;
}

/** Si preguntan el envío antes del resumen. */
export function formatFeeAnswer(): string {
  return `${formatMoney(MANDALO_DELIVERY_FEE)} de envío + ${formatMoney(MANDALO_SERVICE_FEE)} de servicio, te lo sumo al final`;
}

export function formatPreConfirmFeeNote(mode: "catalogo" | "cotiza_tienda"): string {
  if (mode === "catalogo") return "";
  return "*La tienda cotiza tus productos.*";
}

export function formatCatalogOrderRegistered(pedidoId: number, tiendaNombre: string): string {
  const tienda = tiendaNombre.trim() || "la tienda";
  return `🧾 *Pedido #${pedidoId}*\n\nYa quedó con *${tienda}*.\n\nTe aviso en cuanto vaya en camino.`;
}

/** Aviso de pedido programado. En menú fijo va solo: el total sale en el mensaje siguiente. */
/** Lo que ve el cliente cuando el pedido ya va a la tienda. Las tres tardan lo mismo. */
export const STORE_CONFIRM_WAIT_NOTE = "La tienda tarda unos *20 minutos* o menos en confirmar. Espérame con paciencia.";

export function formatScheduledSentNotice(pedidoId: number, tiendaNombre: string, catalog: boolean): string {
  const tienda = tiendaNombre.trim() || "la tienda";
  if (catalog) return `🧾 *Pedido #${pedidoId}*\n\nYa se envió a *${tienda}*.\n\n${STORE_CONFIRM_WAIT_NOTE}`;
  return `🧾 *Pedido #${pedidoId}*\n\nYa se envió a *${tienda}*.\n\n${STORE_CONFIRM_WAIT_NOTE} Te aviso en cuanto confirme el precio.`;
}

/**
 * Ticket del menú fijo ANTES del único SÍ: productos con precio, envío y servicio, y total.
 * Ese SÍ ya es la confirmación final. No se vuelve a pedir otro.
 */
export function formatCatalogFinalTicket(params: {
  itemLines: string[];
  subtotal: number | null;
  kind?: StoreKind;
}): string {
  const kind = params.kind ?? "restaurante";
  const productos = formatCheckedLines(params.itemLines);
  return (
    `OK, pediste:\n\n` +
    `🛒 *Tu pedido*\n\n` +
    `${productos}\n\n` +
    `${formatCatalogReceiptFee(params.subtotal)}\n\n` +
    `*¿Están bien estos productos?*\n\n` +
    `*Si tu pedido está bien, responde sí.*\n\n` +
    `${formatHowToEditList(kind)}`
  );
}

/** Recibo después de que el cliente ya confirmó. No pide otro SÍ. */
export function formatCatalogReceiptNotice(params: {
  tiendaNombre: string;
  pedidoId: number;
  subtotal: number;
  total: number;
  itemLines?: string[] | null;
}): string {
  const tienda = params.tiendaNombre.trim() || "la tienda";
  const productos = formatCheckedLines(params.itemLines ?? []);
  return (
    `🧾 *Pedido #${params.pedidoId}*\n\n` +
    `*${tienda}*\n\n` +
    (productos ? `🛒 *Tu pedido*\n\n${productos}\n\n` : "") +
    `*Subtotal: ${formatMoney(params.subtotal)}*\n\n` +
    `${formatCustomerFeeLine()}\n\n` +
    `💵 *Total a pagar: ${formatMoney(params.total)}*`
  );
}

export function formatNoCourierCustomer(pedidoId: number): string {
  return (
    `🛵 *Pedido #${pedidoId}*\n\n` +
    `Por ahora no hay repartidor disponible, así que lo cancelamos.\n\n` +
    `Cuando quieras, puedes volver a pedir.`
  );
}

export function formatNoCourierStore(pedidoId: number): string {
  return `🏪 *Pedido #${pedidoId}*\n\nSe canceló: no hay repartidor disponible. Ya no es necesario prepararlo.`;
}

export function formatNoCourierAdmin(pedidoId: number): string {
  return `Sin repartidor.\n\nPedido: ${pedidoId}\nEnvío ${formatMoney(MANDALO_DELIVERY_FEE)} y servicio ${formatMoney(MANDALO_SERVICE_FEE)}.\nYa estaba confirmado y no hay repartidor activo. Pedido cancelado.`;
}

export function formatStoreCommandHelp(orderIds: number[]): string {
  const ids = orderIds.filter((id) => Number.isInteger(id) && id > 0);
  if (!ids.length) {
    return (
      `🏪 *Así me contestas un pedido*\n\n` +
      `Ahorita no tengo uno abierto esperando tu precio.\n\n` +
      `*Cuando llegue, responde así:*\nORDEN #123 PRECIO 150\n\n` +
      `*Si te falta algo:*\nORDEN #123 NO HAY nombre del producto`
    );
  }
  const sample = ids[0];
  const listed = ids.map((id) => `*#${id}*`).join(", ");
  return (
    `🏪 *Así me contestas el pedido*\n\n` +
    `Pedidos abiertos: ${listed}\n\n` +
    `*Precio:*\nORDEN #${sample} PRECIO 150\n\n` +
    `*Si te falta algo:*\nORDEN #${sample} NO HAY nombre del producto`
  );
}

export function formatStoreOkAck(pedidoId: number): string {
  return `✅ *Recibido.*\n\nAnoté el OK del pedido *#${pedidoId}*.`;
}

/** Menú fijo: el cliente ya confirmó. Falta que la tienda mande CONFIRMO. */
export function formatCatalogAwaitingStore(pedidoId: number, tiendaNombre: string): string {
  const tienda = tiendaNombre.trim() || "la tienda";
  return `🧾 *Pedido #${pedidoId}*\n\nYa va para *${tienda}*.\n\n${STORE_CONFIRM_WAIT_NOTE} En cuanto confirmen el pedido, lo mando al repartidor.`;
}

export function formatQuoteOrderRegistered(pedidoId: number, tiendaNombre: string): string {
  const tienda = tiendaNombre.trim() || "la tienda";
  return `🧾 *Pedido #${pedidoId}*\n\nYa va para *${tienda}*.\n\n${STORE_CONFIRM_WAIT_NOTE} Te aviso en cuanto la tienda confirme el precio.`;
}

export function formatCourierCancelNotice(pedidoId: number): string {
  return `🛵 *Pedido #${pedidoId}*\n\nSe canceló. Ya no hace falta que lo recojas.`;
}

export function formatCustomerQuoteMessage(params: {
  tiendaNombre: string;
  pedidoId: number;
  subtotal: number;
  total: number;
  itemLines?: string[] | null;
}): string {
  const tienda = params.tiendaNombre.trim() || "la tienda";
  const productos = formatCheckedLines(params.itemLines ?? []);
  return (
    `🧾 *Este es el total de tu pedido en ${tienda}*\n\n` +
    `*Pedido #${params.pedidoId}*\n\n` +
    (productos ? `🛒 *Tu pedido*\n\n${productos}\n\n` : "") +
    `*Subtotal: ${formatMoney(params.subtotal)}*\n\n` +
    `${formatCustomerFeeLine()}\n\n` +
    `💵 *Total a pagar: ${formatMoney(params.total)}*\n\n` +
    `¿Confirmas tu pedido? Responde *SÍ*`
  );
}

/** El desglose viejo era $10 de Mándalo y $25 de envío, sin el envío de $15. */
export function customerCopySplitsFee(text: string): boolean {
  const t = normalizeUxText(text);
  if (/\$\s*15\b/.test(text)) return false;
  const oldService = t.includes("servicio mandalo") || /\$\s*10\b/.test(text);
  const oldDelivery = /\benvio\b/.test(t) && /\$\s*25\b/.test(text);
  return oldService && oldDelivery;
}

const GREETING_INTRO = `👋 *¡Hola! Soy Mándalo, tu mandadero en Ixtlahuacán del Río.*

Con gusto pido en la tienda, el restaurante o la carnicería que me digas y te lo llevo a la puerta.`;

/** Tienda ya filtrada por `activa`. Solo hace falta la categoría para el menú. */
export type NicheSource = { categoria?: string | null };

/**
 * Nichos con al menos una tienda en la lista.
 * Sin lista (undefined o null) se ofrecen todos: así siguen las pruebas y
 * cualquier aviso que todavía no pudo leer `tiendas`.
 */
export function nichesOffered(stores?: readonly NicheSource[] | null): StoreNiche[] {
  if (stores == null) return CUSTOMER_STORE_NICHES.slice();
  const ids = new Set<string>();
  for (const store of stores) {
    const id = nicheIdForCategoria(store.categoria);
    if (id) ids.add(id);
  }
  return CUSTOMER_STORE_NICHES.filter((niche) => ids.has(niche.id));
}

function numberedNicheLines(niches: readonly StoreNiche[]): string {
  return niches.map((niche, index) => `${index + 1}. *${niche.menuLabel}*`).join("\n\n");
}

export function buildGreeting(now = new Date(), stores?: readonly NicheSource[] | null): string {
  void now;
  const niches = nichesOffered(stores);
  if (!niches.length) {
    return `👋 *¡Hola! Soy Mándalo, tu mandadero en Ixtlahuacán del Río.*\n\nAhorita no tengo tiendas activas. En cuanto se prenda alguna, escríbeme y te la ofrezco.`;
  }
  return `${GREETING_INTRO}\n\n*¿De dónde quieres?*\n\n${numberedNicheLines(niches)}`;
}

/** El cliente nombró una categoría que hoy no tiene tienda activa. */
export function formatUnavailableNiche(niche: StoreNiche, stores?: readonly NicheSource[] | null): string {
  const head = `Ahorita no hay tiendas activas en *${niche.menuLabel}*.`;
  const offered = nichesOffered(stores);
  if (!offered.length) {
    return `${head}\n\nTampoco tengo otra categoría activa por ahora. En cuanto se prenda alguna, escríbeme.`;
  }
  return `${head}\n\nEstas sí están:\n\n${numberedNicheLines(offered)}\n\n*¿De dónde quieres?*`;
}

/** Cierre de una queja: las categorías que sí se pueden pedir ahora. */
export function formatComplaintFollowup(stores?: readonly NicheSource[] | null): string {
  const lead = "Cuéntame qué pasó y lo vemos.\n\nPuedo corregir el pedido, cancelarlo o armar uno nuevo. Dime cuál.";
  const offered = nichesOffered(stores);
  if (!offered.length) {
    return `${lead}\n\nAhorita no tengo tiendas activas. En cuanto se prenda alguna, aquí estoy.`;
  }
  const names = offered.map((niche) => `*${niche.menuLabel}*`);
  const list =
    names.length === 1 ? names[0] : names.length === 2 ? `${names[0]} o ${names[1]}` : `${names.slice(0, -1).join(", ")} o ${names[names.length - 1]}`;
  return `${lead}\n\nSi vas a pedir, elige: ${list}.`;
}

/** Texto del prompt: solo las categorías con tienda activa. */
export function formatFiltrosNegocio(stores: readonly NicheSource[]): string {
  const offered = nichesOffered(stores);
  if (!offered.length) return 'ninguno: ahorita no hay tienda activa. No ofrezcas Abarrotes, Restaurantes ni Carnicerías';
  const quoted = offered.map((niche) => `"${niche.menuLabel}"`);
  if (quoted.length === 1) return `solo ${quoted[0]}`;
  if (quoted.length === 2) return `solo ${quoted[0]} y ${quoted[1]}`;
  return `solo ${quoted.slice(0, -1).join(", ")} y ${quoted[quoted.length - 1]}`;
}

export function nicheById(id: string): StoreNiche | null {
  return CUSTOMER_STORE_NICHES.find((niche) => niche.id === id) ?? null;
}

/** La categoría de la tienda (`tiendas.categoria`), no el flag de menú fijo. */
export function storeKindFromCategoria(categoria: string | null | undefined): StoreKind {
  const niche = nicheIdForCategoria(categoria);
  if (niche === "restaurantes") return "restaurante";
  if (niche === "carnicerias") return "carniceria";
  return "abarrotes";
}

export function storeKindFromStore(store: { categoria?: string | null } | null | undefined): StoreKind {
  return storeKindFromCategoria(store?.categoria);
}

export function nicheIdForCategoria(categoria: string | null | undefined): StoreNicheId | null {
  const normalized = normalizeUxText(categoria ?? "");
  if (!normalized) return null;

  const explicit = normalized.match(/^nicho:([a-z0-9_-]+)$/);
  if (explicit) {
    return CUSTOMER_STORE_NICHES.some((niche) => niche.id === explicit[1]) ? explicit[1] : null;
  }

  const ranked = CUSTOMER_STORE_NICHES.flatMap((niche) =>
    niche.categoriaAliases.map((alias) => ({ nicheId: niche.id, alias: normalizeUxText(alias) })),
  ).sort((a, b) => b.alias.length - a.alias.length);

  for (const { nicheId, alias } of ranked) {
    if (!alias) continue;
    if (normalized === alias) return nicheId;
    const pattern = new RegExp(`(?:^|\\s)${alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\s|$)`);
    if (pattern.test(normalized)) return nicheId;
  }
  return null;
}

export function storesInNiche(stores: readonly UxStore[], nicheId: StoreNicheId): UxStore[] {
  return stores
    .filter((store) => nicheIdForCategoria(store.categoria) === nicheId)
    .sort((a, b) => Number(b.abierta) - Number(a.abierta) || a.nombre.localeCompare(b.nombre, "es"));
}

export function formatNicheStoreList(niche: StoreNiche, stores: UxStore[]): string {
  const mine = storesInNiche(stores, niche.id);
  if (!mine.length) return formatUnavailableNiche(niche, stores);

  const lines = mine.map((store, index) => {
    if (store.abierta) return `${index + 1}. *${store.nombre}*`;
    const when = store.abreTexto ? `, ${store.abreTexto}` : "";
    return `${index + 1}. *${store.nombre}* (cerrada${when})`;
  });

  const fee =
    niche.id === "abarrotes"
      ? "*La tienda cotiza tus productos.*"
      : "*El menú trae precio.*";
  const canSchedule = mine.some((store) => !store.abierta)
    ? `\n\nSi está cerrada, se puede programar: la armamos y se manda cuando abra.`
    : "";

  return `🏪 *${niche.label}:*\n\n${joinBlocks(lines)}\n\n${fee}${canSchedule}\n\n*${UX_STORE_LIST_MARKER}*`;
}

export function formatNicheSwitchList(niche: StoreNiche, stores: UxStore[]): string {
  return `🛵 Va, soltamos la tienda anterior.\n\n${formatNicheStoreList(niche, stores)}`;
}

export const ABARROTES_PRODUCT_REQUEST =
  "Te armo el mandado producto por producto. Si quieres, también puedes mandarme varios juntos.\n\n" +
  "*Cómo pedir:* marca, tamaño y cuántos.\n" +
  '_Ejemplo: "2 Coca-Cola de 600 ml"_\n\n' +
  '*Cómo agregar:* "agrega 1 Pinol de 1 litro"\n\n' +
  '*Cómo quitar:* "quita la leche"\n\n' +
  '*Cómo corregir:* "cambia la leche Lala a 2 litros"\n\n' +
  "_Solo es un ejemplo, no está en tu pedido:_\n\n" +
  joinBlocks([
    formatCheckedLine("2 Coca-Cola de 600 ml"),
    formatCheckedLine("1 Pinol de 1 litro"),
    formatCheckedLine("1 kg de tortillas"),
  ]);

export function formatHowToEditList(kind: StoreKind = "abarrotes"): string {
  return formatShortEditHelp(kind);
}

/** Cuando una corrección no movió la lista. El reinicio solo sale después de 2 intentos. */
export function formatStuckCorrection(
  failedCount: number,
  options?: { kind?: StoreKind; itemLines?: string[] },
): string {
  const kind = options?.kind ?? "abarrotes";
  const lines: string[] = [];
  if (options?.itemLines?.length) {
    lines.push(`🛒 *Tu pedido*\n\n${options.itemLines.join("\n\n")}\n\n*¿Están bien estos productos?*`);
  }
  lines.push(formatLongEditHelp(kind), "Si la lista ya está bien, responde *sí*.");
  if (failedCount >= 2) {
    lines.push("Si seguimos atorados, escribe *reiniciar* o *cancelar* y armamos el pedido de nuevo.");
  }
  return lines.join("\n\n");
}

function closedStoreNote(store: UxStore): string {
  if (store.abierta) return "";
  const when = store.abreTexto ? ` (${store.abreTexto})` : "";
  const hours = store.horarioTexto ? ` Horario: ${store.horarioTexto}.` : "";
  return `⏰ *${store.nombre} está cerrada ahora*${when}.${hours}\n\nSi quieres, lo armamos y se programa para cuando abra.`;
}

export function formatAbarrotesStoreAck(store: UxStore): string {
  const closed = store.abierta ? "" : `${closedStoreNote(store)}\n\n`;
  return (
    `🏪 *Va, de ${store.nombre}.*\n\n` +
    `${closed}${ABARROTES_PRODUCT_REQUEST}\n\n` +
    `*La tienda cotiza tus productos.*`
  );
}

export function formatCatalogCategories(store: UxStore, categories: string[]): string {
  const closed = store.abierta ? "" : `\n\n${closedStoreNote(store)}`;
  const lines = joinBlocks(categories.map((category, index) => `${index + 1}. *${category}*`));
  return (
    `🏪 *Va, de ${store.nombre}.*\n\n` +
    `Te armo el mandado.${closed}\n\n` +
    `*${UX_CATEGORY_MARKER}*\n\n` +
    `${lines}`
  );
}

export type CatalogMenuImageKind = "george" | "carniceria-la-central";

export function catalogMenuImageKind(store: UxStore): CatalogMenuImageKind | null {
  if (!store.usaCatalogoFijo) return null;
  const name = normalizeUxText(store.nombre);
  if (store.id === 5 || name.includes("george")) return "george";
  if (name.includes("carniceria") && name.includes("central")) return "carniceria-la-central";
  return null;
}

export function formatCatalogMenuCaption(store: UxStore, options?: { photo?: boolean }): string {
  const photo = options?.photo !== false;
  const meat = nicheIdForCategoria(store.categoria) === "carnicerias";
  const emoji = meat ? "🥩" : "🍔";
  const invite = photo
    ? "Pídeme lo que se te antoje, como sale en la foto."
    : "Pídeme lo que se te antoje, con el nombre del menú.";
  const steps = meat
    ? "Te armo el mandado producto por producto. Si quieres, también puedes mandarme varios juntos.\n\n" +
      "*Cómo pedir:* el corte y los kilos, o cuántos pesos.\n" +
      '_Ejemplo: "1 kg de chorizo"_\n\n' +
      '*Cómo agregar:* "agrega 1 kilo de carne"\n\n' +
      '*Cómo quitar:* "quita el pastor"\n\n' +
      '*Cómo corregir:* "cambia el carbón a 2 bolsas"'
    : "Te armo el mandado producto por producto. Si quieres, también puedes mandarme varios juntos.\n\n" +
      "*Cómo pedir:* el nombre del menú y cuántos.\n" +
      '_Ejemplo: "2 hamburguesas sencillas"_\n\n' +
      '*Cómo agregar:* "agrega 1 refresco"\n\n' +
      '*Cómo quitar:* "quita las papas"\n\n' +
      '*Cómo corregir:* "cambia la hamburguesa a grande"';
  const closed = store.abierta ? "" : `${closedStoreNote(store)}\n\n`;
  return (
    `${closed}${emoji} *${UX_MENU_IMAGE_MARKER} ${store.nombre}*\n\n` +
    `${invite}\n\n` +
    `${steps}`
  );
}

/** La tienda usa foto de menú cuando el archivo o la URL están. El filtro no depende de eso. */
export function catalogUsesMenuImage(store: UxStore): boolean {
  return catalogMenuImageKind(store) != null;
}

export function formatCatalogReceiptFee(subtotal: number | null): string {
  const base = formatCustomerFeeLine();
  if (subtotal == null) return base;
  return `${base}\n\n*Total: ${formatMoney(subtotal + CUSTOMER_FACING_FEE)}*`;
}

export function isRunningTotalQuestion(message: string): boolean {
  const text = normalizeUxText(message);
  if (!text || text.length > 48) return false;
  return /^(y )?(la cuenta|el total|total|cuenta|cuanto (es|va|llevo|seria|sale)|cuanto es el total|me dices (el total|la cuenta))( porfa| por favor)?$/.test(
    text,
  );
}

export function formatRunningTotal(params: {
  storeName: string;
  lines: string[];
  subtotal: number | null;
  catalog: boolean;
}): string {
  if (!params.catalog) {
    return `🧾 De ${params.storeName} la tienda cotiza los productos.\n\nEl total te lo paso cuando ella responda.`;
  }
  if (!params.lines.length) {
    return `🛒 Todavía no anoto nada de ${params.storeName}.\n\nDime qué se te antoja y te armo la cuenta.`;
  }
  const total = params.subtotal == null ? "" : `\n\n💵 *Total por ahora: ${formatMoney(params.subtotal)}*`;
  return `🛒 *Llevas de ${params.storeName}:*\n\n${joinBlocks(params.lines)}${total}`;
}

export function storeMentionedInMessage(message: string, stores: UxStore[]): UxStore | null {
  return singleStoreMentioned(message, stores);
}

export function formatCatalogMenu(storeName: string, category: string, items: Array<{ nombre: string; precio: number }>): string {
  const lines = joinBlocks(items.map((item) => formatCheckedLine(`${item.nombre} — ${formatMoney(item.precio)}`)));
  return `🛒 *${category} en ${storeName}:*\n\n${lines}\n\n*${UX_MENU_MARKER}*`;
}

export function formatNoFixedMenu(storeName: string, kind: StoreKind = "abarrotes"): string {
  if (kind !== "abarrotes") {
    const emoji = kind === "carniceria" ? "🥩" : "🍔";
    return `${emoji} *${storeName}*\n\nDime qué se te antoja y cuántos.`;
  }
  return `🏪 *${storeName}* es de abarrotes.\n\n${ABARROTES_PRODUCT_REQUEST}`;
}

export function replyBlamesStoreForMissingMenu(text: string, storeName: string): boolean {
  const t = normalizeUxText(text);
  const name = normalizeUxText(storeName);
  if (!t || !name || !t.includes(name)) return false;
  return t.includes("no tiene menu") || t.includes("no trae menu") || t.includes("sin menu");
}

export function replyClaimsMissingMenu(text: string): boolean {
  const t = normalizeUxText(text);
  if (!t) return false;
  return (
    /no tengo (el |su )?(menu|catalogo)/.test(t) ||
    /menu (aun |todavia )?no (esta |lo tengo )?(cargado|listo)/.test(t) ||
    /aun no (tengo|cargo) (el |su )?(menu|catalogo)/.test(t) ||
    /todavia no (tengo|cargo) (el |su )?(menu|catalogo)/.test(t) ||
    t.includes("no tiene categorias de catalogo") ||
    t.includes("no tiene categorias") ||
    t.includes("no me diste") ||
    t.includes("no veo el menu") ||
    t.includes("menu no cargado") ||
    t.includes("catalogo no cargado")
  );
}

const GREETING_ONLY =
  /^(hola+|hey|buenas( tardes| noches| dias)?|buenos dias|buen dia|que onda|quiubo|kiubo|q onda|mandalo|epa|que tal)( mandalo)?$/;

const BARE_START =
  /^(quiero pedir|quiero hacer un pedido|hacer un pedido|un mandado|se me antoja( algo)?|que me recomiendas|a ver)$/;

const MENU_QUESTION =
  /^(que tienes|que venden|que hay|que me ofreces|que traes|menu|ver menu|cual es el menu|pasame el menu)\b/;

const CATEGORY_HINTS: Array<{ hint: string; pattern: RegExp }> = [
  { hint: "hamburguesa", pattern: /\bhamburguesas?\b/ },
  { hint: "hotdog", pattern: /\bhot\s*dogs?\b|\bhotdogs?\b|\bdogos?\b|\bdogo\b/ },
];

function parseLeadingNumber(message: string): number | null {
  const match = normalizeUxText(message).match(/^(?:opcion|la|el|numero)?\s*(\d+)$/);
  if (!match) return null;
  const n = Number(match[1]);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function messageIsBareNicheChoice(message: string): boolean {
  const text = normalizeUxText(message);
  if (!text || text.length > 40) return false;
  return CUSTOMER_STORE_NICHES.some((niche) => niche.choicePhrases.some((phrase) => normalizeUxText(phrase) === text));
}

function matchNichePhrase(message: string): StoreNiche | null {
  const text = normalizeUxText(message);
  if (!text || text.length > 48) return null;
  const ranked = CUSTOMER_STORE_NICHES.flatMap((niche) =>
    niche.choicePhrases.map((phrase) => ({ niche, phrase: normalizeUxText(phrase) })),
  ).sort((a, b) => b.phrase.length - a.phrase.length);

  for (const { niche, phrase } of ranked) {
    if (!phrase) continue;
    if (text === phrase || text.endsWith(` ${phrase}`) || text.startsWith(`${phrase} `) || text.includes(phrase)) {
      return niche;
    }
  }
  return null;
}

export type NicheChoiceContext = {
  stores?: readonly NicheSource[] | null;
  lastBotText?: string;
};

/**
 * Menú numerado que el bot acaba de mandar.
 * El 1 es la primera opción de ESE mensaje, no el orden fijo de los nichos.
 */
export function nicheMenuFromBotText(lastBot: string): Map<number, StoreNiche> | null {
  const plain = String(lastBot ?? "").replace(/\*/g, "");
  const asks =
    plain.includes("¿De dónde quieres?") ||
    plain.includes("Pícale al número o al nombre.") ||
    plain.includes("Responde con el número o el nombre.") ||
    plain.includes("Tú dime el antojo y yo lo consigo.");
  if (!asks) return null;
  const found = new Map<number, StoreNiche>();
  for (const raw of plain.split("\n")) {
    const match = raw.trim().match(/^(\d+)\.\s+(.+?)\s*$/);
    if (!match) continue;
    const label = normalizeUxText(match[2]);
    const niche = CUSTOMER_STORE_NICHES.find(
      (item) => normalizeUxText(item.menuLabel) === label || normalizeUxText(item.label) === label,
    );
    if (niche) found.set(Number(match[1]), niche);
  }
  return found.size ? found : null;
}

export function matchNicheChoice(message: string, context?: NicheChoiceContext): StoreNiche | null {
  const text = normalizeUxText(message);
  if (!text) return null;

  const asNumber = parseLeadingNumber(message);
  if (asNumber != null) {
    const menu = context?.lastBotText ? nicheMenuFromBotText(context.lastBotText) : null;
    if (menu) return menu.get(asNumber) ?? null;
    if (context?.stores != null) return nichesOffered(context.stores)[asNumber - 1] ?? null;
    return CUSTOMER_STORE_NICHES[asNumber - 1] ?? null;
  }

  return matchNichePhrase(message);
}

function nicheSwitchPhrase(message: string): StoreNiche | null {
  const text = normalizeUxText(message);
  if (!text || text.length > 60) return null;
  const niche = matchNichePhrase(message);
  if (!niche) return null;
  let rest = text;
  const phrases = [...niche.choicePhrases].sort((a, b) => normalizeUxText(b).length - normalizeUxText(a).length);
  for (const phrase of phrases) {
    const normalized = normalizeUxText(phrase);
    if (normalized) rest = rest.split(normalized).join(" ");
  }
  rest = rest
    .replace(
      /\b(quiero|quiere|queremos|mejor|cambia|cambiar|pasame|pasa|de|del|la|el|un|una|en|porfa|por favor|ahora|algo|mandado|se|me|antoja|antojo|vamos|ir)\b/g,
      " ",
    )
    .replace(/\s+/g, " ")
    .trim();
  return rest.length < 3 ? niche : null;
}

function nicheAcceptedInMessage(message: string, lastBotText: string, stores: UxStore[]): StoreNiche | null {
  const phrase = nicheSwitchPhrase(message);
  if (phrase) return phrase;
  if (lastBotAskedForNiche(lastBotText)) return matchNicheChoice(message, { stores, lastBotText });
  return null;
}

function lastBotShowsMenuPhoto(lastBotText: string): boolean {
  return MENU_IMAGE_MARKERS.some((marker) => lastBotText.includes(marker));
}

function isRestaurantStore(store: UxStore): boolean {
  return nicheIdForCategoria(store.categoria) === "restaurantes";
}

const GENERIC_RESTAURANT_TOKENS = new Set([
  "hamburguesas",
  "hamburguesa",
  "hotdogs",
  "hotdog",
  "tacos",
  "pizza",
  "pizzas",
  "restaurante",
  "restaurantes",
  "carniceria",
  "carnicerias",
]);

// Palabras del nombre que también son un producto o la categoría.
// "agua" en "Abarrotes Agua Santa" no es la tienda. "George" sí.
const STORE_TOKEN_NOISE = new Set([
  ...GENERIC_RESTAURANT_TOKENS,
  "abarrotes",
  "abarrote",
  "agua",
  "aguas",
  "mini",
  "super",
  "tienda",
  "tiendas",
  "tiendita",
  "santa",
  "taco",
  "hot",
  "dogs",
  "carnes",
  "la",
  "el",
  "los",
  "las",
  "de",
  "del",
]);

function escapeStoreToken(token: string): string {
  return token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Quita apóstrofos para que "Peke's" y "pekes" se comparen igual. */
function foldStoreText(text: string): string {
  return normalizeUxText(text).replace(/['’`´]/g, "");
}

function editDistance(left: string, right: string): number {
  if (left === right) return 0;
  if (!left.length) return right.length;
  if (!right.length) return left.length;
  const prev = new Array<number>(right.length + 1);
  const cur = new Array<number>(right.length + 1);
  for (let col = 0; col <= right.length; col += 1) prev[col] = col;
  for (let row = 1; row <= left.length; row += 1) {
    cur[0] = row;
    for (let col = 1; col <= right.length; col += 1) {
      const cost = left[row - 1] === right[col - 1] ? 0 : 1;
      cur[col] = Math.min(cur[col - 1] + 1, prev[col] + 1, prev[col - 1] + cost);
    }
    for (let col = 0; col <= right.length; col += 1) prev[col] = cur[col];
  }
  return prev[right.length];
}

function tokensClose(left: string, right: string): boolean {
  if (left === right) return true;
  if (left.length < 4 || right.length < 4) return false;
  const short = left.length <= right.length ? left : right;
  const long = left.length <= right.length ? right : left;
  if (long.startsWith(short) && long.length - short.length <= 2) return true;
  const distance = editDistance(left, right);
  if (distance <= 1) return true;
  return distance <= 2 && left[0] === right[0] && Math.abs(left.length - right.length) <= 1 && short.length >= 5;
}

const CATEGORY_ONLY_WORDS = new Set([
  "abarrotes",
  "abarrote",
  "tienda",
  "tiendas",
  "tiendita",
  "restaurante",
  "restaurantes",
  "hamburguesa",
  "hamburguesas",
  "carniceria",
  "carnicerias",
  "carne",
  "carnes",
]);

function storeNameWords(nombre: string): string[] {
  return foldStoreText(nombre).split(" ").filter(Boolean);
}

function distinctiveStoreTokens(nombre: string): string[] {
  return storeNameWords(nombre).filter((word) => word.length >= 4 && !STORE_TOKEN_NOISE.has(word));
}

function storeNamePhrases(nombre: string): string[] {
  const words = storeNameWords(nombre);
  const phrases: string[] = [];
  for (let size = words.length - 1; size >= 2; size -= 1) {
    for (let index = 0; index <= words.length - size; index += 1) {
      const phrase = words.slice(index, index + size).join(" ");
      if (phrase.length >= 6) phrases.push(phrase);
    }
  }
  return phrases;
}

function messageNamesRestaurant(message: string, store: UxStore): boolean {
  if (!isRestaurantStore(store) && store.usaCatalogoFijo !== true) return false;
  const text = normalizeUxText(message);
  const nombre = normalizeUxText(store.nombre);
  if (!text || !nombre) return false;
  if (text.includes(nombre)) return true;
  const tokens = nombre.split(" ").filter((word) => word.length >= 4);
  const proper = tokens.filter((word) => !GENERIC_RESTAURANT_TOKENS.has(word));
  const needles = proper.length ? proper : tokens;
  return needles.some((word) => new RegExp(`(?:^|\\s)${word}(?:\\s|$)`).test(text));
}

export function lastBotAskedForNiche(lastBot: string): boolean {
  const menu = nicheMenuFromBotText(lastBot);
  if (menu && menu.size > 0) return true;
  const asked =
    lastBot.includes("Tú dime el antojo y yo lo consigo.") ||
    lastBot.includes("Pícale al número o al nombre.") ||
    lastBot.includes("Responde con el número o el nombre.");
  return CUSTOMER_STORE_NICHES.every((niche) => lastBot.includes(niche.label)) && asked;
}

export function nicheListedInLastBot(lastBot: string): StoreNiche | null {
  if (!lastBot.includes(UX_STORE_LIST_MARKER)) return null;
  return CUSTOMER_STORE_NICHES.find((niche) => lastBot.includes(`${niche.label}:`)) ?? null;
}

function textMentionsStore(text: string, nombre: string): boolean {
  const haystack = foldStoreText(text);
  const needle = foldStoreText(nombre);
  if (!haystack || !needle) return false;
  if (haystack.includes(needle)) return true;
  // "Agua Santa" es el nombre. "agua mineral" no: hace falta la frase, no la palabra suelta.
  if (storeNamePhrases(nombre).some((phrase) => haystack.includes(foldStoreText(phrase)))) return true;
  const words = haystack.split(" ").filter((word) => word.length >= 4 && !CATEGORY_ONLY_WORDS.has(word));
  return distinctiveStoreTokens(nombre).some((token) => words.some((word) => tokensClose(word, token)));
}

function customerAsksToChangeStore(message: string, store: UxStore): boolean {
  const text = normalizeUxText(message);
  if (!textMentionsStore(text, store.nombre)) return false;
  if (messageIsStorePickOnly(message, store)) return true;
  if (/\b(cambia|cambiar|cambiala|cambialo|mejor|otra tienda|pasame)\b/.test(text) || /\ben vez\b/.test(text)) return true;
  const names = [normalizeUxText(store.nombre), ...storeNamePhrases(store.nombre), ...distinctiveStoreTokens(store.nombre)];
  return names.some((token) => token.length > 0 && new RegExp(`\\b(en|de|a|para|con)\\s+(la\\s+|el\\s+|los\\s+)?${escapeStoreToken(token)}\\b`).test(text));
}

/**
 * Cambio de tienda durante la captura.
 * Con pedido en curso solo si el cliente lo pide (nombre solo, "en George", "cambia a…").
 * Una palabra suelta del nombre ("agua") no cuenta.
 */
export function storeSwitchFromCapture(params: {
  message: string;
  stores: UxStore[];
  currentStoreId: number | null;
  orderInProgress: boolean;
}): UxStore | null {
  const mentioned = singleStoreMentioned(params.message, params.stores);
  if (!mentioned) return null;
  if (params.currentStoreId != null && mentioned.id === params.currentStoreId) return null;
  const fullName = normalizeUxText(params.message).includes(normalizeUxText(mentioned.nombre));
  const explicit = customerAsksToChangeStore(params.message, mentioned);
  if (params.orderInProgress) return explicit ? mentioned : null;
  if (fullName || explicit) return mentioned;
  return null;
}

export function storesMentionedInText(text: string, stores: UxStore[]): UxStore[] {
  return stores.filter((store) => textMentionsStore(text, store.nombre));
}

export function singleStoreMentioned(text: string, stores: UxStore[]): UxStore | null {
  const hits = storesMentionedInText(text, stores);
  if (hits.length !== 1) return null;
  return hits[0];
}

const LOOSE_NICHE_TARGETS: Array<{ id: StoreNicheId; phrase: string }> = [
  { id: "abarrotes", phrase: "abarrotes" },
  { id: "abarrotes", phrase: "abarrote" },
  { id: "restaurantes", phrase: "restaurantes" },
  { id: "restaurantes", phrase: "restaurante" },
  { id: "restaurantes", phrase: "hamburguesas" },
  { id: "restaurantes", phrase: "hamburguesa" },
  { id: "carnicerias", phrase: "carnicerias" },
  { id: "carnicerias", phrase: "carniceria" },
];

/** "abarotes", "restorante", "carniseria", "hamburgesas": el filtro, no un producto. */
export function matchNicheTypo(message: string): StoreNiche | null {
  const text = normalizeUxText(message);
  if (!text || text.length > 24 || text.split(" ").length > 3) return null;
  const exact = matchNicheChoice(message);
  if (exact && messageIsBareNicheChoice(message)) return exact;
  let best: { id: StoreNicheId; distance: number } | null = null;
  for (const target of LOOSE_NICHE_TARGETS) {
    const phrase = normalizeUxText(target.phrase);
    if (Math.abs(phrase.length - text.length) > 2) continue;
    const distance = editDistance(text, phrase);
    if (distance > 2) continue;
    if (!best || distance < best.distance) best = { id: target.id, distance };
  }
  return best ? nicheById(best.id) : null;
}

function messageIsStorePickOnly(message: string, store: UxStore): boolean {
  const words = foldStoreText(message).split(" ").filter(Boolean);
  const nombre = foldStoreText(store.nombre);
  const tokens = distinctiveStoreTokens(store.nombre);
  const leftovers = words.filter((word) => {
    if (/^(de|del|la|el|en|quiero|pedir|pida|manda|mandado|porfa|por|favor|va|los|las|un|una|al|hacer|pedido|para|con|mini|super)$/.test(word)) return false;
    if (nombre && (word === nombre || nombre.includes(word) && word.length >= 4)) return false;
    if (tokens.some((token) => tokensClose(word, token))) return false;
    return word.length >= 3;
  });
  return leftovers.length === 0;
}

/**
 * Frase larga que nombra una categoría, aunque pase de 40 caracteres.
 * "una hamburguesa" corta sigue siendo un antojo, no este filtro.
 */
export function nicheFromCategorySentence(message: string): StoreNiche | null {
  const text = foldStoreText(message);
  if (!text || text.length <= 40) return null;
  const ordering = /\b(pedir|pedido|mandado|quiero|voy)\b/.test(text);
  let winner: string | null = null;
  const consider = (id: string) => {
    winner = id;
  };
  if (/\babarrotes?\b/.test(text)) consider("abarrotes");
  if (/\btiendas?\b/.test(text) && ordering) consider("abarrotes");
  if (/\brestaurantes?\b/.test(text)) consider("restaurantes");
  if (/\bhamburguesas?\b/.test(text)) consider("restaurantes");
  if (/\bgeorge\b/.test(text)) consider("restaurantes");
  if (/\bcarnicerias?\b/.test(text)) consider("carnicerias");
  if (/\bcarne\b/.test(text) && ordering) consider("carnicerias");
  return winner ? nicheById(winner) : null;
}

function categoryHintIn(message: string): string | null {
  const text = normalizeUxText(message);
  for (const hint of CATEGORY_HINTS) {
    if (hint.pattern.test(text)) return hint.hint;
  }
  return null;
}

export function categoryChosenFromLastBot(lastBot: string, message: string): string | null {
  if (!lastBot.includes(UX_CATEGORY_MARKER)) return null;
  const asNumber = parseLeadingNumber(message);
  if (asNumber == null) return null;
  const line = lastBot.split("\n").find((row) => row.replace(/\*/g, "").startsWith(`${asNumber}. `));
  if (!line) return null;
  return line.slice(`${asNumber}. `.length).replace(/\*/g, "").trim() || null;
}

export function matchCategoriasEnTexto(categorias: string[], texto: string): string[] {
  const t = normalizeUxText(texto);
  const compactText = t.replace(/\s+/g, "");
  return categorias.filter((cat) => {
    const c = normalizeUxText(cat);
    if (!c || c === "otros") return false;
    if (t.includes(c)) return true;
    const singular = c.endsWith("s") ? c.slice(0, -1) : c;
    if (singular.length > 3 && t.includes(singular)) return true;
    const compactCategory = c.replace(/\s+/g, "");
    const compactSingular = singular.replace(/\s+/g, "");
    return (
      (compactCategory.length > 3 && compactText.includes(compactCategory)) ||
      (compactSingular.length > 3 && compactText.includes(compactSingular))
    );
  });
}

export function isGreetingOnly(message: string): boolean {
  return GREETING_ONLY.test(normalizeUxText(message));
}

function isGreetingMessage(message: string): boolean {
  return isGreetingOnly(message);
}

function isMenuQuestion(message: string): boolean {
  const text = normalizeUxText(message);
  if (MENU_QUESTION.test(text)) return true;
  return text.length <= 80 && /\b(menu|que tienes|que venden|que traes)\b/.test(text);
}

/**
 * El mensaje no es solo "una hamburguesa" o "dos dogos": nombra sabor, marca
 * u otro producto. Con la tienda de menú ya elegida, eso se anota; no vuelve
 * a pedir la foto.
 */
export function messageAddsCatalogItems(message: string): boolean {
  const text = normalizeUxText(message);
  if (!text) return false;
  const flavorOrBrand =
    /\bmar y tierra\b/.test(text) ||
    /\barrachera\b/.test(text) ||
    /\bhawaian[ao]\b/.test(text) ||
    /\bcuban[ao]\b/.test(text) ||
    /\bclasic[oa]s?\b/.test(text) ||
    /\bsalchi\w*/.test(text) ||
    /\bpepsi\b/.test(text) ||
    /\bcoca\b/.test(text) ||
    /\bseven\b/.test(text) ||
    /\bmirinda\b/.test(text) ||
    /\bmanzanitas?\b/.test(text) ||
    /\bmanzana\b/.test(text) ||
    /\b(peinesillo|diezmillo|chamberete|ribeye|chorizo|costilla|cocido|bistec|pastor|pulpa)\b/.test(text) ||
    /\bcarb[oó]n\b/.test(text) ||
    /\b(firo|fino)\b/.test(text) ||
    /\bhot\s*wings?\b/.test(text) ||
    /\bhot\s*wins?\b/.test(text) ||
    /\bbbq\b/.test(text);
  const heads = [
    /\bhamburguesas?\b/.test(text),
    /\b(?:hot\s*dogs?|hotdogs?|dogos?|dogo)\b/.test(text),
    /\brefrescos?\b/.test(text) || /\b(?:pepsi|coca|seven|mirinda|manzanitas?|manzana)\b/.test(text),
  ].filter(Boolean).length;
  return flavorOrBrand || heads >= 2;
}

export function classifyCustomerTurn(params: {
  message: string;
  lastBotText: string;
  hasBusiness: boolean;
  hasItems: boolean;
  businessId: number | null;
  stores: UxStore[];
}): CustomerTurn {
  const { message, lastBotText, hasItems, businessId, stores } = params;
  const hasBusiness = params.hasBusiness || (businessId != null && businessId > 0);

  const storeFromMessage = singleStoreMentioned(message, stores);
  const storeFromId = businessId != null ? (stores.find((store) => store.id === businessId) ?? null) : null;
  const storeFromLastBot = singleStoreMentioned(lastBotText, stores);
  // La foto o el "Va, de X" del último mensaje ganan sobre un businessId viejo
  // (bug en vivo: ZAGU seguía pegado después de pasar a George).
  const lastBotPinnedStore =
    storeFromLastBot &&
    (lastBotShowsMenuPhoto(lastBotText) || lastBotText.includes("Va, de "))
      ? storeFromLastBot
      : null;
  const menuFocus = storeFromMessage ?? lastBotPinnedStore ?? storeFromId;
  const focusedStore = storeFromMessage ?? storeFromId ?? storeFromLastBot;

  const listedNiche = nicheListedInLastBot(lastBotText);
  if (listedNiche) {
    const currentNiche = storeFromId ? nicheIdForCategoria(storeFromId.categoria) : null;
    const leavingStore = hasBusiness && currentNiche != null && currentNiche !== listedNiche.id;
    if (!hasItems || leavingStore) {
      const asNumber = parseLeadingNumber(message);
      if (asNumber != null) {
        const picked = storesInNiche(stores, listedNiche.id)[asNumber - 1];
        if (picked) return { type: "pick_store", store: picked };
      }
      if (storeFromMessage && messageIsStorePickOnly(message, storeFromMessage)) {
        return { type: "pick_store", store: storeFromMessage };
      }
    }
  }

  // "George" a secas cambia de tienda aunque el pedido todavía diga ZAGU.
  // "carnicería" a secas es el filtro, no el nombre de la tienda: se lista.
  if (storeFromMessage && messageIsStorePickOnly(message, storeFromMessage) && !messageIsBareNicheChoice(message)) {
    return { type: "pick_store", store: storeFromMessage };
  }

  // "voy a pedir de la tienda de abarrotes" es largo: suelta la tienda cerrada y lista la categoría.
  // Una frase corta ("quiero un restaurante", "Carnicerías") sigue el camino de abajo.
  const categorySentence = nicheFromCategorySentence(message);
  if (categorySentence) {
    const currentNiche = storeFromId ? nicheIdForCategoria(storeFromId.categoria) : null;
    if (!(hasBusiness && currentNiche === categorySentence.id)) {
      return {
        type: "show_niche",
        nicheId: categorySentence.id,
        releaseHeldStore: hasBusiness && currentNiche !== categorySentence.id,
      };
    }
  }

  // Nombrar un restaurante, aunque el mensaje traiga el antojo, suelta la tienda anterior.
  if (storeFromMessage && messageNamesRestaurant(message, storeFromMessage) && storeFromMessage.id !== businessId) {
    return { type: "pick_store", store: storeFromMessage };
  }

  if (hasBusiness) {
    const accepted = nicheAcceptedInMessage(message, lastBotText, stores);
    const currentNiche = storeFromId ? nicheIdForCategoria(storeFromId.categoria) : null;
    if (accepted && (!currentNiche || accepted.id !== currentNiche)) {
      const mine = storesInNiche(stores, accepted.id);
      if (mine.length === 1) return { type: "pick_store", store: mine[0] };
      return { type: "switch_niche", nicheId: accepted.id };
    }
  }

  const numberedCategory = categoryChosenFromLastBot(lastBotText, message);
  if (numberedCategory) {
    return { type: "ask_menu", store: menuFocus };
  }

  const hint = categoryHintIn(message);
  const restaurantContext =
    menuFocus?.usaCatalogoFijo === true ||
    focusedStore?.usaCatalogoFijo === true ||
    listedNiche?.id === "restaurantes" ||
    (!hasBusiness && !hasItems);
  const alreadyShowingMenu = lastBotShowsMenuPhoto(lastBotText) || lastBotText.includes(UX_MENU_MARKER);
  // "y dos dogos" con el carrito ya armado es un producto más, no un pedido de menú.
  // "pásame el menú" / "qué venden" siguen en isMenuQuestion, aunque ya haya productos.
  // Si ya está en el restaurante y el mensaje nombra sabor o suma otro producto
  // (mar y tierra, Pepsi, dogo de arrachera), tampoco: repetir "hamburguesa"
  // no es un pedido de foto.
  const alreadyAtCatalog = hasBusiness && (menuFocus?.usaCatalogoFijo === true || focusedStore?.usaCatalogoFijo === true);
  if (hint && restaurantContext && !alreadyShowingMenu && !hasItems && !(alreadyAtCatalog && messageAddsCatalogItems(message))) {
    return { type: "ask_menu", store: menuFocus };
  }

  if (isMenuQuestion(message)) {
    return { type: "ask_menu", store: menuFocus };
  }

  if (isRunningTotalQuestion(message) && (hasBusiness || hasItems)) {
    return { type: "running_total", store: menuFocus };
  }

  if (!hasItems && !hasBusiness && lastBotAskedForNiche(lastBotText)) {
    const niche = matchNicheChoice(message, { stores, lastBotText });
    if (niche) return { type: "show_niche", nicheId: niche.id };
    if (storeFromMessage && messageIsStorePickOnly(message, storeFromMessage)) {
      return { type: "pick_store", store: storeFromMessage };
    }
    if (normalizeUxText(message).length <= 16) return { type: "greeting" };
  }

  if (!hasItems && !hasBusiness && (isGreetingMessage(message) || BARE_START.test(normalizeUxText(message)))) {
    return { type: "greeting" };
  }

  if (!hasItems && !hasBusiness) {
    const niche = matchNicheChoice(message, { stores, lastBotText });
    if (niche && normalizeUxText(message).length <= 40) return { type: "show_niche", nicheId: niche.id };
    if (storeFromMessage && messageIsStorePickOnly(message, storeFromMessage)) {
      return { type: "pick_store", store: storeFromMessage };
    }
  }

  return { type: "continue" };
}

export function restaurantCatalogStore(
  stores: UxStore[],
  preferred: UxStore | null,
  lastBotText = "",
): UxStore | "list" | null {
  if (preferred?.usaCatalogoFijo) return preferred;
  const listed = nicheListedInLastBot(lastBotText);
  if (listed && listed.id !== "restaurantes") {
    const mine = storesInNiche(stores, listed.id).filter((store) => store.usaCatalogoFijo);
    if (mine.length === 1) return mine[0];
    if (mine.length > 1) return "list";
    return null;
  }
  const inNiche = storesInNiche(stores, "restaurantes").filter((store) => store.usaCatalogoFijo);
  if (inNiche.length === 1) return inNiche[0];
  if (inNiche.length > 1) return "list";
  const anyCatalog = stores.filter((store) => store.usaCatalogoFijo);
  if (anyCatalog.length === 1) return anyCatalog[0];
  return null;
}

export type CustomerUxRender =
  | { kind: "text"; text: string; rememberStore: UxStore | null; clearActiveStore: boolean }
  | { kind: "menu"; store: UxStore; text: string; rememberStore: UxStore; clearActiveStore: false };

function renderPickedStore(store: UxStore): CustomerUxRender {
  if (!store.usaCatalogoFijo) {
    const kind = storeKindFromCategoria(store.categoria);
    const text = kind === "abarrotes" ? formatAbarrotesStoreAck(store) : formatNoFixedMenu(store.nombre, kind);
    return { kind: "text", text, rememberStore: store, clearActiveStore: false };
  }
  return {
    kind: "menu",
    store,
    text: formatCatalogMenuCaption(store),
    rememberStore: store,
    clearActiveStore: false,
  };
}

export function renderCustomerTurn(turn: CustomerTurn, stores: UxStore[], lastBotText: string): CustomerUxRender | null {
  if (turn.type === "continue" || turn.type === "running_total") return null;
  if (turn.type === "greeting") {
    return { kind: "text", text: buildGreeting(new Date(), stores), rememberStore: null, clearActiveStore: false };
  }
  if (turn.type === "show_niche") {
    const niche = nicheById(turn.nicheId);
    const text = !niche
      ? buildGreeting(new Date(), stores)
      : turn.releaseHeldStore
        ? formatNicheSwitchList(niche, stores)
        : formatNicheStoreList(niche, stores);
    return {
      kind: "text",
      text,
      rememberStore: null,
      clearActiveStore: turn.releaseHeldStore === true,
    };
  }
  if (turn.type === "switch_niche") {
    const niche = nicheById(turn.nicheId);
    const mine = storesInNiche(stores, turn.nicheId);
    if (mine.length === 1) return renderPickedStore(mine[0]);
    return {
      kind: "text",
      text: niche ? formatNicheSwitchList(niche, stores) : buildGreeting(new Date(), stores),
      rememberStore: null,
      clearActiveStore: true,
    };
  }
  if (turn.type === "pick_store") return renderPickedStore(turn.store);
  if (turn.type === "ask_menu" || turn.type === "ask_category") {
    const preferred = turn.store;
    const resolved = preferred ?? restaurantCatalogStore(stores, null, lastBotText);
    const store = resolved && resolved !== "list" ? resolved : null;
    if (!store) {
      const listed = nicheListedInLastBot(lastBotText);
      return {
        kind: "text",
        text: listed ? formatNicheStoreList(listed, stores) : buildGreeting(new Date(), stores),
        rememberStore: null,
        clearActiveStore: false,
      };
    }
    if (!store.usaCatalogoFijo) {
      return { kind: "text", text: formatNoFixedMenu(store.nombre), rememberStore: store, clearActiveStore: false };
    }
    return {
      kind: "menu",
      store,
      text: formatCatalogMenuCaption(store),
      rememberStore: store,
      clearActiveStore: false,
    };
  }
  return null;
}

export function uniqueCatalogCategories(categorias: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of categorias) {
    const clean = String(raw ?? "").trim();
    const key = normalizeUxText(clean);
    if (!key || key === "otros" || seen.has(key)) continue;
    seen.add(key);
    result.push(clean);
  }
  return result.sort((a, b) => a.localeCompare(b, "es"));
}
