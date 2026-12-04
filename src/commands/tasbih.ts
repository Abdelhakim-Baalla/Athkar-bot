import type { APIInteractionResponse } from "discord-api-types/v10";
import { ButtonStyle } from "../discord/constants.ts";
import type { Ctx } from "../interactions/context.ts";
import { button, COLORS, progressBar, respond, row, type MessageData } from "../discord/ui.ts";
import { translator, type Translator } from "../i18n/strings.ts";
import { uiLang } from "../i18n/languages.ts";

/** Short, well-known phrases of dhikr. */
export const PHRASES = {
  subhanallah: { ar: "سُبْحَانَ اللَّهِ", tr: "SubhanAllah" },
  alhamdulillah: { ar: "الْحَمْدُ لِلَّهِ", tr: "Alhamdulillah" },
  allahuakbar: { ar: "اللَّهُ أَكْبَرُ", tr: "Allahu Akbar" },
  tahlil: { ar: "لَا إِلَٰهَ إِلَّا اللَّهُ", tr: "La ilaha illa Allah" },
  istighfar: { ar: "أَسْتَغْفِرُ اللَّهَ", tr: "Astaghfirullah" },
  salawat: { ar: "اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ", tr: "Allahumma salli 'ala Muhammad" },
  tasbih_hamd: { ar: "سُبْحَانَ اللَّهِ وَبِحَمْدِهِ", tr: "SubhanAllahi wa bihamdih" },
  hawqala: { ar: "لَا حَوْلَ وَلَا قُوَّةَ إِلَّا بِاللَّهِ", tr: "La hawla wa la quwwata illa billah" },
} as const;
export type PhraseKey = keyof typeof PHRASES;
const isPhrase = (k: string): k is PhraseKey => Object.hasOwn(PHRASES, k);

interface TasbihRow {
  id: string;
  phrase: string;
  goal: number;
  count: number;
}

export function tasbihView(r: TasbihRow, people: number, lang: string, t: Translator): MessageData {
  const p = PHRASES[isPhrase(r.phrase) ? r.phrase : "subhanallah"];
  const done = r.count >= r.goal;
  return {
    embeds: [
      {
        color: done ? COLORS.green : COLORS.gold,
        author: { name: `✨ ${t("tasbih_title")}` },
        title: p.ar,
        description: [
          `*${p.tr}*`,
          "",
          `${progressBar(r.count, r.goal, 14)}  **${r.count.toLocaleString("en")}** / ${r.goal.toLocaleString("en")}`,
          `👥 ${t("tasbih_people", { n: people })}`,
          "",
          done ? `🎉 **${t("tasbih_done")}**` : t("tasbih_desc"),
        ].join("\n"),
      },
    ],
    components: [
      row(
        button(`tsb:${r.id}:${lang}`, uiLang(lang) === "ar" ? p.ar : p.tr, {
          style: done ? ButtonStyle.Secondary : ButtonStyle.Success,
          emoji: "📿",
          disabled: done,
        }),
      ),
    ],
  };
}

export async function tasbihCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  const { lang, t } = await ctx.lang();
  const phrase = String(ctx.options.phrase ?? "subhanallah");
  const goal = Math.min(100_000, Math.max(10, Number(ctx.options.goal ?? 100)));
  const row: TasbihRow = { id: ctx.i.id, phrase: isPhrase(phrase) ? phrase : "subhanallah", goal, count: 0 };
  await ctx.env.DB.prepare("INSERT INTO tasbih (id, guild_id, phrase, goal, created_by) VALUES (?, ?, ?, ?, ?)")
    .bind(row.id, ctx.guildId, row.phrase, row.goal, ctx.userId)
    .run();
  return respond.message(tasbihView(row, 0, lang, t));
}

export async function tasbihComponent(ctx: Ctx): Promise<APIInteractionResponse> {
  const [, id = "", lang = "en"] = ctx.customId.split(":");
  const t = translator(uiLang(lang));
  const db = ctx.env.DB;
  // Atomic increment; stops exactly at the goal even with many people tapping at once.
  let r = await db
    .prepare("UPDATE tasbih SET count = count + 1 WHERE id = ? AND count < goal RETURNING id, phrase, goal, count")
    .bind(id)
    .first<TasbihRow>();
  if (r) {
    await db.batch([
      db
        .prepare(
          "INSERT INTO tasbih_users (tasbih_id, user_id, count) VALUES (?, ?, 1) ON CONFLICT DO UPDATE SET count = count + 1",
        )
        .bind(id, ctx.userId),
      db
        .prepare(
          "INSERT INTO user_stats (user_id, tasbih_total) VALUES (?, 1) ON CONFLICT DO UPDATE SET tasbih_total = tasbih_total + 1",
        )
        .bind(ctx.userId),
    ]);
  } else {
    r = await db.prepare("SELECT id, phrase, goal, count FROM tasbih WHERE id = ?").bind(id).first<TasbihRow>();
    if (!r) return ctx.whisper("unknown_action");
  }
  const people =
    (await db.prepare("SELECT COUNT(*) AS n FROM tasbih_users WHERE tasbih_id = ?").bind(id).first<number>("n")) ?? 0;
  return respond.update(tasbihView(r, people, lang, t));
}
