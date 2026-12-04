/** Timezone + Hijri helpers built on Intl (Workers ship full ICU). */

const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(key: string, make: () => Intl.DateTimeFormat) {
  let f = dtfCache.get(key);
  if (!f) {
    f = make();
    dtfCache.set(key, f);
  }
  return f;
}

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export interface LocalParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekday: number; // 0 = Sunday
}

export function localParts(date: Date, tz: string): LocalParts {
  const f = dtf(
    `parts:${tz}`,
    () =>
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        hourCycle: "h23",
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        weekday: "short",
      }),
  );
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return {
    year: Number(p.year),
    month: Number(p.month),
    day: Number(p.day),
    hour: Number(p.hour) % 24,
    minute: Number(p.minute),
    weekday: weekdays.indexOf(p.weekday ?? "Sun"),
  };
}

/** YYYY-MM-DD of an instant in a timezone. */
export function localDay(date: Date, tz: string): string {
  const p = localParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

/** The UTC instant of a wall-clock time in a timezone (handles DST by iterating on the offset). */
export function zonedTime(year: number, month: number, day: number, hour: number, minute: number, tz: string): Date {
  const target = Date.UTC(year, month - 1, day, hour, minute);
  let guess = target;
  for (let i = 0; i < 3; i++) {
    const p = localParts(new Date(guess), tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    const diff = asUtc - target;
    if (diff === 0) break;
    guess -= diff;
  }
  return new Date(guess);
}

/** Add whole days to a Y-M-D (calendar arithmetic, timezone-free). */
export function addDays(year: number, month: number, day: number, n: number) {
  const d = new Date(Date.UTC(year, month - 1, day + n));
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), weekday: d.getUTCDay() };
}

export interface HijriDate {
  day: number;
  month: number;
  year: number;
  monthName: string;
}

/** Umm al-Qura Hijri date for a local civil day, with a ±days adjustment for local moon sighting. */
export function hijriDate(year: number, month: number, day: number, offsetDays: number, locale: string): HijriDate {
  const noon = new Date(Date.UTC(year, month - 1, day + offsetDays, 12));
  const num = dtf(
    "hijri:num",
    () =>
      new Intl.DateTimeFormat("en-u-ca-islamic-umalqura-nu-latn", {
        timeZone: "UTC",
        day: "numeric",
        month: "numeric",
        year: "numeric",
      }),
  );
  const p = Object.fromEntries(num.formatToParts(noon).map((x) => [x.type, x.value]));
  const loc = locale === "ar" ? "ar-SA" : locale === "fr" ? "fr" : "en";
  const name = dtf(
    `hijri:name:${loc}`,
    () => new Intl.DateTimeFormat(`${loc}-u-ca-islamic-umalqura`, { timeZone: "UTC", month: "long" }),
  );
  return {
    day: Number(p.day),
    month: Number(p.month),
    year: Number(String(p.year ?? p.relatedYear ?? "0").replace(/\D/g, "")),
    monthName: name.format(noon),
  };
}

export function formatHijri(h: HijriDate, ui: string): string {
  return ui === "ar" ? `${h.day} ${h.monthName} ${h.year} هـ` : `${h.day} ${h.monthName} ${h.year} AH`;
}

export function formatClock(date: Date, tz: string): string {
  const f = dtf(
    `clock:${tz}`,
    () => new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
  );
  return f.format(date);
}

export function formatCivilDate(date: Date, tz: string, ui: string): string {
  const loc = ui === "ar" ? "ar-MA-u-nu-latn" : ui === "fr" ? "fr-FR" : "en-GB";
  return dtf(
    `civil:${tz}:${loc}`,
    () =>
      new Intl.DateTimeFormat(loc, { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" }),
  ).format(date);
}
