import type { APIInteractionResponse } from "discord-api-types/v10";
import {
  chapterById,
  chapterTitle,
  isDailyWird,
  searchChapters,
  wirdChapter,
  type DailyWird,
  type WirdKey,
} from "../content/hisn.ts";
import { localDay, localParts } from "../content/time.ts";
import type { Ctx } from "../interactions/context.ts";
import { completionDays, recordCompletion } from "../storage/db.ts";
import { respond, row, textFields, truncate, type MessageData } from "../discord/ui.ts";
import { translator, type Translator } from "../i18n/strings.ts";
import { uiLang } from "../i18n/languages.ts";
import { streaks } from "../storage/streaks.ts";
import { parseReaderId, renderDone, renderReader, startButton, step, wirdTitle } from "../views/athkar.ts";

/** Pick a sensible default wird from the local hour. */
export function defaultWird(hour: number): DailyWird {
  if (hour >= 3 && hour < 12) return "morning";
  if (hour >= 12 && hour < 21) return "evening";
  return "sleep";
}

/** Public card that lets anyone open their own private reader. */
export function shareCard(wird: WirdKey, lang: string, t: Translator, ui: string): MessageData {
  const chapter = wirdChapter(wird)!;
  const first = chapter.items[0]!;
  const { title, emoji, color } = wirdTitle(wird, t, ui);
  return {
    embeds: [
      {
        color,
        author: { name: `${emoji} ${title}` },
        description: truncate(first.ar, 4096),
        fields: ui !== "ar" && first.en ? textFields(t("label_translation"), first.en, 2) : [],
        footer: { text: `${t("reader_progress", { i: 1, n: chapter.items.length })} · ${t("source_hisn")}` },
      },
    ],
    components: [row(startButton(wird, lang, t))],
  };
}

export async function athkarCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  const { lang, ui, t } = await ctx.lang();
  let wird = String(ctx.options.type ?? "");
  if (!isDailyWird(wird)) wird = defaultWird(localParts(new Date(), await ctx.timezone()).hour);
  if (ctx.options.share === true) return respond.message(shareCard(wird as WirdKey, lang, t, ui));
  return respond.message(renderReader({ wird: wird as WirdKey, i: 0, c: 0, mode: 0, lang }, t, ui), true);
}

export async function duaCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  const { lang, ui, t } = await ctx.lang();
  const raw = String(ctx.options.topic ?? "");
  const chapter = /^\d+$/.test(raw) ? chapterById(Number(raw)) : searchChapters(raw, 1)[0];
  if (!chapter) return ctx.whisper("dua_not_found");
  const wird = `c${chapter.id}` as WirdKey;
  if (ctx.options.share === true) return respond.message(shareCard(wird, lang, t, ui));
  return respond.message(renderReader({ wird, i: 0, c: 0, mode: 0, lang }, t, ui), true);
}

export async function duaAutocomplete(ctx: Ctx): Promise<APIInteractionResponse> {
  const { ui } = await ctx.lang();
  const results = searchChapters(ctx.focused.value);
  return respond.choices(
    results.map((c) => ({
      name: ui === "ar" ? c.title.ar : `${chapterTitle(c, "en")} · ${c.title.ar}`,
      value: String(c.id),
    })),
  );
}

export async function athkarComponent(ctx: Ctx): Promise<APIInteractionResponse> {
  const parsed = parseReaderId(ctx.customId);
  if (!parsed) return ctx.whisper("unknown_action");
  const { action, state } = parsed;
  const ui = uiLang(state.lang);
  const t = translator(ui);

  // "Start" lives on public posts: open a fresh private reader for whoever tapped.
  if (action === "start") return respond.message(renderReader(step("start", state) as typeof state, t, ui), true);

  const next = step(action, state);
  if (next !== "done") return respond.update(renderReader(next, t, ui));

  let streak: { current: number; best: number } | undefined;
  if (isDailyWird(state.wird)) {
    const today = localDay(new Date(), await ctx.timezone());
    await recordCompletion(ctx.env.DB, ctx.userId, state.wird, today);
    streak = streaks(await completionDays(ctx.env.DB, ctx.userId, state.wird), today);
  }
  return respond.update(renderDone(state, t, ui, streak));
}
