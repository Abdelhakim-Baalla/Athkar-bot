import type { APIEmbed } from "discord-api-types/v10";
import { ButtonStyle } from "../discord/constants.ts";
import { WIRDS, chapterTitle, isDailyWird, wirdChapter, type WirdKey } from "../content/hisn.ts";
import type { Translator } from "../i18n/strings.ts";
import { button, COLORS, linkButton, progressBar, row, textFields, truncate, type MessageData } from "../discord/ui.ts";

/** Reader state lives entirely in the button custom_id: no database round-trip per tap. */
export interface ReaderState {
  wird: WirdKey;
  i: number; // item index
  c: number; // repetitions done for this item
  mode: 0 | 1 | 2; // 0 Arabic only · 1 + translation · 2 + transliteration
  lang: string;
}

export type ReaderAction = "tap" | "prev" | "next" | "m0" | "m1" | "m2" | "restart" | "start";

export const readerId = (action: ReaderAction, s: ReaderState) =>
  `ath:${action}:${s.wird}:${s.i}:${s.c}:${s.mode}:${s.lang}`;

export function parseReaderId(customId: string): { action: ReaderAction; state: ReaderState } | null {
  const [p, action, wird, i, c, mode, lang] = customId.split(":");
  if (p !== "ath" || !action || !wird || !lang || !wirdChapter(wird)) return null;
  const m = Number(mode);
  return {
    action: action as ReaderAction,
    state: { wird: wird as WirdKey, i: Number(i) || 0, c: Number(c) || 0, mode: m === 1 || m === 2 ? m : 0, lang },
  };
}

export function wirdTitle(wird: WirdKey, t: Translator, ui: string): { title: string; emoji: string; color: number } {
  if (isDailyWird(wird)) {
    const w = WIRDS[wird];
    return { title: t(w.title), emoji: w.emoji, color: w.color };
  }
  const ch = wirdChapter(wird)!;
  return { title: chapterTitle(ch, ui), emoji: "🤲", color: COLORS.teal };
}

/** Apply a button press to the reader state. Returns the new state, or "done" after the last item. */
export function step(action: ReaderAction, s: ReaderState): ReaderState | "done" {
  const items = wirdChapter(s.wird)!.items;
  const i = Math.min(Math.max(s.i, 0), items.length - 1);
  switch (action) {
    case "tap": {
      const c = s.c + 1;
      if (c < items[i]!.repeat) return { ...s, i, c };
      return i + 1 >= items.length ? "done" : { ...s, i: i + 1, c: 0 };
    }
    case "next":
      return i + 1 >= items.length ? "done" : { ...s, i: i + 1, c: 0 };
    case "prev":
      return { ...s, i: Math.max(0, i - 1), c: 0 };
    case "m0":
    case "m1":
    case "m2":
      return { ...s, i, mode: Number(action[1]) as 0 | 1 | 2 };
    case "restart":
    case "start":
      return { ...s, i: 0, c: 0 };
  }
}

export function renderReader(s: ReaderState, t: Translator, ui: string): MessageData {
  const chapter = wirdChapter(s.wird)!;
  const items = chapter.items;
  const i = Math.min(Math.max(s.i, 0), items.length - 1);
  const item = items[i]!;
  const { title, emoji, color } = wirdTitle(s.wird, t, ui);

  const fields: NonNullable<APIEmbed["fields"]> = [];
  if (s.mode === 1 && item.en) fields.push(...textFields(t("label_translation"), item.en, 3));
  if (s.mode === 2 && item.translit) fields.push(...textFields(t("label_translit"), item.translit, 3));
  fields.push({
    name: t("reader_progress", { i: i + 1, n: items.length }),
    value: `${progressBar(i, items.length)}${item.repeat > 1 ? `\n🔁 ${t("reader_repeat", { n: item.repeat })}` : ""}`,
  });

  const embed: APIEmbed = {
    color,
    author: { name: `${emoji} ${title}` },
    description: truncate(item.ar, 4096),
    fields,
    footer: { text: `${s.wird === "evening" ? t("evening_hint") + "\n" : ""}${t("source_hisn")}` },
  };

  const tapLabel = item.repeat > 1 ? `${s.c}/${item.repeat}` : "✓";
  return {
    embeds: [embed],
    components: [
      row(
        button(readerId("tap", { ...s, i }), tapLabel, { style: ButtonStyle.Success, emoji: "📿" }),
        button(readerId("prev", { ...s, i }), t("btn_prev"), { emoji: "◀️", disabled: i === 0 }),
        button(readerId("next", { ...s, i }), t("btn_next"), { emoji: "▶️" }),
      ),
      row(
        s.mode === 1
          ? button(readerId("m0", { ...s, i }), t("btn_arabic"), { style: ButtonStyle.Primary, emoji: "🌐" })
          : button(readerId("m1", { ...s, i }), t("btn_translation"), { emoji: "🌐", disabled: !item.en }),
        s.mode === 2
          ? button(readerId("m0", { ...s, i }), t("btn_arabic"), { style: ButtonStyle.Primary, emoji: "🔤" })
          : button(readerId("m2", { ...s, i }), t("btn_translit"), { emoji: "🔤", disabled: !item.translit }),
        linkButton(item.audio, t("btn_listen"), "🔊"),
      ),
    ],
  };
}

export function renderDone(
  s: ReaderState,
  t: Translator,
  ui: string,
  streak?: { current: number; best: number },
): MessageData {
  const { title, emoji, color } = wirdTitle(s.wird, t, ui);
  const lines = [t("done_body", { wird: title })];
  if (streak && streak.current > 0)
    lines.push("", t("streak_line", { n: streak.current }), t("best_line", { n: streak.best }));
  return {
    embeds: [{ color, author: { name: `${emoji} ${title}` }, title: t("done_title"), description: lines.join("\n") }],
    components: [row(button(readerId("restart", { ...s, i: 0, c: 0 }), t("btn_restart"), { emoji: "🔁" }))],
  };
}

/** The "Start reading" button placed on public reminder posts — opens a private reader for whoever taps it. */
export const startButton = (wird: WirdKey, lang: string, t: Translator) =>
  button(readerId("start", { wird, i: 0, c: 0, mode: 0, lang }), t("btn_start"), {
    style: ButtonStyle.Success,
    emoji: "📿",
  });
