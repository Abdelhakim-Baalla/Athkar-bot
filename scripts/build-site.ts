/// <reference types="node" />
/**
 * Builds the landing page's content from the bot's own code:
 *  - renders real messages (reminders, reader, verse, tafsir, hadith, prayer
 *    times, tasbih, khatma, setup) with the same views the bot uses, fetching
 *    live texts from QuranEnc and HadeethEnc, into public/data/fragments.json;
 *  - pre-renders the default state of each fragment into public/*.html
 *    between <!--frag:name--> markers, so the page reads without JavaScript;
 *  - downloads the Twemoji images those messages use into public/emoji/;
 *  - bundles src/site/schedule.ts into public/js/schedule.js.
 *
 *   npm run site
 */
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { hadithById } from "../src/content/hadith.ts";
import { panel } from "../src/commands/setup.ts";
import { prayerView } from "../src/commands/prayer.ts";
import { tasbihView } from "../src/commands/tasbih.ts";
import { khatmaView } from "../src/commands/khatma.ts";
import type { Sub } from "../src/storage/db.ts";
import type { MessageData } from "../src/discord/ui.ts";
import { ALL_DICTS, translator } from "../src/i18n/strings.ts";
import { uiLang } from "../src/i18n/languages.ts";
import { planDay } from "../src/reminders/plan.ts";
import { buildReminder, ContentMemo } from "../src/reminders/messages.ts";
import { addDays, hijriDate, localParts } from "../src/content/time.ts";
import { METHODS, prayerTimes } from "../src/content/prayer.ts";
import { renderReader } from "../src/views/athkar.ts";
import { hadithDetailMessage, hadithMessage } from "../src/views/hadith.ts";
import { tafsirMessage, verseMessage } from "../src/views/verse.ts";
// @ts-expect-error plain JS modules shared with the browser
import { clock, emojiCode, findEmoji, renderMessage } from "../public/js/discord.js";
// @ts-expect-error plain JS modules shared with the browser
import { CITIES, composeChannel, dayTexts, makePlan, USERS } from "../public/js/day.js";

const root = new URL("../", import.meta.url);
const out = (p: string) => new URL(p, root);

/** Languages offered on the page's language switch. */
const LANGS = ["en", "fr", "id", "tr", "es", "ur", "bn", "ar"];
const VERSE = { s: 2, a: 152 }; // "So remember Me; I will remember you."
const HADITH = "5507"; // "Two words, light on the tongue…"
const DUA_CHAPTER = 96; // Invocation for traveling

/** The default city shown without JavaScript. */
const DEFAULT_CITY = CITIES[0] as { name: string; lat: number; lon: number; tz: string; cc: string };

const TOKEN_TIME = 1999999999; // replaced in the browser by the real next reminder

const baseSub = (over: Partial<Sub>): Sub => ({
  id: "g:1",
  kind: "guild",
  channel_id: "1",
  role_id: null,
  lang: "en",
  city: DEFAULT_CITY.name,
  country: DEFAULT_CITY.cc,
  lat: DEFAULT_CITY.lat,
  lon: DEFAULT_CITY.lon,
  tz: DEFAULT_CITY.tz,
  method: null,
  asr_hanafi: 0,
  hijri_offset: 0,
  f_morning: 1,
  f_evening: 1,
  f_verse: 1,
  f_hadith: 1,
  f_friday: 1,
  f_fasting: 1,
  f_prayers: 0,
  next_run: null,
  fails: 0,
  ...over,
});

const t = translator("en");
const now = new Date();
const lp = localParts(now, DEFAULT_CITY.tz);
const today = { year: lp.year, month: lp.month, day: lp.day, weekday: lp.weekday };
const day = `${lp.year}-${String(lp.month).padStart(2, "0")}-${String(lp.day).padStart(2, "0")}`;

console.log("Rendering reminders…");
const memo = new ContentMemo();
const sub = baseSub({});
const posts: Record<string, MessageData> = {};
for (const event of ["morning", "evening", "verse", "hadith", "friday", "friday_asr"]) {
  const body = await buildReminder(sub, { event, feature: "morning", at: 0, day }, memo);
  const { allowed_mentions: _a, ...msg } = body as MessageData & { allowed_mentions?: unknown };
  posts[event] = msg;
}

// The daily hadith is random; the page shows the one about dhikr.
posts.hadith = hadithMessage(await hadithById("en", HADITH), "en", t, { heading: t("r_hadith_title") });

console.log("Rendering setup panels…");
const setup = panel(baseSub({ city: "{{city}}", tz: "{{tz}}", next_run: TOKEN_TIME }), t);
const remind = panel(baseSub({ id: "u:1", kind: "user", channel_id: "2", next_run: TOKEN_TIME }), t);

console.log("Rendering readers…");
// Short dhikr, mid-count, so the square crop shows the whole message and its counter.
const READER_AT = {
  morning: { i: 11, c: 1 },
  evening: { i: 22, c: 2 },
  sleep: { i: 6, c: 0 },
  tasbih: { i: 16, c: 33 },
};
const reader = Object.fromEntries(
  Object.entries(READER_AT).map(([name, at]) => [
    name,
    renderReader({ wird: (name === "tasbih" ? "evening" : name) as never, ...at, mode: 1, lang: "en" }, t, "en"),
  ]),
);
const dua = renderReader({ wird: `c${DUA_CHAPTER}`, i: 0, c: 0, mode: 1, lang: "en" }, t, "en");

console.log("Fetching verse, tafsir and hadith in", LANGS.join(", "), "…");
const verse: Record<string, MessageData> = {};
const tafsir: Record<string, MessageData> = {};
const hadith: Record<string, MessageData> = {};
const explanation: Record<string, MessageData> = {};
for (const lang of LANGS) {
  const ui = uiLang(lang);
  const tl = translator(ui);
  verse[lang] = await verseMessage(VERSE.s, VERSE.a, lang, tl, ui);
  tafsir[lang] = await tafsirMessage(VERSE.s, VERSE.a, lang, tl, ui);
  const h = await hadithById(lang, HADITH);
  hadith[lang] = hadithMessage(h, lang, tl);
  explanation[lang] = hadithDetailMessage(h, "exp", tl);
  process.stdout.write(`${lang} `);
}
console.log();

console.log("Rendering prayer, tasbih and khatma…");
const prayer = prayerView(
  {
    name: "Casablanca, Morocco",
    lat: DEFAULT_CITY.lat,
    lon: DEFAULT_CITY.lon,
    tz: DEFAULT_CITY.tz,
    country: DEFAULT_CITY.cc,
  },
  t,
  "en",
  now,
);
const tasbih = tasbihView({ id: "1", phrase: "tasbih_hamd", goal: 100, count: 64 }, 7, "en", t);
const MEMBERS = ["11", "12", "13", "14", "15", "16", "17"];
const parts = [
  ...Array.from({ length: 9 }, (_, i) => ({ juz: i + 1, user_id: MEMBERS[i % 7]!, done: 1 })),
  ...[10, 11, 12, 14, 15, 18, 21].map((juz, i) => ({ juz, user_id: MEMBERS[i]!, done: 0 })),
];
const khatma = khatmaView(
  {
    id: 1,
    guild_id: "1",
    started_by: "11",
    status: "active",
    created_at: Math.floor(now.getTime() / 1000) - 5 * 86400,
    finished_at: null,
  },
  parts,
  "en",
  t,
);

const strings = Object.fromEntries(
  Object.entries(ALL_DICTS.en).filter(([k]) => k.startsWith("r_fast") || k === "label_tafsir_ar"),
);

const fragments = {
  builtAt: now.toISOString(),
  day,
  posts,
  setup,
  remind,
  reader,
  dua,
  verse,
  tafsir,
  hadith,
  explanation,
  prayer,
  tasbih,
  khatma,
  strings,
};

await mkdir(out("public/data/"), { recursive: true });
await writeFile(out("public/data/fragments.json"), JSON.stringify(fragments));

// ---- emoji -------------------------------------------------------------------
const all = JSON.stringify(fragments);
const codes = new Set<string>(findEmoji(all).map((e: string) => emojiCode(e)));
// The page's own copy uses none; the reader's hint and setup buttons are covered above.
await mkdir(out("public/emoji/"), { recursive: true });
for (const code of codes) {
  const file = out(`public/emoji/${code}.svg`);
  if (existsSync(file)) continue;
  const res = await fetch(`https://cdn.jsdelivr.net/gh/jdecked/twemoji@15.1.0/assets/svg/${code}.svg`);
  if (!res.ok) {
    console.warn("missing emoji", code, res.status);
    continue;
  }
  await writeFile(file, await res.text());
}
console.log(`${codes.size} emoji ready`);

// ---- pre-render into the HTML ------------------------------------------------
const lib = { planDay, prayerTimes, localParts, addDays, hijriDate, METHODS };
const plan = makePlan(lib, DEFAULT_CITY, now);
const texts = dayTexts(plan, lib, clock) as Record<string, string>;
const opts = { now: plan.nowSec, tz: DEFAULT_CITY.tz, users: USERS };

const render: Record<string, () => string> = {
  channel: () => composeChannel(fragments, plan, lib, renderMessage),
  reader: () => renderMessage(reader.morning, { ...opts, ephemeral: true, command: "athkar" }),
  output: () => renderMessage(verse.en!, { ...opts, command: "verse" }),
  cmd: () => renderMessage(reader.tasbih, { ...opts, ephemeral: true, command: "athkar" }),
};

for (const page of ["public/index.html"]) {
  const file = out(page);
  let html = await readFile(file, "utf8");
  html = html.replace(/<!--frag:([\w-]+)-->[\s\S]*?<!--\/frag-->/g, (whole, name: string) => {
    const fn = render[name];
    return fn ? `<!--frag:${name}-->${fn()}<!--/frag-->` : whole;
  });
  html = html.replace(
    /(<span data-bind="(\w+)">)[^<]*(<\/span>)/g,
    (whole, open: string, key: string, close: string) => (key in texts ? `${open}${texts[key]}${close}` : whole),
  );
  await writeFile(file, html);
}

// ---- browser bundle ------------------------------------------------------------
execFileSync(
  "npx",
  [
    "esbuild",
    "src/site/schedule.ts",
    "--bundle",
    "--format=esm",
    "--minify",
    "--target=es2022",
    "--outfile=public/js/schedule.js",
  ],
  {
    cwd: root,
    stdio: "inherit",
  },
);
console.log("Site content built.");
