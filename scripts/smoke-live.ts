/// <reference types="node" />
/**
 * Live smoke test of every content source the bot depends on (real network).
 * Run before a deploy, or when a source changes its API:  npm run smoke
 */
import { categories, hadithById, randomHadith } from "../src/content/hadith.ts";
import { searchPlaces } from "../src/content/geo.ts";
import { HISN } from "../src/content/hisn.ts";
import { fetchAyah, tafsirKeyFor, translationInfo, translationKeyFor } from "../src/content/quran.ts";
import { translator } from "../src/i18n/strings.ts";
import { hadithMessage } from "../src/views/hadith.ts";
import { tafsirMessage, verseMessage } from "../src/views/verse.ts";

let failures = 0;
async function check(name: string, fn: () => Promise<string>) {
  const t0 = Date.now();
  try {
    const out = await fn();
    console.log(`✅ ${name} (${Date.now() - t0}ms) — ${out.replace(/\s+/g, " ").slice(0, 110)}`);
  } catch (err) {
    failures++;
    console.log(`❌ ${name} — ${err instanceof Error ? err.message : err}`);
  }
}

await check("QuranEnc aya (en)", async () => {
  const key = translationKeyFor("en")!;
  const a = await fetchAyah(key, 2, 255);
  const info = await translationInfo(key);
  if (!a.arabic || !a.translation || !info?.version) throw new Error("missing fields");
  return `${info.title} v${info.version}: ${a.translation}`;
});
for (const lang of ["fr", "id", "tr", "ur", "bn", "es"]) {
  await check(`QuranEnc translation (${lang})`, async () => {
    const key = translationKeyFor(lang)!;
    const info = await translationInfo(key);
    return `${key} → ${info?.title} v${info?.version} :: ${(await fetchAyah(key, 1, 1)).translation}`;
  });
}
for (const lang of ["ar", "fr", "en", "id"]) {
  await check(`Tafsir (${lang})`, async () => {
    const { key } = tafsirKeyFor(lang);
    const msg = await tafsirMessage(112, 1, lang, translator(lang === "ar" || lang === "fr" ? lang : "en"), lang);
    return `${key}: ${msg.embeds![0]!.description}`;
  });
}
await check(
  "Verse view (ar)",
  async () => (await verseMessage(1, 1, "ar", translator("ar"), "ar")).embeds![0]!.description!,
);
await check("HadeethEnc categories (fr)", async () => `${(await categories("fr")).length} categories`);
await check("HadeethEnc random (fr)", async () => {
  const h = await randomHadith("fr", Math.random);
  const msg = hadithMessage(h, "fr", translator("fr"));
  return `#${h.id} [${h.grade}] ${msg.embeds![0]!.title}`;
});
await check("HadeethEnc by id, unsupported language falls back", async () => {
  const h = await hadithById("ber", "6274");
  return `lang=${h.lang} ${h.title}`;
});
await check(
  "HadeethEnc random in 'Morning and Evening Dhikr' (ar)",
  async () => (await randomHadith("ar", Math.random, "301")).hadeeth,
);
await check("Open-Meteo geocoding", async () => {
  const p = await searchPlaces("Casablanca", "fr", 3);
  return p.map((x) => `${x.name} ${x.cc} ${x.tz}`).join(" | ");
});
await check("Hisn al-Muslim audio reachable", async () => {
  const url = HISN.chapters.find((c) => c.id === 27)!.items[0]!.audio;
  const res = await fetch(url, { method: "HEAD" });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return `${res.status} ${res.headers.get("content-type")} ${url}`;
});
await check("EveryAyah recitation reachable", async () => {
  const res = await fetch("https://everyayah.com/data/Alafasy_128kbps/002255.mp3", { method: "HEAD" });
  if (!res.ok) throw new Error(String(res.status));
  return `${res.status} ${res.headers.get("content-type")}`;
});

console.log(failures ? `\n${failures} check(s) failed` : "\nAll live sources OK");
process.exit(failures ? 1 : 0);
