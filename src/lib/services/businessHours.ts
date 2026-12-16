// Validación de horario. El bot sigue platicando y armando pedidos 24/7.
// El despacho de Mándalo es todos los días de 8am a 11:30pm, hora de México
// (20 de octubre de 2026; antes, desde el 15 de octubre, era 8am–9pm —
// ver CLAUDE.md Sección 5 regla 6). Cada tienda conserva su propio horario (hora_apertura /
// hora_cierre, dias_cerrado, horario_por_dia). Un pedido fuera de la
// ventana de Mándalo o de la tienda se programa (esperando_apertura_tienda).
// El horario semanal de cada repartidor vive en repartidores.horario_json
// y se aplica al ofrecer el pedido (courierAvailability.ts), no aquí.

const MANDALO_TIMEZONE = "America/Mexico_City";

/** Reloj del proceso. MANDALO_CLOCK_ISO solo lo usa el simulador; en producción no viene y se usa la hora real. */
export function mandaloNow(explicit?: Date): Date {
  if (explicit) return explicit;
  const raw = String(process.env.MANDALO_CLOCK_ISO ?? "").trim();
  if (!raw) return new Date();
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

const DIAS_SEMANA = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];

function nowInMandaloMinutes(now: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "numeric",
    hour12: false,
    timeZone: MANDALO_TIMEZONE,
  }).formatToParts(now);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  return hour * 60 + minute;
}

// Día de la semana (0=domingo … 6=sábado, misma convención que
// Date.getDay() y Postgres EXTRACT(DOW)) en la zona horaria de México.
// Se ancla a mediodía UTC de la fecha local para que getUTCDay no se
// corra de día por el offset de zona horaria.
export function weekdayInMandalo(now: Date): number {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: MANDALO_TIMEZONE,
  }).format(now);
  return new Date(`${ymd}T12:00:00Z`).getUTCDay();
}

// Tolera "8:00", "08:00", "8:00 am", "8:00 PM", "20:00". Si no puede
// interpretarlo, regresa null (fail-open: no bloquear por un dato sucio).
export function parseHourToMinutes(raw: string | null | undefined): number | null {
  const text = String(raw ?? "").trim().toLowerCase();
  if (!text) return null;

  const match = text.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)?$/);
  if (!match) return null;

  let hour = Number(match[1]);
  const minute = match[2] ? Number(match[2]) : 0;
  const meridiem = match[3];

  if (!Number.isFinite(hour) || !Number.isFinite(minute) || minute > 59) return null;

  if (meridiem === "pm" && hour < 12) hour += 12;
  if (meridiem === "am" && hour === 12) hour = 0;
  if (hour > 23) return null;

  return hour * 60 + minute;
}

// Formato de 12 horas para mensajes al cliente ("3pm", "8am", "7:30pm").
// Se apoya en parseHourToMinutes para tolerar los mismos formatos de
// entrada ("8", "08:00", "20:00", "8 pm", …).
export function formatHour12(raw: string): string {
  const total = parseHourToMinutes(raw);
  if (total == null) return String(raw ?? "").trim();

  const hour24 = Math.floor(total / 60) % 24;
  const minute = total % 60;
  const meridiem = hour24 >= 12 ? "pm" : "am";
  const hour12 = hour24 % 12 || 12;
  const minuteText = minute > 0 ? `:${String(minute).padStart(2, "0")}` : "";
  return `${hour12}${minuteText}${meridiem}`;
}

const MESES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre",
];

function mexicoParts(date: Date): Intl.DateTimeFormatPart[] {
  return new Intl.DateTimeFormat("en-US", {
    timeZone: MANDALO_TIMEZONE,
    day: "numeric",
    month: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(date);
}

function partOf(parts: Intl.DateTimeFormatPart[], type: Intl.DateTimeFormatPartTypes): string {
  return parts.find((part) => part.type === type)?.value ?? "";
}

/** Hora de México sin punto final, para pegarla en una frase que ya lleva punto. */
export function formatMexicoClock(date: Date): string {
  const parts = mexicoParts(date);
  const hour = partOf(parts, "hour");
  const minute = partOf(parts, "minute");
  const period = partOf(parts, "dayPeriod").toLowerCase().replace(/[^apm]/g, "");
  const suffix = period.startsWith("p") ? "p.m" : "a.m";
  return `${hour}:${minute} ${suffix}`;
}

/** Fecha y hora que ve el admin. Nunca el ISO de UTC. */
export function formatMexicoDateTime(value: string | Date): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value ?? "").trim();
  const parts = mexicoParts(date);
  const day = partOf(parts, "day");
  const monthIndex = Number(partOf(parts, "month")) - 1;
  const month = MESES[monthIndex] ?? partOf(parts, "month");
  const hour = partOf(parts, "hour");
  const minute = partOf(parts, "minute");
  const period = partOf(parts, "dayPeriod").toLowerCase().replace(/[^apm]/g, "");
  const suffix = period.startsWith("p") ? "p.m." : "a.m.";
  return `${day} de ${month}, ${hour}:${minute} ${suffix}`;
}

export function parseDiasCerrado(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return value.map((d) => Number(d)).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6);
}

// Excepción de un día. La clave es el día 0–6. Sin esa clave se usan
// hora_apertura / hora_cierre. Se aceptan abre/cierra y open/close.
export type HorarioDia = { abre: string; cierra: string };
export type HorarioPorDia = Partial<Record<number, HorarioDia>>;

export function parseHorarioPorDia(value: unknown): HorarioPorDia {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const out: HorarioPorDia = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const day = Number(key);
    if (!Number.isInteger(day) || day < 0 || day > 6) continue;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const row = raw as Record<string, unknown>;
    const abre = String(row.abre ?? row.open ?? "").trim();
    const cierra = String(row.cierra ?? row.close ?? "").trim();
    if (parseHourToMinutes(abre) == null || parseHourToMinutes(cierra) == null) continue;
    out[day] = { abre, cierra };
  }
  return out;
}

function hoursForWeekday(weekday: number, params: {
  horaApertura: string | null;
  horaCierre: string | null;
  horarioPorDia: HorarioPorDia;
}): { abre: string | null; cierra: string | null } {
  const override = params.horarioPorDia[weekday];
  if (override) return { abre: override.abre, cierra: override.cierra };
  return { abre: params.horaApertura, cierra: params.horaCierre };
}

// Horario completo en una línea para que la IA pueda responder "a qué hora
// abren/cierran", "qué días tienen servicio", etc. Ej: "todos los días menos
// el lunes, de 7pm a 12am" / "todos los días, de 8am a 8pm". Vacío si no hay
// horas usables cargadas. Un día en horario_por_dia se agrega al final; sin
// ese dato el texto queda igual que antes.
export function describeHorarioTienda(params: {
  horaApertura: string | null;
  horaCierre: string | null;
  diasCerrado?: number[] | null;
  horarioPorDia?: unknown;
}): string {
  const openMin = parseHourToMinutes(params.horaApertura);
  const closeMin = parseHourToMinutes(params.horaCierre);
  const rango =
    openMin != null && closeMin != null
      ? `de ${formatHour12(params.horaApertura ?? "")} a ${formatHour12(params.horaCierre ?? "")}`
      : "";

  const cerrados = [...new Set(parseDiasCerrado(params.diasCerrado))].sort((a, b) => a - b);
  let dias = "";
  if (cerrados.length === 0) {
    dias = rango ? "todos los días" : "";
  } else if (cerrados.length < 7) {
    const nombres = cerrados.map((d) => `el ${DIAS_SEMANA[d]}`);
    const lista =
      nombres.length === 1 ? nombres[0] : `${nombres.slice(0, -1).join(", ")} y ${nombres[nombres.length - 1]}`;
    dias = `todos los días menos ${lista}`;
  }

  const base = [dias, rango].filter(Boolean).join(", ");
  const extras = Object.entries(parseHorarioPorDia(params.horarioPorDia))
    .map(([day, hours]) => ({ day: Number(day), hours }))
    .filter((entry): entry is { day: number; hours: HorarioDia } => entry.hours != null && !cerrados.includes(entry.day))
    .sort((a, b) => a.day - b.day)
    .map((entry) => `${DIAS_SEMANA[entry.day]} de ${formatHour12(entry.hours.abre)} a ${formatHour12(entry.hours.cierra)}`);
  if (!extras.length) return base;
  return [base, extras.join(", ")].filter(Boolean).join("; ");
}

// Texto "abre {hoy|mañana|el <día>} a las <hora 12h>" — el primer día de
// operación (que no esté en diasCerrado) a partir de hoy, considerando si
// hoy ya pasó la hora de apertura. Solo se llama cuando la tienda está
// cerrada (checkTiendaSchedule devolvió withinSchedule:false).
function describeProximaApertura(params: {
  horaApertura: string | null;
  horaCierre: string | null;
  diasCerrado: number[];
  horarioPorDia: HorarioPorDia;
  now: Date;
}): string {
  const nowMin = nowInMandaloMinutes(params.now);
  const hoy = weekdayInMandalo(params.now);
  const cerrado = new Set(params.diasCerrado);

  for (let offset = 0; offset < 7; offset++) {
    const dia = (hoy + offset) % 7;
    if (cerrado.has(dia)) continue;
    const hours = hoursForWeekday(dia, params);
    const openMin = parseHourToMinutes(hours.abre);
    if (openMin == null) continue;
    const aperturaTexto = formatHour12(hours.abre ?? "");

    if (offset === 0) {
      if (nowMin < openMin) return `abre hoy a las ${aperturaTexto}`;
      continue; // hoy ya abrió y cerró — el siguiente día de operación
    }
    if (offset === 1) return `abre mañana a las ${aperturaTexto}`;
    return `abre el ${DIAS_SEMANA[dia]} a las ${aperturaTexto}`;
  }
  return "";
}

export type TiendaScheduleCheck =
  | { withinSchedule: true }
  | {
      withinSchedule: false;
      closedReason: "hora" | "dia";
      abreTexto: string;
      horaApertura: string;
      horaCierre: string;
      diasCerrado: number[];
    };

function closedResult(
  closedReason: "hora" | "dia",
  horaApertura: string | null,
  horaCierre: string | null,
  diasCerrado: number[],
  horarioPorDia: HorarioPorDia,
  now: Date,
): TiendaScheduleCheck {
  return {
    withinSchedule: false,
    closedReason,
    abreTexto: describeProximaApertura({ horaApertura, horaCierre, diasCerrado, horarioPorDia, now }) || "abre pronto",
    horaApertura: String(horaApertura ?? ""),
    horaCierre: String(horaCierre ?? ""),
    diasCerrado,
  };
}

// Si la tienda no tiene horario cargado en BD, se trata como siempre abierta
// (fail-open) — no todas las tiendas van a tener el dato cargado de entrada.
export function checkTiendaSchedule(params: {
  horaApertura: string | null;
  horaCierre: string | null;
  diasCerrado?: number[] | null;
  horarioPorDia?: unknown;
  now?: Date;
}): TiendaScheduleCheck {
  const now = params.now ?? mandaloNow();
  const diasCerrado = parseDiasCerrado(params.diasCerrado);
  const horarioPorDia = parseHorarioPorDia(params.horarioPorDia);
  const weekday = weekdayInMandalo(now);
  const hasBase = parseHourToMinutes(params.horaApertura) != null && parseHourToMinutes(params.horaCierre) != null;

  // Sin horario base y sin excepción de hoy: siempre abierta, igual que antes
  // (también si dias_cerrado trae el día: el fail-open iba primero).
  if (!hasBase && !horarioPorDia[weekday]) return { withinSchedule: true };

  if (diasCerrado.includes(weekday)) {
    return closedResult("dia", params.horaApertura, params.horaCierre, diasCerrado, horarioPorDia, now);
  }

  const hours = hoursForWeekday(weekday, {
    horaApertura: params.horaApertura,
    horaCierre: params.horaCierre,
    horarioPorDia,
  });
  const openMin = parseHourToMinutes(hours.abre);
  const closeRaw = parseHourToMinutes(hours.cierra);
  if (openMin == null || closeRaw == null) return { withinSchedule: true };

  // "00:00" como hora de cierre = fin del día (medianoche), no "cruza a las
  // 12am" — sin esto, un cierre a medianoche exacta se comporta raro.
  const closeMin = closeRaw === 0 ? 1440 : closeRaw;

  const nowMin = nowInMandaloMinutes(now);
  const within =
    openMin <= closeMin
      ? nowMin >= openMin && nowMin < closeMin
      : nowMin >= openMin || nowMin < closeMin; // horario que cruza medianoche

  if (within) return { withinSchedule: true };
  return closedResult("hora", hours.abre, hours.cierra, diasCerrado, horarioPorDia, now);
}

// Ventana fija de despacho de Mándalo — reusa checkTiendaSchedule pasándole
// estos valores en vez de duplicar la lógica de horario cruzando medianoche/
// fail-open. Constantes exportadas (no solo usadas aquí) para que el prompt
// y los mensajes al cliente muestren siempre el mismo valor.
export const MANDALO_HORA_APERTURA = "08:00";
export const MANDALO_HORA_CIERRE = "23:30";

export function checkMandaloSchedule(now?: Date): TiendaScheduleCheck {
  return checkTiendaSchedule({ horaApertura: MANDALO_HORA_APERTURA, horaCierre: MANDALO_HORA_CIERRE, now });
}
