/// <reference types="node" />
/**
 * Snapshot Hisn al-Muslim (Fortress of the Muslim) from hisnmuslim.com into
 * src/data/hisn.json. Texts are stored exactly as published — never edited.
 *
 *   node scripts/fetch-hisn.ts
 */
import { writeFile } from "node:fs/promises";

const BASE = "https://www.hisnmuslim.com/api";
const LANGS = ["ar", "en"] as const;

type RawIndexItem = { ID: number; TITLE: string; AUDIO_URL: string; TEXT: string };
type RawItem = {
  ID: number;
  ARABIC_TEXT: string;
  LANGUAGE_ARABIC_TRANSLATED_TEXT: string;
  TRANSLATED_TEXT: string;
  REPEAT: number;
  AUDIO: string;
};

const https = (u: string) => u.replace(/^http:\/\//, "https://");

/**
 * A few source files are not strict JSON. Repairs only touch structure, never
 * the dhikr texts: (1) a top-level chapter-title key missing its closing quote
 * (we take titles from the index anyway), (2) raw line breaks inside strings.
 */
function parseLenient<T>(text: string): T {
  try {
    return JSON.parse(text) as T;
  } catch {
    const fixedKey = text.replace(/^(\s*\{\s*"[^"\r\n]*?)\s*[\r\n]+(\s*\[)/, '$1": $2');
    return JSON.parse(escapeControlCharsInStrings(fixedKey)) as T;
  }
}

/** Escape raw control characters that appear inside JSON strings. */
function escapeControlCharsInStrings(json: string): string {
  let out = "";
  let inString = false;
  for (let i = 0; i < json.length; i++) {
    const ch = json[i]!;
    if (inString) {
      if (ch === "\\") {
        out += ch + (json[++i] ?? "");
        continue;
      }
      if (ch === '"') inString = false;
      else if (ch < " ") {
        out += ch === "\n" ? "\\n" : ch === "\r" ? "\\r" : ch === "\t" ? "\\t" : "";
        continue;
      }
    } else if (ch === '"') {
      inString = true;
    }
    out += ch;
  }
  return out;
}

async function getJson<T>(url: string): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { "user-agent": "athkar-bot-data-script" } });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      // Some files start with a UTF-8 BOM.
      const text = (await res.text()).replace(/^﻿/, "");
      return parseLenient<T>(text);
    } catch (err) {
      if (attempt >= 4) throw err;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}

const firstValue = <T>(obj: Record<string, T>): T => Object.values(obj)[0]!;
const clean = (s: string | undefined) => (s ?? "").replace(/\r\n?/g, "\n").trim();

const index: Record<string, RawIndexItem[]> = {};
for (const lang of LANGS) {
  index[lang] = firstValue(await getJson<Record<string, RawIndexItem[]>>(`${BASE}/${lang}/husn_${lang}.json`));
}

const chapters = [];
for (const entry of index.ar!) {
  const en = index.en!.find((c) => c.ID === entry.ID);
  const arItems = firstValue(await getJson<Record<string, RawItem[]>>(`${BASE}/ar/${entry.ID}.json`));
  const enItems = en ? firstValue(await getJson<Record<string, RawItem[]>>(`${BASE}/en/${entry.ID}.json`)) : [];
  chapters.push({
    id: entry.ID,
    title: { ar: clean(entry.TITLE), en: clean(en?.TITLE) },
    audio: https(entry.AUDIO_URL),
    items: arItems.map((it) => {
      const e = enItems.find((x) => x.ID === it.ID);
      return {
        id: it.ID,
        ar: clean(it.ARABIC_TEXT),
        // In the English file this field holds a transliteration or a short instruction.
        translit: clean(e?.LANGUAGE_ARABIC_TRANSLATED_TEXT),
        en: clean(e?.TRANSLATED_TEXT),
        repeat: Math.max(1, Number(it.REPEAT) || 1),
        audio: https(it.AUDIO),
      };
    }),
  });
  process.stdout.write(".");
}
chapters.sort((a, b) => a.id - b.id);

const out = {
  source: {
    name: "Hisn al-Muslim (Fortress of the Muslim) — Sa'id ibn Ali ibn Wahf al-Qahtani",
    url: "https://www.hisnmuslim.com",
    fetchedAt: new Date().toISOString().slice(0, 10),
  },
  chapters,
};
await writeFile(new URL("../src/data/hisn.json", import.meta.url), JSON.stringify(out));
const items = chapters.reduce((n, c) => n + c.items.length, 0);
console.log(`\nWrote ${chapters.length} chapters, ${items} items → src/data/hisn.json`);
