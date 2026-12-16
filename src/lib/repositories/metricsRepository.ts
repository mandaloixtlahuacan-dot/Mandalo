import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

// Contadores agregados para el reporte semanal al admin (brief sección 5).
// Deliberadamente NO guarda nada de un pedido individual (ni cliente, ni
// tienda, ni productos) — solo suma un número. Ver
// supabase/migrations/20260812_metricas_semanales.sql para el porqué de esta
// tabla frente a la regla de retención de CLAUDE.md Sección 4.

export type MetricKey = "pedidos_entregados" | "pedidos_cancelados" | "ingresos_entregados";

// Best-effort a propósito: un fallo al incrementar una métrica nunca debe
// tumbar el cierre real de un pedido (entrega/cancelación). El llamador ya
// envuelve esto en su propio try/catch de logging.
export async function incrementMetric(clave: MetricKey, delta: number = 1): Promise<void> {
  const supabase = getSupabaseAdmin();
  const { error } = await supabase.rpc("increment_metrica", { p_clave: clave, p_delta: delta });
  if (error) throw error;
}

export type WeeklyMetricsSnapshot = Record<string, number>;

function snapshotFromRows(rows: Array<{ clave?: unknown; valor?: unknown }> | null): WeeklyMetricsSnapshot {
  const snapshot: WeeklyMetricsSnapshot = {};
  for (const row of rows ?? []) {
    const clave = String(row.clave ?? "");
    if (!clave) continue;
    snapshot[clave] = Number(row.valor ?? 0);
  }
  return snapshot;
}

// Lectura sola. El reset vive aparte para no borrar la semana si el reporte no sale.
export async function readWeeklyMetrics(): Promise<WeeklyMetricsSnapshot> {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("metricas_semanales").select("clave, valor");
  if (error) throw error;
  return snapshotFromRows(data as Array<{ clave?: unknown; valor?: unknown }> | null);
}

// Resta lo ya reportado. Un incremento que llegó mientras se enviaba el reporte se queda.
export async function consumeWeeklyMetrics(reported: WeeklyMetricsSnapshot): Promise<void> {
  const supabase = getSupabaseAdmin();
  for (const [clave, reportedValue] of Object.entries(reported)) {
    if (!clave) continue;
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const current = await supabase.from("metricas_semanales").select("valor").eq("clave", clave).maybeSingle();
      if (current.error) throw current.error;
      if (!current.data) break;
      const now = Number(current.data.valor ?? 0);
      const next = Math.max(0, now - Number(reportedValue ?? 0));
      const updated = await supabase
        .from("metricas_semanales")
        .update({ valor: next, updated_at: new Date().toISOString() })
        .eq("clave", clave)
        .eq("valor", now)
        .select("clave");
      if (updated.error) throw updated.error;
      if ((updated.data ?? []).length > 0 || next === now) break;
    }
  }
}

// El RPC `read_and_reset_metricas` choca el nombre de la columna `valor` con
// el parámetro de salida y falla cada lunes. El worker ya no lo usa.
export async function readAndResetWeeklyMetrics(): Promise<WeeklyMetricsSnapshot> {
  const snapshot = await readWeeklyMetrics();
  await consumeWeeklyMetrics(snapshot);
  return snapshot;
}
