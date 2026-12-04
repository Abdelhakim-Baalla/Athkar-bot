/// <reference types="node" />
/**
 * Snapshot Quran structure metadata (surah names, ayah counts, juz' starts)
 * into src/data/quran-meta.json. No Quran text is stored here — verse text is
 * always fetched live from QuranEnc.com with its translation version.
 *
 *   node scripts/fetch-quran-meta.ts
 */
import { writeFile } from "node:fs/promises";

type Meta = {
  data: {
    ayahs: { count: number };
    surahs: {
      references: {
        number: number;
        name: string;
        englishName: string;
        englishNameTranslation: string;
        numberOfAyahs: number;
        revelationType: string;
      }[];
    };
    juzs: { references: { surah: number; ayah: number }[] };
  };
};

const res = await fetch("https://api.alquran.cloud/v1/meta");
if (!res.ok) throw new Error(`alquran.cloud ${res.status}`);
const { data } = (await res.json()) as Meta;

const surahs = data.surahs.references.map((s) => ({
  n: s.number,
  ar: s.name.replace(/^سُورَةُ\s*/, ""),
  en: s.englishName,
  meaning: s.englishNameTranslation,
  ayahs: s.numberOfAyahs,
  type: s.revelationType === "Meccan" ? "meccan" : "medinan",
}));
const total = surahs.reduce((n, s) => n + s.ayahs, 0);
if (surahs.length !== 114 || total !== 6236 || data.juzs.references.length !== 30) {
  throw new Error(`Unexpected metadata: ${surahs.length} surahs, ${total} ayahs, ${data.juzs.references.length} juz`);
}
await writeFile(
  new URL("../src/data/quran-meta.json", import.meta.url),
  JSON.stringify({ source: "https://alquran.cloud (metadata only)", surahs, juz: data.juzs.references }),
);
console.log("Wrote 114 surahs, 6236 ayahs, 30 juz → src/data/quran-meta.json");
