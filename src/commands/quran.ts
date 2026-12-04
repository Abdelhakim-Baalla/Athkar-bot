import type { APIInteractionResponse } from "discord-api-types/v10";
import { ayahAt, searchSurahs, stepAyah, surah, TOTAL_AYAHS } from "../content/quran.ts";
import type { Ctx } from "../interactions/context.ts";
import { respond } from "../discord/ui.ts";
import { translator } from "../i18n/strings.ts";
import { uiLang } from "../i18n/languages.ts";
import { tafsirMessage, verseMessage } from "../views/verse.ts";
import { languageAutocomplete, languageOption } from "./common.ts";

export async function verseCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  const { lang, ui, t } = await ctx.lang(languageOption(ctx));
  const s = Number(ctx.options.surah ?? 0);
  let pos: { s: number; a: number };
  if (!s) {
    pos = ayahAt(Math.floor(Math.random() * TOTAL_AYAHS));
  } else {
    const sur = surah(s);
    if (!sur) return ctx.whisper("surah_unknown");
    const a = Number(ctx.options.ayah ?? 1);
    if (a < 1 || a > sur.ayahs)
      return respond.message({ content: t("ayah_out_of_range", { surah: sur.en, n: sur.ayahs }) }, true);
    pos = { s, a };
  }
  return ctx.defer(respond.defer(), () => verseMessage(pos.s, pos.a, lang, t, ui));
}

export async function verseAutocomplete(ctx: Ctx): Promise<APIInteractionResponse> {
  if (ctx.focused.name === "language") return languageAutocomplete(ctx);
  const { ui } = await ctx.lang();
  return respond.choices(
    searchSurahs(ctx.focused.value).map((s) => ({
      name: ui === "ar" ? `${s.n}. سورة ${s.ar} (${s.ayahs})` : `${s.n}. ${s.en} — ${s.meaning} · ${s.ar}`,
      value: s.n,
    })),
  );
}

export async function verseComponent(ctx: Ctx): Promise<APIInteractionResponse> {
  const [, action, sRaw, aRaw, lang = "en"] = ctx.customId.split(":");
  const s = Number(sRaw);
  const a = Number(aRaw);
  const sur = surah(s);
  if (!sur || a < 1 || a > sur.ayahs) return ctx.whisper("unknown_action");
  const ui = uiLang(lang);
  const t = translator(ui);

  if (action === "taf") return ctx.defer(respond.defer(true), () => tafsirMessage(s, a, lang, t, ui));

  const next = stepAyah(s, a, action === "prev" ? -1 : 1);
  // Navigate in place for the person who asked; everyone else gets a private copy.
  return ctx.isOwnMessage
    ? ctx.defer(respond.deferUpdate(), () => verseMessage(next.s, next.a, lang, t, ui))
    : ctx.defer(respond.defer(true), () => verseMessage(next.s, next.a, lang, t, ui));
}
