import { randomHadith } from "../content/hadith.ts";
import { featuredItem, WIRDS, wirdChapter } from "../content/hisn.ts";
import { prayerKey } from "../content/prayer.ts";
import { ayahAt, quranEncUrl, TOTAL_AYAHS, translationKeyFor } from "../content/quran.ts";
import { hashString, seededRandom } from "../content/text.ts";
import { addDays, hijriDate } from "../content/time.ts";
import type { Sub } from "../storage/db.ts";
import type { MessageBody } from "../discord/rest.ts";
import { COLORS, linkButton, NO_MENTIONS, row, textFields, truncate, type MessageData } from "../discord/ui.ts";
import { translator, type Key, type Translator } from "../i18n/strings.ts";
import { resolveLang, uiLang } from "../i18n/languages.ts";
import type { PlannedEvent } from "./plan.ts";
import { startButton } from "../views/athkar.ts";
import { hadithMessage } from "../views/hadith.ts";
import { verseMessage } from "../views/verse.ts";

/**
 * Per-run memo: every target that shares a language reuses the same verse /
 * hadith of the day, and we count outbound subrequests against the budget.
 */
export class ContentMemo {
  subrequests = 0;
  private cache = new Map<string, Promise<unknown>>();
  get<T>(key: string, cost: number, make: () => Promise<T>): Promise<T> {
    let hit = this.cache.get(key) as Promise<T> | undefined;
    if (!hit) {
      this.subrequests += cost;
      hit = make();
      hit.catch(() => this.cache.delete(key));
      this.cache.set(key, hit);
    }
    return hit;
  }
}

const dayNumber = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

/** Same verse/hadith of the day for everyone (on a given local day), so results are shared and cached. */
export const verseOfTheDay = (day: string) =>
  ayahAt(Math.floor(seededRandom(hashString(`verse:${day}`))() * TOTAL_AYAHS));

function withMention(sub: Sub, body: MessageData): MessageBody {
  const base = { ...body, allowed_mentions: NO_MENTIONS } as MessageBody;
  if (sub.kind === "guild" && sub.role_id) {
    base.content = `<@&${sub.role_id}>${body.content ? ` ${body.content}` : ""}`;
    base.allowed_mentions = { parse: [], roles: [sub.role_id] };
  }
  return base;
}

function athkarPost(ev: PlannedEvent, lang: string, t: Translator, ui: string): MessageData {
  const wird = ev.event === "morning" ? "morning" : "evening";
  const w = WIRDS[wird];
  const item = featuredItem(wirdChapter(wird)!, dayNumber(ev.day));
  return {
    embeds: [
      {
        color: w.color,
        author: { name: `${w.emoji} ${t(w.title)}` },
        title: t(wird === "morning" ? "r_morning_body" : "r_evening_body"),
        description: `**${t("r_featured")}**\n${truncate(item.ar, 3800)}`,
        fields: [
          ...(ui !== "ar" && item.en ? textFields(t("label_translation"), item.en, 2) : []),
          ...(item.repeat > 1 ? [{ name: "​", value: `🔁 ${t("reader_repeat", { n: item.repeat })}` }] : []),
        ],
        footer: { text: t("source_hisn") },
      },
    ],
    components: [row(startButton(wird, lang, t), linkButton(item.audio, t("btn_listen"), "🔊"))],
  };
}

const FAST_KEYS = {
  monday: "r_fast_monday",
  thursday: "r_fast_thursday",
  white: "r_fast_white",
  arafah: "r_fast_arafah",
  tasua: "r_fast_tasua",
  ashura: "r_fast_ashura",
} as const satisfies Record<string, Key>;

export async function buildReminder(sub: Sub, ev: PlannedEvent, memo: ContentMemo): Promise<MessageBody> {
  const lang = resolveLang(sub.lang, null, null);
  const ui = uiLang(lang);
  const t = translator(ui);

  switch (ev.event) {
    case "morning":
    case "evening":
      return withMention(sub, athkarPost(ev, lang, t, ui));

    case "verse": {
      const { s, a } = verseOfTheDay(ev.day);
      const msg = await memo.get(`verse:${lang}:${ev.day}`, 2, () =>
        verseMessage(s, a, lang, t, ui, { heading: t("r_verse_title") }),
      );
      return withMention(sub, msg);
    }

    case "hadith": {
      const msg = await memo.get(`hadith:${lang}:${ev.day}`, 4, async () => {
        const h = await randomHadith(lang, seededRandom(hashString(`hadith:${ev.day}`)));
        return hadithMessage(h, lang, t, { heading: t("r_hadith_title") });
      });
      return withMention(sub, msg);
    }

    case "friday": {
      const key = translationKeyFor(lang) ?? "arabic_moyassar";
      return withMention(sub, {
        embeds: [{ color: COLORS.gold, title: t("r_friday_title"), description: t("r_friday_body") }],
        components: [row(linkButton(quranEncUrl(key, 18, 1, ui), ui === "ar" ? "سورة الكهف" : "Surah Al-Kahf", "📖"))],
      });
    }

    case "friday_asr":
      return withMention(sub, {
        embeds: [{ color: COLORS.gold, title: t("r_friday_asr_title"), description: t("r_friday_asr_body") }],
      });

    case "fast": {
      const [y, m, d] = ev.day.split("-").map(Number) as [number, number, number];
      const tomorrow = addDays(y, m, d, 1);
      const month = hijriDate(tomorrow.year, tomorrow.month, tomorrow.day, sub.hijri_offset ?? 0, ui).monthName;
      const lines = (ev.fast ?? []).map((r) => t(FAST_KEYS[r], { month }));
      return withMention(sub, {
        embeds: [{ color: COLORS.night, title: t("r_fast_title"), description: lines.join("\n") }],
      });
    }

    default: {
      if (ev.prayer) {
        return withMention(sub, {
          content: t("r_prayer", { prayer: t(prayerKey(ev.prayer)), city: sub.city ?? sub.tz }),
        });
      }
      throw new Error(`unknown event ${ev.event}`);
    }
  }
}
