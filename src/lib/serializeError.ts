/** Un error de Supabase es un objeto plano. `String(error)` sale como `[object Object]`. */
export function serializeUnknownError(error: unknown): string {
  if (error instanceof Error) return error.message || error.name;
  if (error && typeof error === "object") {
    const row = error as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown };
    const parts = [
      row.code != null && String(row.code) !== "" ? `code=${String(row.code)}` : null,
      row.message != null && String(row.message) !== "" ? `message=${String(row.message)}` : null,
      row.details != null && String(row.details) !== "" ? `details=${String(row.details)}` : null,
      row.hint != null && String(row.hint) !== "" ? `hint=${String(row.hint)}` : null,
    ].filter((part): part is string => Boolean(part));
    if (parts.length) return parts.join(" | ");
    try {
      return JSON.stringify(error);
    } catch {
      return "error-no-serializable";
    }
  }
  const text = String(error);
  return text === "[object Object]" ? "error-no-serializable" : text;
}
