/**
 * Fusiona clientes duplicados 52 + 10 dígitos y 521 + 10 dígitos.
 *
 * La app guardaba 5233… y WhatsApp 52133…. Son la misma persona. Este script
 * copia el chat del renglón viejo al 521 y borra el 52, y reescribe
 * pedidos.cliente_telefono que todavía apunten al 52.
 *
 * NO se corre en el deploy ni en las pruebas. Por defecto no abre Supabase
 * y no escribe nada.
 *
 *   MANDALO_MERGE_CUSTOMER_PHONES=yes npx tsx scripts/merge-customer-phones.ts --apply
 */
import { pathToFileURL } from "node:url";

import { canonicalCustomerPhone, phoneVariants } from "../src/lib/app/phone";

export function customerMergeAllowed(argv: string[], flag = process.env.MANDALO_MERGE_CUSTOMER_PHONES): boolean {
  return argv.includes("--apply") && flag === "yes";
}

type ClienteRow = {
  telefono?: string;
  nombre?: string | null;
  direccion_entrega?: string | null;
  metadata_json?: { chat_history?: unknown[] } | null;
};

function historyOf(row: ClienteRow): unknown[] {
  const history = row.metadata_json?.chat_history;
  return Array.isArray(history) ? history : [];
}

async function main(): Promise<void> {
  if (!customerMergeAllowed(process.argv)) {
    console.log(
      "Fusión de teléfonos no ejecutada. No se leyó ni se escribió Supabase. Para correrla: MANDALO_MERGE_CUSTOMER_PHONES=yes npx tsx scripts/merge-customer-phones.ts --apply",
    );
    return;
  }

  const { getSupabaseAdmin } = await import("../src/lib/supabaseAdmin");
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from("clientes").select("telefono, nombre, direccion_entrega, metadata_json");
  if (error) throw error;
  const rows = (data ?? []) as ClienteRow[];
  const byPhone = new Map(rows.map((row) => [String(row.telefono ?? ""), row]));
  let merged = 0;

  for (const row of rows) {
    const legacy = String(row.telefono ?? "");
    const canonical = canonicalCustomerPhone(legacy);
    if (!canonical || canonical === legacy || !legacy.startsWith("52") || legacy.startsWith("521")) continue;
    const keeper = byPhone.get(canonical);
    const chat = [...historyOf(keeper ?? {}), ...historyOf(row)].slice(-30);
    const metadata = {
      ...(keeper?.metadata_json ?? {}),
      ...(row.metadata_json ?? {}),
      chat_history: chat,
    };
    const nombre = keeper?.nombre || row.nombre || null;
    const direccion = keeper?.direccion_entrega || row.direccion_entrega || null;
    const saved = await supabase.from("clientes").upsert(
      { telefono: canonical, nombre, direccion_entrega: direccion, metadata_json: metadata },
      { onConflict: "telefono" },
    );
    if (saved.error) throw saved.error;
    const moved = await supabase.from("pedidos").update({ cliente_telefono: canonical }).eq("cliente_telefono", legacy);
    if (moved.error) throw moved.error;
    const removed = await supabase.from("clientes").delete().eq("telefono", legacy);
    if (removed.error) throw removed.error;
    merged += 1;
    console.log(`fusionado ${legacy} -> ${canonical} (variantes ${phoneVariants(legacy).join(", ")})`);
  }

  console.log(`Listo. Renglones fusionados: ${merged}.`);
}

const entry = process.argv[1] ? pathToFileURL(process.argv[1]).href : "";
if (entry && import.meta.url === entry) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
