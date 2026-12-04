import { languageInfo } from "../i18n/languages.ts";
import { SourceError } from "./quran.ts";
import { normalize } from "./text.ts";

const HE = "https://hadeethenc.com/api/v1";

export interface HadithCategory {
  id: string;
  title: string;
  hadeeths_count: string;
  parent_id: string | null;
}
export interface Hadith {
  id: string;
  title: string;
  hadeeth: string;
  attribution: string;
  grade: string;
  explanation: string;
  hints: string[];
  hadeeth_ar?: string;
  explanation_ar?: string;
  hints_ar?: string[];
  attribution_ar?: string;
  grade_ar?: string;
  /** Language actually returned (falls back to English when not translated). */
  lang: string;
}

async function getJson<T>(url: string, ttl = 86_400): Promise<T | null> {
  const res = await fetch(url, { cf: { cacheTtl: ttl, cacheEverything: true } } as RequestInit);
  if (!res.ok) throw new SourceError("HadeethEnc.com", `${res.status} ${url}`);
  const text = await res.text();
  if (!text || text === '""' || text === "[]") return null;
  return JSON.parse(text) as T;
}

/** HadeethEnc language for a content language (English when not covered). */
export const hadithLangFor = (lang: string) => (languageInfo(lang)?.hadith ? lang : "en");

const categoriesCache = new Map<string, { at: number; list: HadithCategory[] }>();
export async function categories(lang: string): Promise<HadithCategory[]> {
  const l = hadithLangFor(lang);
  const hit = categoriesCache.get(l);
  if (hit && Date.now() - hit.at < 12 * 3600_000) return hit.list;
  const list = (await getJson<HadithCategory[]>(`${HE}/categories/list/?language=${l}`)) ?? [];
  categoriesCache.set(l, { at: Date.now(), list });
  return list;
}

/** Dhikr & du'a related categories are offered first in autocomplete. */
const FEATURED = ["301", "302", "313", "307", "308", "268", "279", "211", "465"];

export async function searchCategories(lang: string, query: string, limit = 25): Promise<HadithCategory[]> {
  const list = (await categories(lang)).filter((c) => Number(c.hadeeths_count) > 0);
  const q = normalize(query);
  if (!q) {
    const featured = FEATURED.map((id) => list.find((c) => c.id === id)).filter((c): c is HadithCategory => !!c);
    const roots = list.filter((c) => c.parent_id === null);
    return [...featured, ...roots].slice(0, limit);
  }
  return list.filter((c) => normalize(c.title).includes(q)).slice(0, limit);
}

const totalCache = new Map<string, number>();
async function categoryTotal(lang: string, categoryId: string): Promise<number> {
  const key = `${lang}:${categoryId}`;
  const hit = totalCache.get(key);
  if (hit !== undefined) return hit;
  const page = await getJson<{ meta: { total_items: number } }>(
    `${HE}/hadeeths/list/?language=${lang}&category_id=${categoryId}&page=1&per_page=1`,
  );
  const total = Number(page?.meta.total_items ?? 0);
  totalCache.set(key, total);
  return total;
}

export async function hadithById(lang: string, id: string): Promise<Hadith> {
  const l = hadithLangFor(lang);
  const h = await getJson<Omit<Hadith, "lang">>(`${HE}/hadeeths/one/?language=${l}&id=${encodeURIComponent(id)}`);
  if (h) return { ...h, lang: l };
  if (l !== "en") {
    const en = await getJson<Omit<Hadith, "lang">>(`${HE}/hadeeths/one/?language=en&id=${encodeURIComponent(id)}`);
    if (en) return { ...en, lang: "en" };
  }
  throw new SourceError("HadeethEnc.com", `hadith ${id} not found`);
}

/**
 * A random hadith, optionally within a category. Without a category we pick a
 * root category weighted by size, so every topic can come up.
 */
export async function randomHadith(lang: string, rand: () => number, categoryId?: string): Promise<Hadith> {
  const l = hadithLangFor(lang);
  let cat = categoryId;
  if (!cat) {
    const roots = (await categories(l)).filter((c) => c.parent_id === null);
    const weights = roots.map((c) => Number(c.hadeeths_count) || 0);
    let r = rand() * weights.reduce((a, b) => a + b, 0);
    cat = roots[roots.length - 1]?.id ?? "5";
    for (let i = 0; i < roots.length; i++) {
      r -= weights[i]!;
      if (r <= 0) {
        cat = roots[i]!.id;
        break;
      }
    }
  }
  const total = await categoryTotal(l, cat);
  if (total <= 0) throw new SourceError("HadeethEnc.com", `empty category ${cat}`);
  const pageNo = 1 + Math.floor(rand() * total);
  const page = await getJson<{ data: { id: string }[] }>(
    `${HE}/hadeeths/list/?language=${l}&category_id=${cat}&page=${pageNo}&per_page=1`,
  );
  const id = page?.data[0]?.id;
  if (!id) throw new SourceError("HadeethEnc.com", `no hadith on page ${pageNo} of ${cat}`);
  return hadithById(l, id);
}

export const hadeethEncUrl = (lang: string, id: string) => `https://hadeethenc.com/${lang}/browse/hadith/${id}`;
