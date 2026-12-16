import { ensureMxWhatsappIntl, normalizePhone } from "@/lib/roles";

/**
 * Identidad del cliente, igual en la app y en WhatsApp: 521 + 10 dígitos.
 * Antes la app guardaba 52 + 10 y el chat de WhatsApp quedaba en otro renglón.
 */
export function canonicalCustomerPhone(raw: string): string {
  const digits = normalizePhone(raw);
  if (!digits) return "";
  const intl = ensureMxWhatsappIntl(digits);
  return intl || digits;
}

export function parseAppPhone(raw: string): string | null {
  const canonical = canonicalCustomerPhone(raw);
  if (canonical.length === 13 && canonical.startsWith("521")) return canonical;
  return null;
}

export function phoneVariants(raw: string): string[] {
  const sid = normalizePhone(raw);
  const last10 = sid.length > 10 ? sid.slice(-10) : sid;
  return Array.from(new Set([sid, last10, `52${last10}`, `521${last10}`].filter((item) => item.length > 0)));
}

export function samePhone(left: string, right: string): boolean {
  const a = normalizePhone(left);
  const b = normalizePhone(right);
  if (!a || !b) return false;
  if (a === b) return true;
  const a10 = a.length > 10 ? a.slice(-10) : a;
  const b10 = b.length > 10 ? b.slice(-10) : b;
  return a10.length === 10 && a10 === b10;
}

export function whatsappTo(raw: string): string {
  return ensureMxWhatsappIntl(raw);
}
