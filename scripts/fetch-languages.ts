/// <reference types="node" />
/**
 * Snapshot which content languages QuranEnc and HadeethEnc support into
 * src/data/languages.json (codes, native names, translation keys, tafsir key).
 * Translation *versions* are not stored here: they are read live from
 * QuranEnc so the bot always cites the current version.
 *
 *   node scripts/fetch-languages.ts
 */
import { writeFile } from "node:fs/promises";

type QTranslation = { key: string; language_iso_code: string; title: string };

const getJson = async <T>(url: string): Promise<T> => {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return (await res.json()) as T;
};

const hadith = await getJson<{ code: string; native: string }[]>("https://hadeethenc.com/api/v1/languages");
const { translations } = await getJson<{ translations: QTranslation[] }>(
  "https://quranenc.com/api/v1/translations/list",
);

const quranByLang = new Map<string, string[]>();
for (const t of translations) {
  const list = quranByLang.get(t.language_iso_code) ?? [];
  list.push(t.key);
  quranByLang.set(t.language_iso_code, list);
}

// Prefer Rowwad / IslamHouse-partner translations, then Saheeh, then the first listed.
const rank = (k: string) => (k.includes("rwwad") ? 0 : k.includes("saheeh") ? 1 : k.includes("rashid") ? 1 : 2);

async function exists(key: string): Promise<boolean> {
  const res = await fetch(`https://quranenc.com/api/v1/translation/aya/${key}/1/1`);
  if (!res.ok) return false;
  const body = await res.text();
  return body.trim().length > 2 && body.includes('"result"');
}

// Native names for languages HadeethEnc does not list (from the IslamHouse language directory).
const EXTRA_NAMES: Record<string, string> = {
  aa: "Qafar",
  ceb: "Bisaya",
  hr: "Hrvatski",
  mdh: "Magindanawn",
  nqo: "ߒߞߏ",
};
const native = new Map<string, string>([
  ...Object.entries(EXTRA_NAMES),
  ...hadith.map((h) => [h.code, h.native] as [string, string]),
]);
const codes = [...new Set(["ar", ...hadith.map((h) => h.code), ...quranByLang.keys()])];
const out = [];
for (const code of codes) {
  const quran = (quranByLang.get(code) ?? []).sort((a, b) => rank(a) - rank(b));
  const prefix = quran[0]?.split("_")[0];
  let tafsir: string | null = null;
  if (code === "ar") tafsir = "arabic_moyassar";
  else if (prefix && (await exists(`${prefix}_mokhtasar`))) tafsir = `${prefix}_mokhtasar`;
  out.push({
    code,
    native: native.get(code) ?? code,
    quran,
    hadith: hadith.some((h) => h.code === code),
    tafsir,
  });
  process.stdout.write(".");
}
out.sort((a, b) => (a.code === "ar" ? -1 : b.code === "ar" ? 1 : a.code.localeCompare(b.code)));
await writeFile(new URL("../src/data/languages.json", import.meta.url), JSON.stringify(out, null, 1));
console.log(`\nWrote ${out.length} languages → src/data/languages.json`);
