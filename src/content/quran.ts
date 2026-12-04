import meta from "../data/quran-meta.json" with { type: "json" };
import { languageInfo } from "../i18n/languages.ts";
import { normalize } from "./text.ts";

export interface Surah {
  n: number;
  ar: string;
  en: string;
  meaning: string;
  ayahs: number;
  type: "meccan" | "medinan";
}
export const SURAHS = meta.surahs as Surah[];
export const JUZ_STARTS = meta.juz as { surah: number; ayah: number }[];
export const TOTAL_AYAHS = 6236;

export const surah = (n: number): Surah | undefined => SURAHS[n - 1];

/** Map a 0-based global ayah index (0…6235) to surah/ayah. */
export function ayahAt(index: number): { s: number; a: number } {
  let i = ((index % TOTAL_AYAHS) + TOTAL_AYAHS) % TOTAL_AYAHS;
  for (const s of SURAHS) {
    if (i < s.ayahs) return { s: s.n, a: i + 1 };
    i -= s.ayahs;
  }
  return { s: 1, a: 1 };
}

/** Previous/next ayah across surah boundaries. */
export function stepAyah(s: number, a: number, delta: 1 | -1): { s: number; a: number } {
  let index = a - 1;
  for (const x of SURAHS) {
    if (x.n === s) break;
    index += x.ayahs;
  }
  return ayahAt(index + delta);
}

/** Loose transliteration key: "Al-Ikhlaas" ≈ "ikhlas", "Yaseen" ≈ "yasin". */
const translitKey = (s: string) =>
  normalize(s)
    .replace(/\s+/g, "")
    .replace(/ee/g, "i")
    .replace(/oo/g, "u")
    .replace(/(.)\1+/g, "$1")
    .replace(/^a[lnrsdtz]-?/, "");

export function searchSurahs(query: string, limit = 25): Surah[] {
  const q = normalize(query);
  if (!q) return SURAHS.slice(0, limit);
  if (/^\d+$/.test(q)) {
    const n = Number(q);
    return SURAHS.filter((s) => String(s.n).startsWith(q))
      .sort((a, b) => (a.n === n ? -1 : b.n === n ? 1 : a.n - b.n))
      .slice(0, limit);
  }
  const compact = q.replace(/\s+/g, "");
  const key = translitKey(query);
  return SURAHS.filter((s) => {
    const ar = normalize(s.ar).replace(/\s+/g, "");
    return (
      ar.includes(compact) ||
      ar.replace(/^ال/, "").startsWith(compact.replace(/^ال/, "")) ||
      (key.length > 0 && translitKey(s.en).includes(key)) ||
      normalize(s.meaning).includes(q)
    );
  }).slice(0, limit);
}

export const surahLabel = (s: Surah, lang: string) => (lang === "ar" ? `سورة ${s.ar}` : `${s.en} (${s.ar})`);

// ---- QuranEnc ----------------------------------------------------------------

const QE = "https://quranenc.com/api/v1";
const DAY = 86_400;

export interface AyahText {
  sura: number;
  aya: number;
  arabic: string;
  translation: string;
  footnotes: string;
}
export interface TranslationInfo {
  key: string;
  title: string;
  version: string;
  lang: string;
}

export class SourceError extends Error {
  readonly source: string;
  constructor(source: string, message: string) {
    super(message);
    this.source = source;
  }
}

async function getJson<T>(url: string, ttl = DAY): Promise<T> {
  const res = await fetch(url, { cf: { cacheTtl: ttl, cacheEverything: true } } as RequestInit);
  if (!res.ok) throw new SourceError("QuranEnc.com", `${res.status} ${url}`);
  const text = await res.text();
  if (!text || text === '""') throw new SourceError("QuranEnc.com", `empty response ${url}`);
  return JSON.parse(text) as T;
}

/** Default QuranEnc translation key for a content language (Arabic readers get no translation). */
export function translationKeyFor(lang: string): string | null {
  if (lang === "ar") return null;
  return languageInfo(lang)?.quran[0] ?? "english_rwwad";
}

/** Tafsir key: Moyassar for Arabic, Al-Mukhtasar in the reader's language when available, else Arabic Mukhtasar. */
export function tafsirKeyFor(lang: string): { key: string; arabic: boolean } {
  const own = languageInfo(lang)?.tafsir;
  if (own) return { key: own, arabic: lang === "ar" };
  return { key: "arabic_mokhtasar", arabic: true };
}

export async function fetchAyah(key: string, s: number, a: number): Promise<AyahText> {
  const { result } = await getJson<{
    result: { sura: string; aya: string; arabic_text: string; translation: string; footnotes?: string | null };
  }>(`${QE}/translation/aya/${key}/${s}/${a}`);
  return {
    sura: Number(result.sura),
    aya: Number(result.aya),
    arabic: result.arabic_text,
    translation: result.translation ?? "",
    footnotes: result.footnotes ?? "",
  };
}

let translationsCache: { at: number; map: Map<string, TranslationInfo> } | undefined;

/** Translation titles + versions (QuranEnc requires showing the version when republishing). */
export async function translationInfo(key: string): Promise<TranslationInfo | undefined> {
  if (!translationsCache || Date.now() - translationsCache.at > 6 * 3600_000) {
    const { translations } = await getJson<{
      translations: { key: string; title: string; version: string; language_iso_code: string }[];
    }>(`${QE}/translations/list`, 6 * 3600);
    translationsCache = {
      at: Date.now(),
      map: new Map(
        translations.map((t) => [t.key, { key: t.key, title: t.title, version: t.version, lang: t.language_iso_code }]),
      ),
    };
  }
  return translationsCache.map.get(key);
}

const pad3 = (n: number) => String(n).padStart(3, "0");
export const recitationUrl = (s: number, a: number) =>
  `https://everyayah.com/data/Alafasy_128kbps/${pad3(s)}${pad3(a)}.mp3`;
export const quranEncUrl = (key: string, s: number, a: number, ui: string) =>
  `https://quranenc.com/${ui === "ar" ? "ar" : ui === "fr" ? "fr" : "en"}/browse/${key}/${s}#${a}`;
