import type { APIInteractionResponse } from "discord-api-types/v10";
import { hadithById, randomHadith, searchCategories } from "../content/hadith.ts";
import type { Ctx } from "../interactions/context.ts";
import { respond } from "../discord/ui.ts";
import { translator } from "../i18n/strings.ts";
import { uiLang } from "../i18n/languages.ts";
import { hadithDetailMessage, hadithMessage } from "../views/hadith.ts";
import { languageAutocomplete, languageOption } from "./common.ts";

const validCategory = (v: unknown) => (typeof v === "string" && /^\d+$/.test(v) && v !== "0" ? v : undefined);

export async function hadithCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  const { lang, t } = await ctx.lang(languageOption(ctx));
  const category = validCategory(ctx.options.topic);
  return ctx.defer(respond.defer(), async () =>
    hadithMessage(await randomHadith(lang, Math.random, category), lang, t, { category }),
  );
}

export async function hadithAutocomplete(ctx: Ctx): Promise<APIInteractionResponse> {
  if (ctx.focused.name === "language") return languageAutocomplete(ctx);
  const { lang } = await ctx.lang(languageOption(ctx));
  const cats = await searchCategories(lang, ctx.focused.value);
  return respond.choices(cats.map((c) => ({ name: `${c.title} (${c.hadeeths_count})`, value: c.id })));
}

export async function hadithComponent(ctx: Ctx): Promise<APIInteractionResponse> {
  const [, action, ref = "0", lang = "en"] = ctx.customId.split(":");
  const t = translator(uiLang(lang));
  if (action === "exp" || action === "ben") {
    if (!/^\d+$/.test(ref)) return ctx.whisper("unknown_action");
    return ctx.defer(respond.defer(true), async () => hadithDetailMessage(await hadithById(lang, ref), action, t));
  }
  if (action === "rnd") {
    const category = validCategory(ref);
    const work = async () => hadithMessage(await randomHadith(lang, Math.random, category), lang, t, { category });
    return ctx.isOwnMessage ? ctx.defer(respond.deferUpdate(), work) : ctx.defer(respond.defer(true), work);
  }
  return ctx.whisper("unknown_action");
}
