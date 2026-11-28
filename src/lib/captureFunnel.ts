import type { PedidoSnapshot } from "@/lib/services/captureEngine";

/**
 * Paso del cliente dentro del armado. Vive en metadata_json.capture_snapshot
 * para medir el embudo. No cambia mensajes ni estados.
 */
export function deriveCaptureStep(estado: string, snapshot: PedidoSnapshot): string {
  if (estado === "confirmacion_cliente") return "confirmacion";
  if (estado === "esperando_apertura_tienda") return "programado";
  if (estado !== "seleccion_productos") return estado || "otro";
  const flags = snapshot.flags ?? {};
  if (flags.awaitingProductConfirm) return "lista_productos";
  if (
    flags.productosConfirmados === true &&
    snapshot.latitud == null &&
    !String(snapshot.addressText ?? "").trim()
  ) {
    return "ubicacion";
  }
  if (snapshot.pendingAsk) return "pregunta_producto";
  if (snapshot.businessId == null) return "elige_tienda";
  const items = Array.isArray(snapshot.items) ? snapshot.items : [];
  if (!items.length) return "productos";
  return "armando";
}

/** Sella step, stepAt, reprompts y conserva el recordatorio ya enviado. */
export function stampCaptureSnapshot(params: {
  previous: Record<string, unknown> | null | undefined;
  next: Record<string, unknown>;
  estado: string;
  nowIso: string;
}): Record<string, unknown> {
  const previous = params.previous ?? {};
  const next: Record<string, unknown> = { ...params.next };
  const step = deriveCaptureStep(params.estado, next as PedidoSnapshot);
  const prevStep = typeof previous.step === "string" ? previous.step : null;
  const same = prevStep === step && typeof previous.stepAt === "string";
  next.step = step;
  next.stepAt = same ? previous.stepAt : params.nowIso;
  const prior = Number(previous.reprompts ?? 0);
  next.reprompts = same ? (Number.isFinite(prior) ? prior : 0) + 1 : 0;
  if (typeof previous.nudgedAt === "string" && previous.nudgedAt) next.nudgedAt = previous.nudgedAt;
  next.lastCustomerAt = params.nowIso;
  return next;
}
