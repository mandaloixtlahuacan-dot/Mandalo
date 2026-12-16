import * as metricsRepository from "@/lib/repositories/metricsRepository";
import * as outboxRepository from "@/lib/repositories/outboxRepository";

// Reporte semanal al admin (brief sección 5): "notificación semanal... con
// contexto del negocio (cantidad de pedidos, etc.)". Corre vía pg_cron, no
// como reacción a un evento — ver supabase/migrations/20260812_metricas_semanales.sql.
//
// Las métricas se restan solo después de encolar el reporte. El RPC
// `read_and_reset_metricas` no se usa: en PL/pgSQL `valor` es a la vez columna
// y parámetro de salida, y el UPDATE revienta con "column reference valor is ambiguous".

function formatMoney(value: number): string {
  return `$${value.toLocaleString("es-MX", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export function buildReportBody(snapshot: metricsRepository.WeeklyMetricsSnapshot): string {
  const entregados = Math.round(snapshot.pedidos_entregados ?? 0);
  const cancelados = Math.round(snapshot.pedidos_cancelados ?? 0);
  const ingresos = snapshot.ingresos_entregados ?? 0;
  const totalPedidos = entregados + cancelados;

  return (
    `Reporte semanal Mándalo\n\n` +
    `Pedidos entregados: ${entregados}\n` +
    `Pedidos cancelados: ${cancelados}\n` +
    `Total de pedidos: ${totalPedidos}\n` +
    `Ingresos de pedidos entregados: ${formatMoney(ingresos)}`
  );
}

export function weeklyReportIdempotencyKey(now = new Date()): string {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return `reporte_semanal:${date}`;
}

export type WeeklyReportRunResult = { sent: boolean; snapshot: metricsRepository.WeeklyMetricsSnapshot };

type WeeklyReportDeps = {
  readMetrics: () => Promise<metricsRepository.WeeklyMetricsSnapshot>;
  enqueueReport: (body: string, idempotencyKey: string) => Promise<boolean>;
  consumeMetrics: (snapshot: metricsRepository.WeeklyMetricsSnapshot) => Promise<void>;
  now: () => Date;
};

async function enqueueWeeklyReport(body: string, idempotencyKey: string): Promise<boolean> {
  return outboxRepository.enqueueAdminNotification({
    pedidoId: null,
    tipo: "reporte_semanal",
    contenido: body,
    idempotencyKey,
  });
}

export function createWeeklyReportWorker(deps?: Partial<WeeklyReportDeps>) {
  const readMetrics = deps?.readMetrics ?? metricsRepository.readWeeklyMetrics;
  const enqueueReport = deps?.enqueueReport ?? enqueueWeeklyReport;
  const consumeMetrics = deps?.consumeMetrics ?? metricsRepository.consumeWeeklyMetrics;
  const now = deps?.now ?? (() => new Date());
  return {
    async run(): Promise<WeeklyReportRunResult> {
      const snapshot = await readMetrics();
      const queued = await enqueueReport(buildReportBody(snapshot), weeklyReportIdempotencyKey(now()));
      if (!queued) {
        throw new Error("El reporte semanal no se encoló. Las métricas se quedan.");
      }
      await consumeMetrics(snapshot);
      return { sent: true, snapshot };
    },
  };
}
