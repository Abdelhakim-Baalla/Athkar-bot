import type { Key } from "../i18n/strings.ts";
import { CalculationMethod, CalculationParameters, Coordinates, HighLatitudeRule, Madhab, PrayerTimes } from "adhan";

export const PRAYERS = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"] as const;
export type PrayerName = (typeof PRAYERS)[number];
export const prayerKey = (p: PrayerName) => `prayer_${p}` as Key;
export const SALAH: readonly Exclude<PrayerName, "sunrise">[] = ["fajr", "dhuhr", "asr", "maghrib", "isha"];

type MethodDef = { label: string; params: () => CalculationParameters };
const custom = (
  fajr: number,
  isha: number,
  label: string,
  adjust?: Partial<Record<PrayerName, number>>,
): MethodDef => ({
  label,
  params: () => {
    const p = new CalculationParameters("Other", fajr, isha);
    if (adjust) Object.assign(p.methodAdjustments, adjust);
    return p;
  },
});

/** Calculation methods, including regional conventions adhan doesn't ship. */
export const METHODS: Record<string, MethodDef> = {
  mwl: { label: "Muslim World League", params: () => CalculationMethod.MuslimWorldLeague() },
  umm_al_qura: { label: "Umm al-Qura (Makkah)", params: () => CalculationMethod.UmmAlQura() },
  egypt: { label: "Egyptian General Authority", params: () => CalculationMethod.Egyptian() },
  karachi: { label: "University of Islamic Sciences, Karachi", params: () => CalculationMethod.Karachi() },
  isna: { label: "ISNA (North America)", params: () => CalculationMethod.NorthAmerica() },
  dubai: { label: "Dubai", params: () => CalculationMethod.Dubai() },
  qatar: { label: "Qatar", params: () => CalculationMethod.Qatar() },
  kuwait: { label: "Kuwait", params: () => CalculationMethod.Kuwait() },
  singapore: { label: "Singapore / Malaysia / Indonesia", params: () => CalculationMethod.Singapore() },
  turkey: { label: "Diyanet (Türkiye)", params: () => CalculationMethod.Turkey() },
  tehran: { label: "Institute of Geophysics, Tehran", params: () => CalculationMethod.Tehran() },
  moonsighting: { label: "Moonsighting Committee", params: () => CalculationMethod.MoonsightingCommittee() },
  // Matches the Moroccan Ministry timetable convention (as used by Aladhan method 21).
  morocco: custom(19, 17, "Ministry of Habous (Morocco)", { dhuhr: 5, maghrib: 5 }),
  algeria: custom(18, 17, "Ministry of Religious Affairs (Algeria)"),
  tunisia: custom(18, 18, "Tunisia"),
  france: custom(12, 12, "UOIF (France, 12°)"),
};

const BY_COUNTRY: Record<string, string> = {
  MA: "morocco",
  DZ: "algeria",
  TN: "tunisia",
  LY: "egypt",
  EG: "egypt",
  SD: "egypt",
  SY: "egypt",
  LB: "egypt",
  IQ: "egypt",
  JO: "egypt",
  PS: "egypt",
  SA: "umm_al_qura",
  YE: "umm_al_qura",
  BH: "umm_al_qura",
  OM: "umm_al_qura",
  AE: "dubai",
  QA: "qatar",
  KW: "kuwait",
  PK: "karachi",
  IN: "karachi",
  BD: "karachi",
  AF: "karachi",
  US: "isna",
  CA: "isna",
  TR: "turkey",
  AZ: "turkey",
  IR: "tehran",
  MY: "singapore",
  SG: "singapore",
  ID: "singapore",
  BN: "singapore",
  FR: "france",
  GB: "moonsighting",
};

export const methodFor = (country: string | null | undefined, override?: string | null): string =>
  override && METHODS[override] ? override : (country && BY_COUNTRY[country.toUpperCase()]) || "mwl";

export interface DayTimes {
  method: string;
  times: Record<PrayerName, Date>;
}

/** Prayer times for a local civil day (year/month/day are the city's calendar date). */
export function prayerTimes(
  lat: number,
  lon: number,
  date: { year: number; month: number; day: number },
  opts: { country?: string | null; method?: string | null; hanafi?: boolean } = {},
): DayTimes {
  const method = methodFor(opts.country, opts.method);
  const params = METHODS[method]!.params();
  params.madhab = opts.hanafi ? Madhab.Hanafi : Madhab.Shafi;
  const coords = new Coordinates(lat, lon);
  if (Math.abs(lat) > 48) params.highLatitudeRule = HighLatitudeRule.recommended(coords);
  // Workers run in UTC, and adhan reads the calendar date with local getters — so pass UTC midnight.
  const pt = new PrayerTimes(coords, new Date(Date.UTC(date.year, date.month - 1, date.day)), params);
  return {
    method,
    times: { fajr: pt.fajr, sunrise: pt.sunrise, dhuhr: pt.dhuhr, asr: pt.asr, maghrib: pt.maghrib, isha: pt.isha },
  };
}
