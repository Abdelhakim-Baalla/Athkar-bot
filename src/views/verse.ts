import { ButtonStyle } from "../discord/constants.ts";
import {
  fetchAyah,
  quranEncUrl,
  recitationUrl,
  surah,
  surahLabel,
  tafsirKeyFor,
  translationInfo,
  translationKeyFor,
} from "../content/quran.ts";
import type { Translator } from "../i18n/strings.ts";
import { button, chunk, COLORS, linkButton, row, textFields, truncate, type MessageData } from "../discord/ui.ts";

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
export const arabicNumber = (n: number) => String(n).replace(/\d/g, (d) => AR_DIGITS[Number(d)]!);

export const verseId = (action: "taf" | "prev" | "next", s: number, a: number, lang: string) =>
  `qv:${action}:${s}:${a}:${lang}`;

export async function verseMessage(
  s: number,
  a: number,
  lang: string,
  t: Translator,
  ui: string,
  opts: { heading?: string } = {},
): Promise<MessageData> {
  const sur = surah(s)!;
  const key = translationKeyFor(lang);
  const ayah = await fetchAyah(key ?? tafsirKeyFor("ar").key, s, a);
  const info = key ? await translationInfo(key) : undefined;

  const fields = [];
  if (key && ayah.translation) fields.push(...textFields(info?.title ?? key, ayah.translation, 3));
  if (key && ayah.footnotes) fields.push({ name: t("label_footnotes"), value: truncate(ayah.footnotes, 1024) });

  const footer = key
    ? `QuranEnc.com — ${info?.title ?? key}${info?.version ? ` · v${info.version}` : ""}`
    : "QuranEnc.com";
  return {
    embeds: [
      {
        color: COLORS.green,
        ...(opts.heading ? { author: { name: opts.heading } } : {}),
        title: `${surahLabel(sur, ui)} · ${s}:${a}`,
        url: quranEncUrl(key ?? "arabic_moyassar", s, a, ui),
        description: truncate(`${ayah.arabic} ﴿${arabicNumber(a)}﴾`, 4096),
        fields,
        footer: { text: footer },
      },
    ],
    components: [
      row(
        button(verseId("taf", s, a, lang), t("btn_tafsir"), { emoji: "📖", style: ButtonStyle.Primary }),
        button(verseId("prev", s, a, lang), t("btn_prev"), { emoji: "◀️" }),
        button(verseId("next", s, a, lang), t("btn_next"), { emoji: "▶️" }),
        linkButton(recitationUrl(s, a), t("btn_listen"), "🔊"),
        linkButton(quranEncUrl(key ?? "arabic_moyassar", s, a, ui), t("btn_quranenc"), "🔗"),
      ),
    ],
  };
}

const TAFSIR_NAMES: Record<string, string> = {
  arabic_moyassar: "التفسير الميسر",
  arabic_mokhtasar: "المختصر في تفسير القرآن الكريم",
};

export async function tafsirMessage(
  s: number,
  a: number,
  lang: string,
  t: Translator,
  ui: string,
): Promise<MessageData> {
  const sur = surah(s)!;
  const { key, arabic } = tafsirKeyFor(lang);
  const ayah = await fetchAyah(key, s, a);
  const name = TAFSIR_NAMES[key] ?? "Al-Mukhtasar fi Tafsir al-Quran al-Karim";
  const [first = "", ...more] = chunk(ayah.translation, 3900);
  return {
    embeds: [
      {
        color: COLORS.teal,
        author: { name: `📖 ${arabic && lang !== "ar" ? t("label_tafsir_ar") : t("label_tafsir")} · ${name}` },
        title: `${surahLabel(sur, ui)} · ${s}:${a}`,
        description: more.length ? `${first} …` : first,
        footer: { text: `QuranEnc.com — ${name}` },
      },
    ],
  };
}
