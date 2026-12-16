import { createHash } from "node:crypto";

import { getAdminPhone } from "@/lib/repositories/configRepository";
import { enqueueAdminNotification } from "@/lib/repositories/outboxRepository";
import { getPedidoById } from "@/lib/repositories/pedidoRepositoryV2";
import { ensureMxWhatsappIntl } from "@/lib/roles";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export type CustomerNoteRelay = {
  pedidoId: number;
  tipo: string;
  destinatarioTipo: "admin" | "repartidor";
  destinatarioId: number | null;
  telefono: string;
  contenido: string;
  idempotencyKey: string;
};

function statusLabel(estado: string): string {
  if (estado === "pendiente_tiendas" || estado === "esperando_apertura_tienda") return "con la tienda";
  if (estado === "dispatch_repartidor_pendiente") return "buscando repartidor";
  if (estado === "repartidor_asignado") return "repartidor asignado";
  if (estado === "recogiendo") return "recogiendo en la tienda";
  if (estado === "en_camino_cliente") return "en camino";
  return estado || "en curso";
}

export function noteIdempotencyKey(pedidoId: number, role: string, message: string): string {
  const hash = createHash("sha256").update(message.replace(/\s+/g, " ").trim()).digest("hex").slice(0, 20);
  return `nota-cliente:${pedidoId}:${role}:${hash}`;
}

export function planCustomerNoteRelays(params: {
  pedidoId: number;
  message: string;
  estado: string;
  adminPhone: string | null;
  courier: { id: number | null; telefono: string; nombre: string | null } | null;
}): CustomerNoteRelay[] {
  const said = params.message.replace(/\s+/g, " ").trim();
  if (!said) return [];
  const estado = statusLabel(params.estado);
  const relays: CustomerNoteRelay[] = [];
  if (params.adminPhone) {
    relays.push({
      pedidoId: params.pedidoId,
      tipo: "nota_cliente",
      destinatarioTipo: "admin",
      destinatarioId: null,
      telefono: params.adminPhone,
      contenido: `Nota del cliente\n\nPedido #${params.pedidoId}\nEstado: ${estado}\n\nDijo: ${said}`,
      idempotencyKey: noteIdempotencyKey(params.pedidoId, "admin", said),
    });
  }
  if (params.courier?.telefono) {
    relays.push({
      pedidoId: params.pedidoId,
      tipo: "nota_cliente",
      destinatarioTipo: "repartidor",
      destinatarioId: params.courier.id,
      telefono: params.courier.telefono,
      contenido: `Nota del cliente, pedido #${params.pedidoId}\n\nDijo: ${said}\n\nSi cambia la entrega, avísale al equipo.`,
      idempotencyKey: noteIdempotencyKey(params.pedidoId, "repartidor", said),
    });
  }
  return relays;
}

async function assignedCourier(pedidoId: number): Promise<{ id: number | null; telefono: string; nombre: string | null } | null> {
  const pedido = await getPedidoById(pedidoId);
  if (!pedido) return null;
  const metadata = pedido.metadata ?? {};
  const courierId = pedido.repartidorId;
  if (courierId) {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.from("repartidores").select("id, nombre, telefono").eq("id", courierId).maybeSingle();
    if (!error && data?.telefono) {
      return {
        id: courierId,
        telefono: ensureMxWhatsappIntl(String(data.telefono)),
        nombre: data.nombre == null ? null : String(data.nombre),
      };
    }
  }
  const phone = metadata.current_courier_phone;
  if (!phone) return null;
  return {
    id: courierId,
    telefono: ensureMxWhatsappIntl(String(phone)),
    nombre: metadata.current_courier_name == null ? null : String(metadata.current_courier_name),
  };
}

/** Encola la nota por el outbox que ya existe. La misma frase no se manda dos veces. */
export async function relayInProgressCustomerNote(params: {
  pedidoId: number;
  message: string;
  estado: string;
}): Promise<number> {
  const [adminPhone, courier] = await Promise.all([
    getAdminPhone().catch(() => null),
    assignedCourier(params.pedidoId).catch(() => null),
  ]);
  const relays = planCustomerNoteRelays({ ...params, adminPhone, courier });
  let queued = 0;
  for (const relay of relays) {
    const ok = await enqueueAdminNotification({
      pedidoId: relay.pedidoId,
      tipo: relay.tipo,
      contenido: relay.contenido,
      destinatarioTipo: relay.destinatarioTipo,
      destinatarioId: relay.destinatarioId,
      destinatarioTelefono: relay.telefono,
      idempotencyKey: relay.idempotencyKey,
    });
    if (ok) queued += 1;
  }
  return queued;
}
