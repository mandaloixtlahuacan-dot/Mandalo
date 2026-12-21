import { getSupabaseAdmin } from "@/lib/supabaseAdmin";
import { ensureMxWhatsappIntl } from "@/lib/roles";
import { cancelPedidoInactivo, getPedidoById, setPedidoEstado, type PedidoFullRecord } from "@/lib/repositories/pedidoRepositoryV2";
import * as outboxRepository from "@/lib/repositories/outboxRepository";
import { formatCourierCancelNotice, type NicheSource } from "@/lib/customerUx";
import {
  formatProductAdjustmentReminder,
  formatStorePendingReminder,
  formatStoreQuoteTimeoutCancel,
} from "@/lib/storeOrderCommands";
import { formatMoney, MANDALO_DELIVERY_FEE, MANDALO_SERVICE_FEE } from "@/lib/ordenes";
import { resetCustomerToCategoryMenu } from "@/lib/messages";
import { withCategoryMenu } from "@/lib/orderSession";
import { readOfferedCouriers } from "@/lib/services/courierAvailability";
import { formatNameQtyLine, joinBlocks } from "@/lib/messageStyle";
import { dispatchItemAlreadyShowsQty } from "@/lib/services/captureEngine";
import { createStateTransitionService } from "@/lib/services/stateTransitionService";
import { orderTimeoutFieldNames, type OrderTimeoutKind } from "@/lib/services/orderTimeouts";
import { isCancelIntent } from "@/lib/messages";
import { checkMandaloSchedule, checkTiendaSchedule } from "@/lib/services/businessHours";
import {
  buildingIdleMs,
  buildingNudgeEnabled,
  BUILDING_NUDGE_AFTER_MS,
  BUILDING_NUDGE_TEXT,
  BUILDING_ORDER_STATES,
  INACTIVE_AFTER_MS,
  priceConfirmTimeoutApplies,
  shouldCancelBuildingForInactivity,
  shouldSendBuildingNudge,
} from "@/lib/reliability";
import { processAdminOutboxBatch } from "@/lib/adminOutboxWorker";
import type { OrderState } from "@/lib/orderStateMachine";
import type { OutboxMessageType } from "@/lib/services/dispatchWorker";

// Barre los timeouts: la tienda tiene 20 min para confirmar (recordatorio único
// a los 11) y el cliente y el repartidor siguen en 10 min (recordatorio a los 5).
// Reemplaza a courierTimeoutWorker.ts (que reintentaba con otro repartidor —
// diseño anterior) por el más simple ya decidido: al vencer, se cancela y se
// avisa a quien corresponda. Pensado para correr cada minuto vía pg_cron +
// pg_net (ver migración de infraestructura), no como reacción a un evento.

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function cleanText(value: unknown): string | null {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  return text.length ? text : null;
}

function formatPedidoItems(items: Array<{ nombreProducto: string; cantidad: number | null }>): string {
  if (!items.length) return "🛍️ *Sin productos*";
  return joinBlocks(
    items.map((item) => {
      const name = item.nombreProducto.trim() || "producto";
      return formatNameQtyLine(name, item.cantidad, item.cantidad != null && dispatchItemAlreadyShowsQty(name, item.cantidad));
    }),
  );
}

type OutboundNotice = {
  telefono: string;
  body: string;
  tipoMensaje: OutboxMessageType;
  destinatarioTipo: "negocio" | "cliente" | "repartidor";
  destinatarioId: number | null;
};

type TimeoutKindConfig = {
  kind: OrderTimeoutKind;
  estado: OrderState;
  reasonCode: "store_quote_timeout" | "final_confirmation_timeout" | "courier_confirmation_timeout" | "product_adjustment_timeout";
  buildReminder(pedido: PedidoFullRecord): OutboundNotice | OutboundNotice[] | null;
  buildCancelNotices(pedido: PedidoFullRecord): OutboundNotice[];
  adminMessage(pedido: PedidoFullRecord): string;
};

const TIMEOUT_CONFIGS: TimeoutKindConfig[] = [
  {
    kind: "store_quote",
    estado: "pendiente_tiendas",
    reasonCode: "store_quote_timeout",
    buildReminder(pedido) {
      if (!pedido.tienda?.telefono) return null;
      return {
        telefono: ensureMxWhatsappIntl(pedido.tienda.telefono),
        body: formatStorePendingReminder({
          pedidoId: pedido.id,
          pedidoTexto: formatPedidoItems(pedido.items),
          catalogo: pedido.tienda?.usaCatalogoFijo === true,
        }),
        tipoMensaje: "cotizacion_tienda",
        destinatarioTipo: "negocio",
        destinatarioId: pedido.tienda.tiendaId,
      };
    },
    buildCancelNotices(pedido) {
      const notices: OutboundNotice[] = [
        {
          telefono: ensureMxWhatsappIntl(pedido.clienteTelefono),
          body: `🧾 *Pedido #${pedido.id}*\n\nSe canceló porque la tienda no respondió a tiempo.\n\n¿Quieres pedir de otro negocio?`,
          tipoMensaje: "notificacion_cliente",
          destinatarioTipo: "cliente",
          destinatarioId: null,
        },
      ];
      if (pedido.tienda?.telefono) {
        notices.push({
          telefono: ensureMxWhatsappIntl(pedido.tienda.telefono),
          body: formatStoreQuoteTimeoutCancel(pedido.id, pedido.tienda?.usaCatalogoFijo === true),
          tipoMensaje: "cotizacion_tienda",
          destinatarioTipo: "negocio",
          destinatarioId: pedido.tienda.tiendaId,
        });
      }
      return notices;
    },
    adminMessage: (pedido) =>
      `Timeout de cotización.\n\nPedido: ${pedido.id}\nLa tienda no respondió en 20 min. Pedido cancelado.`,
  },
  {
    kind: "final_confirmation",
    estado: "confirmado_tiendas",
    reasonCode: "final_confirmation_timeout",
    buildReminder(pedido) {
      return {
        telefono: ensureMxWhatsappIntl(pedido.clienteTelefono),
        body:
          `⏰ *Pedido #${pedido.id}*\n\n` +
          `Está por vencer.\n\n` +
          `Responde *SÍ* en los próximos *5 minutos* para confirmarlo, o se cancelará.`,
        tipoMensaje: "notificacion_cliente",
        destinatarioTipo: "cliente",
        destinatarioId: null,
      };
    },
    buildCancelNotices(pedido) {
      const notices: OutboundNotice[] = [
        {
          telefono: ensureMxWhatsappIntl(pedido.clienteTelefono),
          body: `🧾 *Pedido #${pedido.id}*\n\nSe canceló porque no confirmaste el precio final a tiempo.\n\nCuando quieras, puedes hacer un nuevo pedido.`,
          tipoMensaje: "notificacion_cliente",
          destinatarioTipo: "cliente",
          destinatarioId: null,
        },
      ];
      if (pedido.tienda?.telefono) {
        notices.push({
          telefono: ensureMxWhatsappIntl(pedido.tienda.telefono),
          body: `🏪 *Pedido #${pedido.id}*\n\nSe canceló: no se confirmó el precio a tiempo. Ya no es necesario prepararlo.`,
          tipoMensaje: "cotizacion_tienda",
          destinatarioTipo: "negocio",
          destinatarioId: pedido.tienda.tiendaId,
        });
      }
      return notices;
    },
    adminMessage: (pedido) =>
      `Timeout de confirmación final.\n\nPedido: ${pedido.id}\nNo se confirmó el precio en 10 min. Pedido cancelado.`,
  },
  {
    kind: "courier_confirmation",
    estado: "dispatch_repartidor_pendiente",
    reasonCode: "courier_confirmation_timeout",
    buildReminder(pedido) {
      const couriers = readOfferedCouriers(pedido.metadata);
      if (!couriers.length) return null;
      return couriers.map((courier) => ({
        telefono: ensureMxWhatsappIntl(courier.telefono),
        body: `⏰ *Pedido #${pedido.id}*\n\nTienes *5 minutos* más para aceptarlo, o se cancelará.\n\n*Responde:*\n#CONFIRMO ${pedido.id}`,
        tipoMensaje: "dispatch_repartidor" as const,
        destinatarioTipo: "repartidor" as const,
        destinatarioId: courier.id,
      }));
    },
    buildCancelNotices(pedido) {
      const notices: OutboundNotice[] = [
        {
          telefono: ensureMxWhatsappIntl(pedido.clienteTelefono),
          body:
            `🛵 *Pedido #${pedido.id}*\n\n` +
            `Por ahora no tenemos repartidores disponibles, así que lo cancelamos.\n\n` +
            `En cuanto haya uno libre, puedes volver a pedir.`,
          tipoMensaje: "notificacion_cliente",
          destinatarioTipo: "cliente",
          destinatarioId: null,
        },
      ];
      if (pedido.tienda?.telefono) {
        notices.push({
          telefono: ensureMxWhatsappIntl(pedido.tienda.telefono),
          body: `🏪 *Pedido #${pedido.id}*\n\nSe canceló: no hubo repartidor disponible a tiempo. Ya no es necesario prepararlo.`,
          tipoMensaje: "cotizacion_tienda",
          destinatarioTipo: "negocio",
          destinatarioId: pedido.tienda.tiendaId,
        });
      }
      for (const courier of readOfferedCouriers(pedido.metadata)) {
        notices.push({
          telefono: ensureMxWhatsappIntl(courier.telefono),
          body: formatCourierCancelNotice(pedido.id),
          tipoMensaje: "dispatch_repartidor",
          destinatarioTipo: "repartidor",
          destinatarioId: courier.id,
        });
      }
      return notices;
    },
    adminMessage: (pedido) =>
      `Timeout de repartidor.\n\nPedido: ${pedido.id}\nEnvío ${formatMoney(MANDALO_DELIVERY_FEE)} y servicio ${formatMoney(MANDALO_SERVICE_FEE)}.\nNingún repartidor confirmó en 10 min. Pedido cancelado.`,
  },
  {
    kind: "product_adjustment",
    estado: "ajuste_producto",
    reasonCode: "product_adjustment_timeout",
    buildReminder(pedido) {
      const itemNombre = cleanText(pedido.metadata.product_adjustment_item_nombre) ?? "un producto";
      return {
        telefono: ensureMxWhatsappIntl(pedido.clienteTelefono),
        body: formatProductAdjustmentReminder({
          pedidoId: pedido.id,
          itemNombre,
          mode: pedido.metadata.product_adjustment_mode,
        }),
        tipoMensaje: "notificacion_cliente",
        destinatarioTipo: "cliente",
        destinatarioId: null,
      };
    },
    buildCancelNotices(pedido) {
      const itemNombre = cleanText(pedido.metadata.product_adjustment_item_nombre) ?? "un producto";
      const notices: OutboundNotice[] = [
        {
          telefono: ensureMxWhatsappIntl(pedido.clienteTelefono),
          body: `🧾 *Pedido #${pedido.id}*\n\nSe canceló: no respondiste a tiempo sobre *"${itemNombre}"*.\n\nCuando quieras, puedes hacer un nuevo pedido.`,
          tipoMensaje: "notificacion_cliente",
          destinatarioTipo: "cliente",
          destinatarioId: null,
        },
      ];
      if (pedido.tienda?.telefono) {
        notices.push({
          telefono: ensureMxWhatsappIntl(pedido.tienda.telefono),
          body: `🏪 *Pedido #${pedido.id}*\n\nSe canceló: no hubo respuesta a tiempo sobre "${itemNombre}". Ya no es necesario prepararlo.`,
          tipoMensaje: "cotizacion_tienda",
          destinatarioTipo: "negocio",
          destinatarioId: pedido.tienda.tiendaId,
        });
      }
      return notices;
    },
    adminMessage: (pedido) =>
      `Timeout de ajuste de producto.\n\nPedido: ${pedido.id}\nNo hubo decisión en 10 min. Pedido cancelado.`,
  },
];

// El deadline/recordatorio vive en metadata_json (no en columnas fijas, ver
// CLAUDE.md Sección 4 nota de implementación), así que se filtra por el path
// jsonb con `->>` — mismo patrón que ya usaba el courierTimeoutWorker anterior.
async function findExpiredPedidoIds(config: TimeoutKindConfig, nowIso: string, limit: number): Promise<number[]> {
  const supabase = getSupabaseAdmin();
  const { deadlineAt } = orderTimeoutFieldNames(config.kind);
  const { data, error } = await supabase
    .from("pedidos")
    .select("id")
    .eq("estado", config.estado)
    .lte(`metadata_json->>${deadlineAt}`, nowIso)
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((row) => Number((row as { id: unknown }).id));
}

async function findDueReminderPedidoIds(config: TimeoutKindConfig, nowIso: string, limit: number): Promise<number[]> {
  const supabase = getSupabaseAdmin();
  const { deadlineAt, reminderAt, remindedAt } = orderTimeoutFieldNames(config.kind);
  const { data, error } = await supabase
    .from("pedidos")
    .select("id")
    .eq("estado", config.estado)
    .lte(`metadata_json->>${reminderAt}`, nowIso)
    .gt(`metadata_json->>${deadlineAt}`, nowIso)
    .is(`metadata_json->>${remindedAt}`, null)
    .limit(limit);
  if (error) throw error;
  return (data ?? []).map((row) => Number((row as { id: unknown }).id));
}

function noticeTag(base: string, notice: OutboundNotice): string {
  if (notice.destinatarioTipo === "cliente") return base;
  const phone = notice.telefono.replace(/\D/g, "").slice(-10) || "sin-telefono";
  return `${base}:${notice.destinatarioTipo}:${phone}`;
}

async function sendNotice(pedidoId: number, kind: OrderTimeoutKind, tag: string, notice: OutboundNotice): Promise<void> {
  await outboxRepository.enqueueOutboundMessage({
    pedidoId,
    tipoMensaje: notice.tipoMensaje,
    destinatarioTipo: notice.destinatarioTipo,
    destinatarioId: notice.destinatarioId,
    telefonoDestino: notice.telefono,
    payload: { body: notice.body },
    idempotencyKey: `pedido:${pedidoId}:${kind}:${tag}:v1`,
  });
}

export type OrderTimeoutWorkerRunSummary = {
  remindersSent: number;
  cancelled: number;
  inactiveCancelled: number;
  buildingNudges: number;
  outboxClaimed: number;
  failed: number;
};

function plainMetadata(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return value as Record<string, unknown>;
}

function snapshotOf(metadata: Record<string, unknown>): Record<string, unknown> {
  return plainMetadata(metadata.capture_snapshot);
}

async function customerChat(phone: string): Promise<Array<{ texto: string; estado: string }>> {
  const telefono = String(phone ?? "").trim();
  if (!telefono) return [];
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("clientes").select("metadata_json").eq("telefono", telefono).maybeSingle();
  if (error) throw error;
  const metadata = plainMetadata((data as { metadata_json?: unknown } | null)?.metadata_json);
  const history = Array.isArray(metadata.chat_history) ? metadata.chat_history : [];
  return history
    .map((item) => {
      const row = plainMetadata(item);
      return { texto: String(row.texto ?? ""), estado: String(row.estado ?? "") };
    })
    .filter((item) => item.texto);
}

async function reserveBuildingNudge(pedidoId: number, nowIso: string): Promise<boolean> {
  const supabase = getSupabaseAdmin();
  const { data: current, error: readError } = await supabase
    .from("pedidos")
    .select("id, estado, metadata_json, updated_at")
    .eq("id", pedidoId)
    .maybeSingle();
  if (readError) throw readError;
  if (!current) return false;
  if (String((current as { estado?: unknown }).estado ?? "") !== "seleccion_productos") return false;
  const metadata = plainMetadata((current as { metadata_json?: unknown }).metadata_json);
  const snapshot = snapshotOf(metadata);
  if (typeof snapshot.nudgedAt === "string" && snapshot.nudgedAt) return false;
  if (typeof snapshot.lastCustomerAt !== "string") {
    const updatedAt = (current as { updated_at?: unknown }).updated_at;
    if (updatedAt != null) snapshot.lastCustomerAt = String(updatedAt);
  }
  snapshot.nudgedAt = nowIso;
  metadata.capture_snapshot = snapshot;
  const { data, error } = await supabase
    .from("pedidos")
    .update({ metadata_json: metadata })
    .eq("id", pedidoId)
    .eq("estado", "seleccion_productos")
    .is("metadata_json->capture_snapshot->>nudgedAt", null)
    .select("id")
    .maybeSingle();
  if (error) throw error;
  return Boolean(data && (data as { id?: unknown }).id != null);
}

export function createOrderTimeoutWorker() {
  const transitionService = createStateTransitionService();

  async function processReminders(
    config: TimeoutKindConfig,
    nowIso: string,
    limit: number,
    summary: OrderTimeoutWorkerRunSummary,
  ): Promise<void> {
    const { remindedAt } = orderTimeoutFieldNames(config.kind);
    const ids = await findDueReminderPedidoIds(config, nowIso, limit);

    for (const pedidoId of ids) {
      try {
        const pedido = await getPedidoById(pedidoId);
        if (!pedido || pedido.estado !== config.estado) continue;

        const reminder = config.buildReminder(pedido);
        const reminders = reminder == null ? [] : Array.isArray(reminder) ? reminder : [reminder];
        for (const notice of reminders) {
          await sendNotice(pedidoId, config.kind, noticeTag("reminder", notice), notice);
        }

        await setPedidoEstado({ pedidoId, estado: pedido.estado, metadataPatch: { [remindedAt]: nowIso } });
        summary.remindersSent += 1;
      } catch (e: unknown) {
        summary.failed += 1;
        console.error("[orderTimeoutWorker] fallo al mandar recordatorio", {
          pedidoId,
          kind: config.kind,
          message: errorMessage(e),
        });
      }
    }
  }

  async function activeMenuStores(): Promise<NicheSource[] | undefined> {
    try {
      const { data, error } = await getSupabaseAdmin().from("tiendas").select("categoria").eq("activa", true).limit(500);
      if (error) throw error;
      return (data ?? []).map((row) => ({
        categoria: (row as { categoria?: unknown }).categoria == null ? null : String((row as { categoria?: unknown }).categoria),
      }));
    } catch (e: unknown) {
      console.error("[orderTimeoutWorker] no pude leer las categorías activas; el menú sale completo", {
        message: errorMessage(e),
      });
      return undefined;
    }
  }

  async function processExpirations(
    config: TimeoutKindConfig,
    nowIso: string,
    limit: number,
    summary: OrderTimeoutWorkerRunSummary,
    menuStores: NicheSource[] | undefined,
  ): Promise<void> {
    const ids = await findExpiredPedidoIds(config, nowIso, limit);

    for (const pedidoId of ids) {
      try {
        const pedido = await getPedidoById(pedidoId);
        if (!pedido || pedido.estado !== config.estado) continue;
        if (config.kind === "final_confirmation" && !priceConfirmTimeoutApplies(pedido.metadata)) continue;

        for (const notice of config.buildCancelNotices(pedido)) {
          const outbound =
            notice.destinatarioTipo === "cliente" ? { ...notice, body: withCategoryMenu(notice.body, menuStores) } : notice;
          await sendNotice(pedidoId, config.kind, noticeTag("cancel", notice), outbound);
          if (outbound.destinatarioTipo === "cliente") {
            await resetCustomerToCategoryMenu(pedido.clienteTelefono, outbound.body).catch((resetError: unknown) => {
              console.error("[orderTimeoutWorker] no se pudo reiniciar la fase tras cancelar", {
                pedidoId,
                message: errorMessage(resetError),
              });
            });
          }
        }

        await transitionService.handleOrderTimeoutExpired({
          pedidoId,
          fromState: config.estado,
          reasonCode: config.reasonCode,
          adminMessage: config.adminMessage(pedido),
          customerPhone: pedido.clienteTelefono,
        });
        summary.cancelled += 1;
      } catch (e: unknown) {
        summary.failed += 1;
        console.error("[orderTimeoutWorker] fallo al cancelar por timeout", {
          pedidoId,
          kind: config.kind,
          message: errorMessage(e),
        });
      }
    }
  }

  async function processInactiveBuilding(nowMs: number, limit: number, summary: OrderTimeoutWorkerRunSummary): Promise<void> {
    const supabase = getSupabaseAdmin();
    const cutoff = new Date(nowMs - INACTIVE_AFTER_MS).toISOString();
    const { data, error } = await supabase
      .from("pedidos")
      .select("id, estado, updated_at, created_at, cliente_telefono, metadata_json")
      .in("estado", [...BUILDING_ORDER_STATES])
      .or(
        `updated_at.lte.${cutoff},and(updated_at.is.null,created_at.lte.${cutoff}),metadata_json->capture_snapshot->>lastCustomerAt.lte.${cutoff}`,
      )
      .limit(limit);
    if (error) throw error;

    for (const row of data ?? []) {
      const pedidoId = Number((row as { id?: unknown }).id);
      try {
        const { data: fresh, error: readError } = await supabase
          .from("pedidos")
          .select("id, estado, updated_at, created_at, cliente_telefono, metadata_json")
          .eq("id", pedidoId)
          .maybeSingle();
        if (readError) throw readError;
        if (!fresh) continue;
        const estado = String((fresh as { estado?: unknown }).estado ?? "");
        const updatedAt = (fresh as { updated_at?: unknown }).updated_at == null ? null : String((fresh as { updated_at?: unknown }).updated_at);
        const createdAt = (fresh as { created_at?: unknown }).created_at == null ? null : String((fresh as { created_at?: unknown }).created_at);
        const freshMeta = plainMetadata((fresh as { metadata_json?: unknown }).metadata_json);
        const lastCustomerAt = snapshotOf(freshMeta).lastCustomerAt;
        const activityAt = typeof lastCustomerAt === "string" ? lastCustomerAt : updatedAt ?? createdAt;
        const phone = String((fresh as { cliente_telefono?: unknown }).cliente_telefono ?? "");
        if (!shouldCancelBuildingForInactivity(estado, buildingIdleMs(activityAt, nowMs))) continue;
        const cancelled = await cancelPedidoInactivo({
          pedidoId,
          fromState: estado as PedidoFullRecord["estado"],
          customerPhone: phone,
        });
        if (cancelled) summary.inactiveCancelled += 1;
      } catch (e: unknown) {
        summary.failed += 1;
        console.error("[orderTimeoutWorker] fallo al cancelar pedido inactivo", {
          pedidoId,
          message: errorMessage(e),
        });
      }
    }
  }

  async function processBuildingNudges(nowMs: number, limit: number, summary: OrderTimeoutWorkerRunSummary): Promise<void> {
    if (!buildingNudgeEnabled()) return;
    const supabase = getSupabaseAdmin();
    const now = new Date(nowMs);
    const nowIso = now.toISOString();
    const cutoff = new Date(nowMs - BUILDING_NUDGE_AFTER_MS).toISOString();
    const mandaloOpen = checkMandaloSchedule(now).withinSchedule;
    const { data, error } = await supabase
      .from("pedidos")
      .select("id")
      .eq("estado", "seleccion_productos")
      .or(`updated_at.lte.${cutoff},metadata_json->capture_snapshot->>lastCustomerAt.lte.${cutoff}`)
      .limit(limit);
    if (error) throw error;

    for (const row of data ?? []) {
      const pedidoId = Number((row as { id?: unknown }).id);
      try {
        const { data: fresh, error: readError } = await supabase
          .from("pedidos")
          .select("id, estado, updated_at, cliente_telefono, metadata_json")
          .eq("id", pedidoId)
          .maybeSingle();
        if (readError) throw readError;
        if (!fresh) continue;
        const estado = String((fresh as { estado?: unknown }).estado ?? "");
        const metadata = plainMetadata((fresh as { metadata_json?: unknown }).metadata_json);
        const snapshot = snapshotOf(metadata);
        const nudgedAt = typeof snapshot.nudgedAt === "string" ? snapshot.nudgedAt : null;
        const updatedAt = (fresh as { updated_at?: unknown }).updated_at == null ? null : String((fresh as { updated_at?: unknown }).updated_at);
        const activityAt = typeof snapshot.lastCustomerAt === "string" ? snapshot.lastCustomerAt : updatedAt;
        const phone = String((fresh as { cliente_telefono?: unknown }).cliente_telefono ?? "");
        const chat = await customerChat(phone);
        const lastBot = [...chat].reverse().find((item) => item.estado === "bot")?.texto ?? "";
        const customerSaidStop = chat.some((item) => item.estado === "cliente" && isCancelIntent(item.texto));
        const full = await getPedidoById(pedidoId);
        const storeOpen = full?.tienda
          ? checkTiendaSchedule({
              horaApertura: full.tienda.horaApertura,
              horaCierre: full.tienda.horaCierre,
              diasCerrado: full.tienda.diasCerrado,
              horarioPorDia: full.tienda.horarioPorDia,
              now,
            }).withinSchedule
          : null;
        if (
          !shouldSendBuildingNudge({
            enabled: true,
            estado,
            idleMs: buildingIdleMs(activityAt, nowMs),
            nudgedAt,
            withinMandaloHours: mandaloOpen,
            storeOpen,
            lastBotText: lastBot,
            customerSaidStop,
          })
        ) {
          continue;
        }
        const reserved = await reserveBuildingNudge(pedidoId, nowIso);
        if (!reserved) continue;
        await outboxRepository.enqueueOutboundMessage({
          pedidoId,
          tipoMensaje: "notificacion_cliente",
          destinatarioTipo: "cliente",
          destinatarioId: null,
          telefonoDestino: ensureMxWhatsappIntl(phone),
          payload: { body: BUILDING_NUDGE_TEXT },
          idempotencyKey: `pedido:${pedidoId}:building_nudge:v1`,
        });
        summary.buildingNudges += 1;
      } catch (e: unknown) {
        summary.failed += 1;
        console.error("[orderTimeoutWorker] fallo al reservar el recordatorio", {
          pedidoId,
          message: errorMessage(e),
        });
      }
    }
  }

  async function retryOutbox(summary: OrderTimeoutWorkerRunSummary): Promise<void> {
    try {
      const batch = await processAdminOutboxBatch();
      summary.outboxClaimed = batch.totalClaimed;
    } catch (e: unknown) {
      summary.failed += 1;
      console.error("[orderTimeoutWorker] fallo al reintentar el outbox", { message: errorMessage(e) });
    }
  }

  return {
    async run(params?: { limit?: number; nowMs?: number }): Promise<OrderTimeoutWorkerRunSummary> {
      const limit = params?.limit ?? 25;
      const nowMs = params?.nowMs ?? Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const summary: OrderTimeoutWorkerRunSummary = {
        remindersSent: 0,
        cancelled: 0,
        inactiveCancelled: 0,
        buildingNudges: 0,
        outboxClaimed: 0,
        failed: 0,
      };

      const menuStores = await activeMenuStores();
      for (const config of TIMEOUT_CONFIGS) {
        await processReminders(config, nowIso, limit, summary);
        await processExpirations(config, nowIso, limit, summary, menuStores);
      }

      await processBuildingNudges(nowMs, limit, summary);
      await processInactiveBuilding(nowMs, limit, summary);
      await retryOutbox(summary);

      return summary;
    },
  };
}

