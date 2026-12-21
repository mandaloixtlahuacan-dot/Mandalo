import { listAppCategories } from "@/lib/app/catalog";
import { appJson, catchAppError } from "@/lib/app/routeKit";
import { getSupabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const categorias = await listAppCategories(getSupabaseAdmin());
    const response = appJson({ ok: true, categorias });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  } catch (error: unknown) {
    return catchAppError(error);
  }
}
