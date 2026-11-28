/**
 * Backfill OPCIONAL y PARCIAL desde conversaciones_archivo.
 *
 * No recupera productos ni totales: el archivo solo tiene el chat y los
 * agent_turn. La fila viva de pedidos ya no existe. Sirve para no perder
 * el id, el teléfono, la fecha y el motivo.
 *
 * NO se corre en el deploy ni en las pruebas. Por defecto no abre Supabase
 * y no escribe nada.
 *
 * Víctor, después de aplicar supabase/migrations/20261128_pedidos_historial.sql:
 *   MANDALO_BACKFILL_HISTORIAL=yes npx tsx scripts/backfill-pedidos-historial.ts --apply
 *
 * Sin esas dos señales el script sale sin tocar la base.
 */
import { getSupabaseAdmin } from "../src/lib/supabaseAdmin";

type ArchiveRow = {
  id?: number;
  telefono?: string | null;
  pedido_id?: number | null;
  payload?: { cierre?: { motivo?: string } } | null;
  created_at?: string | null;
};

function motivoOf(payload: ArchiveRow["payload"]): string | null {
  const motivo = payload?.cierre?.motivo;
  return typeof motivo === "string" && motivo.trim() ? motivo.trim() : null;
}

async function main(): Promise<void> {
  const apply = process.argv.includes("--apply") && process.env.MANDALO_BACKFILL_HISTORIAL === "yes";
  if (!apply) {
    console.log(
      "Backfill no ejecutado. No se leyó ni se escribió Supabase. Para correrlo después de la migración: MANDALO_BACKFILL_HISTORIAL=yes npx tsx scripts/backfill-pedidos-historial.ts --apply",
    );
    return;
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase
    .from("conversaciones_archivo")
    .select("id, telefono, pedido_id, payload, created_at")
    .not("pedido_id", "is", null)
    .order("created_at", { ascending: true })
    .limit(2000);
  if (error) throw error;

  let written = 0;
  let skipped = 0;
  for (const row of (data ?? []) as ArchiveRow[]) {
    const pedidoId = Number(row.pedido_id);
    if (!Number.isInteger(pedidoId) || pedidoId <= 0) {
      skipped += 1;
      continue;
    }
    const motivo = motivoOf(row.payload);
    const { error: upsertError } = await supabase.from("pedidos_historial").upsert(
      {
        pedido_id: pedidoId,
        cliente_telefono: row.telefono ?? null,
        estado_final: motivo ?? "archivado",
        motivo,
        origen: "conversaciones_archivo",
        pedido: {
          id: pedidoId,
          origen: "conversaciones_archivo",
          nota: "Copia parcial. La fila de pedidos ya se había borrado; aquí solo hay teléfono, fecha y motivo.",
          archivo_id: row.id ?? null,
          created_at: row.created_at ?? null,
        },
        pedido_tiendas: [],
        archivado_at: row.created_at ?? new Date().toISOString(),
      },
      { onConflict: "pedido_id", ignoreDuplicates: true },
    );
    if (upsertError) throw upsertError;
    written += 1;
  }
  console.log(`Backfill listo. Filas revisadas: ${written}. Sin pedido_id: ${skipped}.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
