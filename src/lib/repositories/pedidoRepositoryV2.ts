import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { MANDALO_DELIVERY_FEE, MANDALO_SERVICE_FEE } from "@/lib/ordenes";
import { archivoEsCancelacionPorTiempo, TIMEOUT_ARCHIVE_WINDOW_MS } from "@/lib/services/orderTimeouts";
import { BUILDING_ORDER_STATES } from "@/lib/reliability";
import { canonicalCustomerPhone } from "@/lib/app/phone";
import { normalizePhone } from "@/lib/roles";
import { customerRecordKeys, historyFromMetadata, mergeChatHistories, resetChatHistory } from "@/lib/messages";
import { parseDiasCerrado } from "@/lib/services/businessHours";
import type { OrderState } from "@/lib/orderStateMachine";
import { stampCaptureSnapshot } from "@/lib/captureFunnel";
import { formatSpecificItemLine, type PedidoItemInput, type PedidoSnapshot, type PedidoV2Record } from "@/lib/services/captureEngine";
import { listaFetchMode, listaSqlTokens, LISTA_SEARCH_LIMIT, rankListaCandidates } from "@/lib/storeProductSearch";

type UnknownRow = Record<string, unknown>;

function cleanText(value: unknown): string | null {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length ? text : null;
}

function toPlainObject(value: Record<string, unknown> | null | undefined): Record<string, unknown> {
  if (!value) return {};
  try {
    return JSON.parse(JSON.stringify(value)) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function getPhoneVariants(rawPhone: string): string[] {
  const sid = normalizePhone(String(rawPhone ?? ""));
  const last10 = sid.length > 10 ? sid.slice(-10) : sid;
  return Array.from(
    new Set([sid, last10, `52${last10}`, `521${last10}`].map((x) => String(x ?? "").trim()).filter(Boolean)),
  );
}

function composeItemText(item: PedidoItemInput): string {
  return formatSpecificItemLine(item);
}

function mapPedidoRow(row: UnknownRow): PedidoV2Record {
  const metadata = toPlainObject(row.metadata_json as Record<string, unknown> | null);
  return {
    id: Number(row.id),
    estado: String(row.estado ?? "seleccion_productos") as OrderState,
    snapshot_json: (metadata.capture_snapshot as PedidoSnapshot | undefined) ?? {},
    updatedAt: row.updated_at == null ? null : String(row.updated_at),
  };
}

async function ensureClienteByPhone(phone: string, customerName?: string | null): Promise<string> {
  const supabase = getSupabaseAdmin();
  const telefono = canonicalCustomerPhone(phone);
  if (!telefono) throw new Error("Teléfono de cliente inválido.");

  const payload: Record<string, unknown> = { telefono };
  const nombre = cleanText(customerName);
  if (nombre) payload.nombre = nombre;

  const { error } = await supabase.from("clientes").upsert(payload, { onConflict: "telefono" });
  if (error) throw error;
  return telefono;
}

async function getPedidoTiendaId(pedidoId: number): Promise<number | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("pedido_tiendas")
    .select("id")
    .eq("pedido_id", pedidoId)
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data?.id != null ? Number(data.id) : null;
}

async function upsertPedidoTienda(params: { pedidoId: number; tiendaId: number }): Promise<void> {
  const supabase = getSupabaseAdmin();
  const existingId = await getPedidoTiendaId(params.pedidoId);

  if (existingId != null) {
    const { error } = await supabase
      .from("pedido_tiendas")
      .update({ tienda_id: params.tiendaId })
      .eq("id", existingId);
    if (error) throw error;
    return;
  }

  const { error } = await supabase.from("pedido_tiendas").insert({
    pedido_id: params.pedidoId,
    tienda_id: params.tiendaId,
    estado_tienda: "pendiente",
  });
  if (error) throw error;
}

export async function getOpenPedidoByCustomerPhone(phone: string): Promise<PedidoV2Record | null> {
  const supabase = getSupabaseAdmin();
  const phoneVariants = getPhoneVariants(phone);

  // La retención borra el pedido en cuanto llega a entregado/cancelado
  // (finalizePedidoRetention), así que en operación normal nunca debería
  // quedar una fila terminal para este teléfono. Aun así se filtra por
  // estado explícitamente: si esa limpieza falla a medias (o hay filas de
  // antes de que existiera esta regla), un pedido viejo entregado/cancelado
  // no debe "revivir" y mezclarse con el siguiente pedido del cliente — bug
  // real ya confirmado en producción (ver ROADMAP.md).
  const { data, error } = await supabase
    .from("pedidos")
    .select("id, estado, metadata_json, updated_at")
    .in("cliente_telefono", phoneVariants)
    .not("estado", "in", "(entregado,cancelado)")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;
  return mapPedidoRow(data as UnknownRow);
}

export async function getOrCreateDraftPedido(params: {
  customerPhone: string;
  customerName?: string | null;
}): Promise<PedidoV2Record> {
  const existing = await getOpenPedidoByCustomerPhone(params.customerPhone);
  if (existing) return existing;

  const supabase = getSupabaseAdmin();
  const telefono = await ensureClienteByPhone(params.customerPhone, params.customerName ?? null);

  const { data, error } = await supabase
    .from("pedidos")
    .insert({
      cliente_telefono: telefono,
      estado: "seleccion_productos" satisfies OrderState,
      servicio_mandalo: MANDALO_SERVICE_FEE,
      servicio_repartidor: MANDALO_DELIVERY_FEE,
    })
    .select("id, estado, metadata_json, updated_at")
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new Error("No se pudo crear el pedido draft en pedidos.");
  return mapPedidoRow(data as UnknownRow);
}

export async function updatePedidoSnapshot(params: {
  pedidoId: number;
  estado: OrderState;
  snapshot: PedidoSnapshot;
  addressText?: string | null;
  latitud?: number | null;
  longitud?: number | null;
  tiendaId?: number | null;
}): Promise<void> {
  const supabase = getSupabaseAdmin();

  const { data: current, error: readError } = await supabase
    .from("pedidos")
    .select("metadata_json")
    .eq("id", params.pedidoId)
    .maybeSingle();
  if (readError) throw readError;

  const metadata = toPlainObject(current?.metadata_json as Record<string, unknown> | null);
  const nowIso = new Date().toISOString();
  metadata.capture_snapshot = stampCaptureSnapshot({
    previous: toPlainObject(metadata.capture_snapshot as Record<string, unknown> | null),
    next: toPlainObject(params.snapshot as unknown as Record<string, unknown>),
    estado: params.estado,
    nowIso,
  });

  const { error } = await supabase
    .from("pedidos")
    .update({
      estado: params.estado,
      direccion_entrega: cleanText(params.addressText) ?? null,
      latitud: params.latitud ?? null,
      longitud: params.longitud ?? null,
      metadata_json: metadata,
      updated_at: nowIso,
    })
    .eq("id", params.pedidoId);
  if (error) throw error;

  if (params.tiendaId != null) {
    await upsertPedidoTienda({ pedidoId: params.pedidoId, tiendaId: params.tiendaId });
  }
}

export async function replacePedidoItems(params: {
  pedidoId: number;
  items: PedidoItemInput[];
}): Promise<void> {
  const pedidoTiendaId = await getPedidoTiendaId(params.pedidoId);
  // Sin tienda elegida todavía no hay dónde colgar los productos — se
  // reintenta en el siguiente turno una vez que el cliente elige negocio
  // (el LLM vuelve a emitir los items ya conocidos con el historial de chat).
  if (pedidoTiendaId == null) return;

  const supabase = getSupabaseAdmin();
  const { error: deleteErr } = await supabase
    .from("pedido_items")
    .delete()
    .eq("pedido_tienda_id", pedidoTiendaId);
  if (deleteErr) throw deleteErr;

  if (!params.items.length) return;

  const rows = params.items
    .map((item) => ({
      pedido_tienda_id: pedidoTiendaId,
      nombre_producto: composeItemText(item),
      cantidad: item.cantidad ?? null,
    }))
    .filter((row) => row.nombre_producto.length > 0);

  if (!rows.length) return;

  const { error: insertErr } = await supabase.from("pedido_items").insert(rows);
  if (insertErr) throw insertErr;
}

export async function appendPedidoEvento(params: {
  pedidoId: number;
  tipoEvento: string;
  estadoOrigen?: OrderState | null;
  estadoDestino?: OrderState | null;
  actorTipo: "cliente" | "bot" | "tienda" | "repartidor" | "sistema";
  payload?: Record<string, unknown>;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("pedido_eventos").insert({
    pedido_id: params.pedidoId,
    tipo_evento: params.tipoEvento,
    estado_origen: params.estadoOrigen ?? null,
    estado_destino: params.estadoDestino ?? null,
    actor_tipo: params.actorTipo,
    payload_json: toPlainObject(params.payload),
  });

  if (error) throw error;
}

export async function getPedidoTiendaIdForPedido(pedidoId: number): Promise<number | null> {
  return getPedidoTiendaId(pedidoId);
}

export type PedidoFullRecord = {
  id: number;
  estado: OrderState;
  clienteTelefono: string;
  repartidorId: number | null;
  direccionEntrega: string | null;
  latitud: number | null;
  longitud: number | null;
  servicioMandalo: number;
  servicioRepartidor: number | null;
  totalCliente: number | null;
  metadata: Record<string, unknown>;
  snapshot: PedidoSnapshot;
  tienda: {
    pedidoTiendaId: number;
    tiendaId: number;
    nombre: string | null;
    telefono: string | null;
    direccion: string | null;
    horaApertura: string | null;
    horaCierre: string | null;
    subtotal: number | null;
    estadoTienda: string;
    usaCatalogoFijo: boolean;
    diasCerrado: number[];
    horarioPorDia: unknown;
  } | null;
  items: Array<{ id: number; nombreProducto: string; cantidad: number | null; disponible: boolean }>;
};

// Lectura completa de un pedido (con su tienda e items) por id — para los
// handlers de tienda/repartidor en mandaloFlow.ts, que solo conocen el
// ORDEN #<id> mencionado en el mensaje entrante, no el teléfono del cliente.
export async function getPedidoById(pedidoId: number): Promise<PedidoFullRecord | null> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("pedidos")
    .select(
      "id, estado, cliente_telefono, repartidor_id, direccion_entrega, latitud, longitud, " +
        "servicio_mandalo, servicio_repartidor, total_cliente, metadata_json, " +
        "pedido_tiendas(id, tienda_id, subtotal_tienda, estado_tienda, tiendas(nombre, telefono, direccion, hora_apertura, hora_cierre, usa_catalogo_fijo, dias_cerrado, horario_por_dia), pedido_items(id, nombre_producto, cantidad, disponible))",
    )
    .eq("id", pedidoId)
    .maybeSingle();

  if (error) throw error;
  if (!data) return null;

  const row = data as unknown as UnknownRow;
  const metadata = toPlainObject(row.metadata_json as Record<string, unknown> | null);
  const pedidoTiendasRaw = Array.isArray(row.pedido_tiendas) ? row.pedido_tiendas : [];
  const pt = pedidoTiendasRaw[0] as UnknownRow | undefined;
  const tiendaRaw = pt?.tiendas;
  const tiendaInfo = (Array.isArray(tiendaRaw) ? tiendaRaw[0] : tiendaRaw) as UnknownRow | undefined;
  const itemsRaw = pt && Array.isArray(pt.pedido_items) ? (pt.pedido_items as UnknownRow[]) : [];

  return {
    id: Number(row.id),
    estado: String(row.estado ?? "seleccion_productos") as OrderState,
    clienteTelefono: String(row.cliente_telefono ?? ""),
    repartidorId: row.repartidor_id == null ? null : Number(row.repartidor_id),
    direccionEntrega: row.direccion_entrega == null ? null : String(row.direccion_entrega),
    latitud: row.latitud == null ? null : Number(row.latitud),
    longitud: row.longitud == null ? null : Number(row.longitud),
    servicioMandalo: Number(row.servicio_mandalo ?? MANDALO_SERVICE_FEE),
    servicioRepartidor: row.servicio_repartidor == null ? null : Number(row.servicio_repartidor),
    totalCliente: row.total_cliente == null ? null : Number(row.total_cliente),
    metadata,
    snapshot: (metadata.capture_snapshot as PedidoSnapshot | undefined) ?? {},
    tienda: pt
      ? {
          pedidoTiendaId: Number(pt.id),
          tiendaId: Number(pt.tienda_id),
          nombre: tiendaInfo?.nombre == null ? null : String(tiendaInfo.nombre),
          telefono: tiendaInfo?.telefono == null ? null : String(tiendaInfo.telefono),
          direccion: tiendaInfo?.direccion == null ? null : String(tiendaInfo.direccion),
          horaApertura: tiendaInfo?.hora_apertura == null ? null : String(tiendaInfo.hora_apertura),
          horaCierre: tiendaInfo?.hora_cierre == null ? null : String(tiendaInfo.hora_cierre),
          subtotal: pt.subtotal_tienda == null ? null : Number(pt.subtotal_tienda),
          estadoTienda: String(pt.estado_tienda ?? "pendiente"),
          usaCatalogoFijo: tiendaInfo?.usa_catalogo_fijo === true,
          diasCerrado: parseDiasCerrado(tiendaInfo?.dias_cerrado),
          horarioPorDia: tiendaInfo?.horario_por_dia ?? null,
        }
      : null,
    items: itemsRaw.map((it) => ({
      id: Number(it.id),
      nombreProducto: String(it.nombre_producto ?? ""),
      cantidad: it.cantidad == null ? null : Number(it.cantidad),
      disponible: it.disponible !== false,
    })),
  };
}

export async function setPedidoTiendaCotizacion(params: {
  pedidoTiendaId: number;
  subtotal: number;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("pedido_tiendas")
    .update({ subtotal_tienda: params.subtotal, estado_tienda: "confirmado" })
    .eq("id", params.pedidoTiendaId);
  if (error) throw error;
}

export async function setPedidoTiendaEstado(params: {
  pedidoTiendaId: number;
  estadoTienda: "pendiente" | "confirmado" | "ajuste_producto" | "cancelado";
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("pedido_tiendas")
    .update({ estado_tienda: params.estadoTienda })
    .eq("id", params.pedidoTiendaId);
  if (error) throw error;
}

// Coincidencia difusa (exacta, luego parcial) del texto que manda la tienda
// en #NO_DISPONIBLE contra los productos reales del pedido — mismo patrón de
// "exacto, luego ILIKE" que resolveTiendaStrictByName en mandaloFlow.ts.
export async function findPedidoItemByText(
  pedidoTiendaId: number,
  texto: string,
): Promise<{ id: number; nombreProducto: string } | null> {
  const supabase = getSupabaseAdmin();
  const needle = cleanText(texto);
  if (!needle) return null;

  const { data, error } = await supabase
    .from("pedido_items")
    .select("id, nombre_producto")
    .eq("pedido_tienda_id", pedidoTiendaId);
  if (error) throw error;

  const rows = (data ?? []) as Array<{ id: unknown; nombre_producto: unknown }>;
  const normalizedNeedle = needle.toLowerCase();

  const exact = rows.find((r) => String(r.nombre_producto ?? "").trim().toLowerCase() === normalizedNeedle);
  if (exact) return { id: Number(exact.id), nombreProducto: String(exact.nombre_producto) };

  const partial = rows.find((r) => {
    const nombre = String(r.nombre_producto ?? "").trim().toLowerCase();
    return nombre.includes(normalizedNeedle) || normalizedNeedle.includes(nombre);
  });
  if (partial) return { id: Number(partial.id), nombreProducto: String(partial.nombre_producto) };

  return null;
}

export type ProductoTiendaRow = { id: number; nombreProducto: string; precio: number; categoria: string | null };

// Catálogo de precios fijos de una tienda (tiendas.usa_catalogo_fijo) — solo
// los productos que la tienda marcó disponible. Usado tanto para inyectar el
// menú en el prompt de la IA durante la captura (mandaloFlow.ts) como para
// calcular el subtotal automático al despachar (storeDispatch.ts). categoria
// es un dato real cargado a mano (productos_tienda.categoria) — nunca se
// adivina en el código, para no repetir el bug de la IA inventando un "menú
// resumido" en vez de usar el real.
export async function getProductosTiendaActivos(tiendaId: number): Promise<ProductoTiendaRow[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("productos_tienda")
    .select("id, nombre_producto, precio, categoria")
    .eq("tienda_id", tiendaId)
    .eq("disponible", true);
  if (error) throw error;

  return (data ?? [])
    .map((row) => ({
      id: Number((row as { id: unknown }).id),
      nombreProducto: String((row as { nombre_producto: unknown }).nombre_producto ?? "").trim(),
      precio: Number((row as { precio: unknown }).precio ?? NaN),
      categoria: cleanText((row as { categoria: unknown }).categoria),
    }))
    .filter((row) => row.nombreProducto.length > 0 && Number.isFinite(row.precio));
}

export type ListaProductoRow = {
  id: number;
  nombreProducto: string;
  marca: string | null;
  presentacion: string | null;
  categoria: string | null;
  alias: string[];
  precio: number | null;
};

const LISTA_COLUMNS = "id, nombre_producto, precio, categoria, marca, presentacion, alias";
const LISTA_CACHE_MS = 20_000;

export type ListaQueryResult = {
  data: unknown;
  error: { message: string } | null;
  count?: number | null;
};

export interface ListaFilterBuilder extends PromiseLike<ListaQueryResult> {
  eq(column: string, value: unknown): ListaFilterBuilder;
  maybeSingle(): Promise<ListaQueryResult>;
}

export interface ListaSupabase {
  from(table: string): { select(columns: string, options?: { count?: "exact"; head?: boolean }): ListaFilterBuilder };
  rpc(
    fn: string,
    args: { p_tienda_id: number; p_tokens: string[]; p_limit: number },
  ): Promise<ListaQueryResult>;
}

type ListaCacheEntry = { at: number; rows: ListaProductoRow[] };

const listaCache = new Map<string, ListaCacheEntry>();
const listaCountCache = new Map<number, { at: number; count: number }>();
const listaFlagCache = new Map<number, { at: number; on: boolean }>();

export function clearListaProductosCache(): void {
  listaCache.clear();
  listaCountCache.clear();
  listaFlagCache.clear();
}

function readListaCache(key: string): ListaProductoRow[] | null {
  const hit = listaCache.get(key);
  if (!hit || Date.now() - hit.at > LISTA_CACHE_MS) return null;
  return hit.rows.slice();
}

function rememberLista(key: string, rows: ListaProductoRow[]): ListaProductoRow[] {
  const now = Date.now();
  if (listaCache.size > 40) {
    for (const [cachedKey, entry] of listaCache) {
      if (now - entry.at > LISTA_CACHE_MS) listaCache.delete(cachedKey);
    }
    if (listaCache.size > 40) listaCache.clear();
  }
  listaCache.set(key, { at: now, rows });
  return rows.slice();
}

function mapListaRow(row: unknown): ListaProductoRow | null {
  const record = row as {
    id: unknown;
    nombre_producto: unknown;
    precio: unknown;
    categoria: unknown;
    marca: unknown;
    presentacion: unknown;
    alias: unknown;
  };
  const nombreProducto = String(record.nombre_producto ?? "").trim();
  if (!nombreProducto) return null;
  const alias = Array.isArray(record.alias) ? record.alias.map((item) => String(item)) : [];
  const precio = Number(record.precio ?? NaN);
  return {
    id: Number(record.id),
    nombreProducto,
    marca: cleanText(record.marca),
    presentacion: cleanText(record.presentacion),
    categoria: cleanText(record.categoria),
    alias,
    precio: Number.isFinite(precio) ? precio : null,
  };
}

function mapListaRows(data: unknown): ListaProductoRow[] {
  return (Array.isArray(data) ? data : []).map(mapListaRow).filter((row): row is ListaProductoRow => row !== null);
}

async function countListaDisponible(supabase: ListaSupabase, tiendaId: number): Promise<number> {
  const hit = listaCountCache.get(tiendaId);
  if (hit && Date.now() - hit.at < LISTA_CACHE_MS) return hit.count;
  const counted = await supabase
    .from("productos_tienda")
    .select("id", { count: "exact", head: true })
    .eq("tienda_id", tiendaId)
    .eq("disponible", true);
  if (counted.error) throw new Error(counted.error.message);
  if (typeof counted.count !== "number") throw new Error("No se pudo contar la lista de productos");
  listaCountCache.set(tiendaId, { at: Date.now(), count: counted.count });
  return counted.count;
}

// Lista de abarrotes sin precio. No filtra por precio: la tienda sigue cotizando.
// Con 1000 productos o menos se trae la lista completa, igual que antes.
// Con más, se buscan como máximo 80 candidatos en el servidor: PostgREST
// corta un select sin filtro en 1000 y Mini Super Peke's se queda sin el resto.
// Si la migración todavía no está aplicada, la consulta falla y el llamador sigue sin lista.
export async function queryListaProductos(
  supabase: ListaSupabase,
  tiendaId: number,
  queryText?: string | null,
): Promise<ListaProductoRow[]> {
  const sqlTokens = listaSqlTokens(queryText ?? "");
  const count = await countListaDisponible(supabase, tiendaId);
  const mode = listaFetchMode(count, sqlTokens);
  const cacheKey =
    mode === "full" ? `full:${tiendaId}` : mode === "empty" ? `empty:${tiendaId}` : `search:${tiendaId}:${[...sqlTokens].sort().join("\u0001")}`;
  const cached = readListaCache(cacheKey);
  if (cached) return cached;

  if (mode === "empty") return rememberLista(cacheKey, []);

  if (mode === "full") {
    const selected = await supabase
      .from("productos_tienda")
      .select(LISTA_COLUMNS)
      .eq("tienda_id", tiendaId)
      .eq("disponible", true);
    if (selected.error) throw new Error(selected.error.message);
    return rememberLista(cacheKey, mapListaRows(selected.data));
  }

  const amplia = await supabase.rpc("buscar_lista_productos_tienda_amplia", {
    p_tienda_id: tiendaId,
    p_tokens: sqlTokens,
    p_limit: 200,
  });
  let rows: ListaProductoRow[];
  if (!amplia.error) {
    rows = mapListaRows(amplia.data);
  } else {
    const searched = await supabase.rpc("buscar_lista_productos_tienda", {
      p_tienda_id: tiendaId,
      p_tokens: sqlTokens,
      p_limit: LISTA_SEARCH_LIMIT,
    });
    if (searched.error) throw new Error(searched.error.message);
    rows = mapListaRows(searched.data);
  }
  return rememberLista(cacheKey, rerankListaRows(rows, queryText ?? ""));
}

function rerankListaRows(rows: ListaProductoRow[], queryText: string): ListaProductoRow[] {
  if (!queryText.trim() || rows.length <= 1) return rows;
  const tagged = rows.map((row) => ({
    id: row.id,
    nombre: row.nombreProducto,
    marca: row.marca,
    presentacion: row.presentacion,
    categoria: row.categoria,
    alias: row.alias,
    precio: row.precio,
  }));
  const ranked = rankListaCandidates(tagged, queryText, LISTA_SEARCH_LIMIT);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const next: ListaProductoRow[] = [];
  for (const row of ranked) {
    const id = (row as { id?: number }).id;
    const source = id == null ? undefined : byId.get(id);
    if (source) next.push(source);
  }
  return next;
}

export async function getListaProductosTienda(tiendaId: number, queryText?: string | null): Promise<ListaProductoRow[]> {
  return queryListaProductos(getSupabaseAdmin() as unknown as ListaSupabase, tiendaId, queryText);
}

async function listaEstaActiva(supabase: ListaSupabase, tiendaId: number): Promise<boolean> {
  const hit = listaFlagCache.get(tiendaId);
  if (hit && Date.now() - hit.at < LISTA_CACHE_MS) return hit.on;
  const flag = await supabase.from("tiendas").select("usa_lista_productos").eq("id", tiendaId).maybeSingle();
  if (flag.error) throw new Error(flag.error.message);
  const on = (flag.data as { usa_lista_productos?: unknown } | null)?.usa_lista_productos === true;
  listaFlagCache.set(tiendaId, { at: Date.now(), on });
  return on;
}

export async function loadListaProductosSiActiva(
  supabase: ListaSupabase,
  tiendaId: number,
  queryText?: string | null,
) {
  if (!(await listaEstaActiva(supabase, tiendaId))) return null;
  const rows = await queryListaProductos(supabase, tiendaId, queryText);
  return rows.map((row) => ({
    nombre: row.nombreProducto,
    marca: row.marca,
    presentacion: row.presentacion,
    categoria: row.categoria,
    alias: row.alias,
    precio: row.precio,
  }));
}

export async function tiendaUsaListaProductos(tiendaId: number): Promise<boolean> {
  try {
    return await listaEstaActiva(getSupabaseAdmin() as unknown as ListaSupabase, tiendaId);
  } catch {
    return false;
  }
}

export async function getListaProductosSiActiva(tiendaId: number, queryText?: string | null) {
  try {
    return await loadListaProductosSiActiva(getSupabaseAdmin() as unknown as ListaSupabase, tiendaId, queryText);
  } catch {
    return null;
  }
}

// Mismo patrón "exacto, luego parcial" que findPedidoItemByText, pero en
// dirección contraria: busca el producto DEL PEDIDO dentro del catálogo de
// precios fijos de la tienda, para resolver su precio sin intervención humana.
export function matchProductoTienda(catalogo: ProductoTiendaRow[], nombreProducto: string): ProductoTiendaRow | null {
  const needle = cleanText(nombreProducto)?.toLowerCase();
  if (!needle) return null;

  const exact = catalogo.find((p) => p.nombreProducto.toLowerCase() === needle);
  if (exact) return exact;

  const partial = catalogo.find((p) => {
    const nombre = p.nombreProducto.toLowerCase();
    return nombre.includes(needle) || needle.includes(nombre);
  });
  return partial ?? null;
}

export async function setPedidoItemDisponible(itemId: number, disponible: boolean): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("pedido_items").update({ disponible }).eq("id", itemId);
  if (error) throw error;
}

export async function removePedidoItem(itemId: number): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("pedido_items").delete().eq("id", itemId);
  if (error) throw error;
}

// Reemplaza el producto (el cliente lo cambió por otro) — vuelve a marcarlo
// disponible=true, ya es un producto distinto que la tienda todavía no evaluó.
// cantidad es opcional a propósito: undefined = no tocar la cantidad ya
// guardada (el extractor de reemplazo no siempre encuentra una nueva).
export async function replacePedidoItemText(itemId: number, nuevoTexto: string, cantidad?: number | null): Promise<void> {
  const supabase = getSupabaseAdmin();
  const update: Record<string, unknown> = { nombre_producto: nuevoTexto, disponible: true };
  if (cantidad !== undefined) update.cantidad = cantidad;
  const { error } = await supabase
    .from("pedido_items")
    .update(update)
    .eq("id", itemId);
  if (error) throw error;
}

export async function setPedidoTotales(params: {
  pedidoId: number;
  servicioMandalo: number;
  servicioRepartidor: number;
  totalCliente: number;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase
    .from("pedidos")
    .update({
      servicio_mandalo: params.servicioMandalo,
      servicio_repartidor: params.servicioRepartidor,
      total_cliente: params.totalCliente,
      updated_at: new Date().toISOString(),
    })
    .eq("id", params.pedidoId);
  if (error) throw error;
}

export async function setPedidoEstado(params: {
  pedidoId: number;
  estado: OrderState;
  metadataPatch?: Record<string, unknown>;
}): Promise<void> {
  const supabase = getSupabaseAdmin();
  const update: Record<string, unknown> = { estado: params.estado, updated_at: new Date().toISOString() };
  let previousEstado: string | null = null;

  if (params.metadataPatch) {
    const { data: current, error: readError } = await supabase
      .from("pedidos")
      .select("estado, metadata_json")
      .eq("id", params.pedidoId)
      .maybeSingle();
    if (readError) throw readError;
    previousEstado = current?.estado == null ? null : String(current.estado);
    update.metadata_json = { ...toPlainObject(current?.metadata_json as Record<string, unknown> | null), ...params.metadataPatch };
  } else {
    const read = await supabase.from("pedidos").select("estado").eq("id", params.pedidoId).maybeSingle();
    if (!read.error && read.data) previousEstado = read.data.estado == null ? null : String(read.data.estado);
  }

  const { error } = await supabase.from("pedidos").update(update).eq("id", params.pedidoId);
  if (error) throw error;

  // Aviso de la app. No cambia el pedido ni el WhatsApp si falla.
  try {
    const { scheduleAppPush } = await import("@/lib/app/notifyHook");
    await scheduleAppPush({ pedidoId: params.pedidoId, estado: params.estado, previousEstado });
  } catch (pushError: unknown) {
    console.error("[app-push] el aviso no salió", pushError instanceof Error ? pushError.message : pushError);
  }
}

// Retención (CLAUDE.md Sección 4): la fila viva se elimina al llegar a
// entregado o cancelado. Antes se copia a pedidos_historial. pedido_tiendas,
// pedido_items y pedido_eventos caen por cascada
// (on delete cascade, ver supabase/migrations/20260804_fase1_esquema_definitivo.sql
// y 20260805_fase2_pedidos_metadata.sql); admin_notificaciones.pedido_id usa
// on delete set null, así que el outbox ya enviado no se pierde.
export async function deletePedido(pedidoId: number): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.from("pedidos").delete().eq("id", pedidoId);
  if (error) throw error;
}

// Llamar SIEMPRE después de encolar cualquier mensaje final que referencie
// este pedidoId (admin_notificaciones.pedido_id no acepta un id que ya no
// exista) — nunca antes. Cierra el ciclo de vida completo de un pedido
// terminal: borra el registro y reinicia la conversación del cliente
// (messages.resetChatHistory), tal como pide la Sección 4 del CLAUDE.md.
/**
 * Cancela un pedido que se quedó armando, sin avisar y sin borrarlo.
 * La razón queda en metadata y en pedido_eventos. El chat se limpia para
 * que el siguiente mensaje empiece de cero.
 */
export async function cancelPedidoInactivo(params: {
  pedidoId: number;
  fromState: OrderState;
  customerPhone: string;
}): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const cancelledAt = new Date().toISOString();
  const { data: current, error: readError } = await supabase
    .from("pedidos")
    .select("estado, metadata_json")
    .eq("id", params.pedidoId)
    .maybeSingle();
  if (readError) throw readError;
  if (!current) return false;
  const estado = String((current as { estado?: unknown }).estado ?? "");
  if (!(BUILDING_ORDER_STATES as readonly string[]).includes(estado)) return false;

  const metadata = {
    ...toPlainObject((current as { metadata_json?: Record<string, unknown> | null }).metadata_json),
    cancelled_reason: "inactivo",
    cancelled_at: cancelledAt,
  };
  const { data, error } = await supabase
    .from("pedidos")
    .update({
      estado: "cancelado",
      metadata_json: metadata,
      updated_at: cancelledAt,
    })
    .eq("id", params.pedidoId)
    .in("estado", [...BUILDING_ORDER_STATES])
    .select("id")
    .maybeSingle();
  if (error) throw error;
  if (!data) return false;

  await appendPedidoEvento({
    pedidoId: params.pedidoId,
    tipoEvento: "cancelado",
    estadoOrigen: estado as OrderState,
    estadoDestino: "cancelado",
    actorTipo: "sistema",
    payload: { reason: "inactivo", seen_state: params.fromState },
  });
  await archiveConversation({
    pedidoId: params.pedidoId,
    customerPhone: params.customerPhone,
  }).catch((error: unknown) => {
    console.error(
      "[pedidoRepository] no se pudo archivar la conversación inactiva",
      error instanceof Error ? error.message : error,
    );
  });
  const { error: storeError } = await supabase
    .from("pedido_tiendas")
    .update({ estado_tienda: "cancelado" })
    .eq("pedido_id", params.pedidoId);
  if (storeError) throw storeError;
  await resetChatHistory(params.customerPhone).catch(() => {});
  return true;
}

/** Pedidos que esta tienda todavía tiene que cotizar. */
export async function listPedidoIdsAwaitingStoreQuote(tiendaId: number): Promise<number[]> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("pedido_tiendas")
    .select("pedido_id, pedidos!inner(estado)")
    .eq("tienda_id", tiendaId)
    .eq("pedidos.estado", "pendiente_tiendas")
    .limit(20);
  if (error) throw error;
  const ids = (data ?? []).map((row) => Number((row as { pedido_id?: unknown }).pedido_id));
  return [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];
}

/**
 * Copia agent_turn y el chat antes de que la retención borre el pedido.
 * Si la tabla todavía no existe, o el insert falla, el cierre sigue.
 */
async function archiveConversation(params: { pedidoId: number; customerPhone: string; motivo?: string | null }): Promise<void> {
  const supabase = getSupabaseAdmin();
  const telefono = normalizePhone(params.customerPhone) || String(params.customerPhone ?? "").trim();
  const eventsResult = await supabase
    .from("pedido_eventos")
    .select("id, created_at, tipo_evento, payload_json")
    .eq("pedido_id", params.pedidoId)
    .eq("tipo_evento", "agent_turn")
    .order("created_at", { ascending: true });
  if (eventsResult.error) throw eventsResult.error;

  const timeoutResult = await supabase
    .from("pedido_eventos")
    .select("payload_json")
    .eq("pedido_id", params.pedidoId)
    .eq("tipo_evento", "timeout_cancelado")
    .order("created_at", { ascending: false })
    .limit(1);
  if (timeoutResult.error) throw timeoutResult.error;
  const timeoutPayload = toPlainObject(
    (timeoutResult.data?.[0] as { payload_json?: Record<string, unknown> } | undefined)?.payload_json,
  );
  const motivo =
    cleanText(params.motivo) ??
    (typeof timeoutPayload.reasonCode === "string" ? timeoutPayload.reasonCode : null);

  let chatHistory: unknown[] = [];
  if (telefono) {
    const keys = customerRecordKeys(telefono);
    const cliente = await supabase.from("clientes").select("telefono, metadata_json").in("telefono", keys.length ? keys : [telefono]);
    if (cliente.error) throw cliente.error;
    chatHistory = mergeChatHistories(
      (cliente.data ?? []).map((row) => historyFromMetadata(toPlainObject((row as { metadata_json?: Record<string, unknown> }).metadata_json))),
    );
  }

  const { error } = await supabase.from("conversaciones_archivo").insert({
    telefono,
    pedido_id: params.pedidoId,
    payload: {
      agent_turns: eventsResult.data ?? [],
      chat_history: chatHistory,
      ...(motivo ? { cierre: { motivo, at: new Date().toISOString() } } : {}),
    },
  });
  if (error) throw error;
}

export function historialRelationMissing(error: unknown): boolean {
  const row = error as { message?: string; code?: string } | null;
  const code = String(row?.code ?? "");
  const message = String(row?.message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("does not exist") ||
    message.includes("schema cache") ||
    message.includes("could not find the table")
  );
}

/**
 * Copia el pedido antes de borrarlo. "missing" = la tabla aún no existe.
 * "failed" = no se pudo guardar y NO se debe borrar. "saved" = ya está en historial.
 */
async function savePedidoHistorial(params: { pedidoId: number; motivo?: string | null }): Promise<"saved" | "missing" | "failed"> {
  const supabase = getSupabaseAdmin();
  const { data: pedido, error: pedidoError } = await supabase.from("pedidos").select("*").eq("id", params.pedidoId).maybeSingle();
  if (pedidoError) {
    if (historialRelationMissing(pedidoError)) return "missing";
    console.error("[pedidoRepository] no se pudo leer el pedido para el historial", pedidoError.message);
    return "failed";
  }
  if (!pedido) return "saved";

  const { data: tiendas, error: tiendaError } = await supabase.from("pedido_tiendas").select("*").eq("pedido_id", params.pedidoId);
  if (tiendaError) {
    console.error("[pedidoRepository] no se pudieron leer las tiendas del historial", tiendaError.message);
    return "failed";
  }
  const tiendaRows = (tiendas ?? []) as UnknownRow[];
  const tiendaIds = tiendaRows.map((row) => Number(row.id)).filter((id) => Number.isInteger(id));
  let items: UnknownRow[] = [];
  if (tiendaIds.length) {
    const itemResult = await supabase.from("pedido_items").select("*").in("pedido_tienda_id", tiendaIds);
    if (itemResult.error) {
      console.error("[pedidoRepository] no se pudieron leer los productos del historial", itemResult.error.message);
      return "failed";
    }
    items = (itemResult.data ?? []) as UnknownRow[];
  }
  const pedidoRow = pedido as UnknownRow;
  const metadata = toPlainObject(pedidoRow.metadata_json as Record<string, unknown> | null);
  const motivo =
    cleanText(params.motivo) ??
    (typeof metadata.cancelled_reason === "string" ? metadata.cancelled_reason : null);
  const pedidoTiendas = tiendaRows.map((tienda) => ({
    ...tienda,
    pedido_items: items.filter((item) => Number(item.pedido_tienda_id) === Number(tienda.id)),
  }));
  const { error } = await supabase.from("pedidos_historial").upsert(
    {
      pedido_id: params.pedidoId,
      cliente_telefono: pedidoRow.cliente_telefono ?? null,
      estado_final: String(pedidoRow.estado ?? "cancelado"),
      motivo,
      origen: "retencion",
      pedido: pedidoRow,
      pedido_tiendas: pedidoTiendas,
      archivado_at: new Date().toISOString(),
    },
    { onConflict: "pedido_id" },
  );
  if (!error) return "saved";
  if (historialRelationMissing(error)) {
    console.error("[pedidoRepository] pedidos_historial no existe; el cierre borra como antes");
    return "missing";
  }
  console.error("[pedidoRepository] no se guardó el historial; el pedido se queda en pedidos", error.message);
  return "failed";
}

export async function finalizePedidoRetention(params: {
  pedidoId: number;
  customerPhone: string;
  motivo?: string | null;
}): Promise<void> {
  const historial = await savePedidoHistorial(params).catch((error: unknown) => {
    if (historialRelationMissing(error)) return "missing" as const;
    console.error(
      "[pedidoRepository] falló la copia del historial",
      error instanceof Error ? error.message : error,
    );
    return "failed" as const;
  });
  await archiveConversation(params).catch((error: unknown) => {
    console.error(
      "[pedidoRepository] no se pudo archivar la conversación",
      error instanceof Error ? error.message : error,
    );
  });
  await resetChatHistory(params.customerPhone);
  if (historial === "failed") return;
  await deletePedido(params.pedidoId);
}

/** El pedido ya no está en `pedidos`, pero el archivo reciente dice que venció por tiempo. */
export async function findRecentTimeoutArchive(pedidoId: number, nowMs = Date.now()): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const since = new Date(nowMs - TIMEOUT_ARCHIVE_WINDOW_MS).toISOString();
  const { data, error } = await supabase
    .from("conversaciones_archivo")
    .select("payload, created_at")
    .eq("pedido_id", pedidoId)
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(5);
  if (error) throw error;
  return (data ?? []).some((row) => {
    const createdAt = String((row as { created_at?: unknown }).created_at ?? "");
    return archivoEsCancelacionPorTiempo((row as { payload?: unknown }).payload, createdAt, nowMs);
  });
}
