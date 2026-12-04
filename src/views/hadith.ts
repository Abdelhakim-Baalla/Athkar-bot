import type { APIEmbed } from "discord-api-types/v10";
import { ButtonStyle } from "../discord/constants.ts";
import { hadeethEncUrl, type Hadith } from "../content/hadith.ts";
import type { Translator } from "../i18n/strings.ts";
import { button, COLORS, linkButton, row, textFields, truncate, type MessageData } from "../discord/ui.ts";

export const hadithId = (action: "exp" | "ben" | "rnd", idOrCat: string, lang: string) =>
  `hd:${action}:${idOrCat}:${lang}`;

export function hadithMessage(
  h: Hadith,
  requestedLang: string,
  t: Translator,
  opts: { heading?: string; category?: string } = {},
): MessageData {
  const isAr = h.lang === "ar";
  const fields: NonNullable<APIEmbed["fields"]> = [];
  if (!isAr && h.hadeeth_ar) fields.push(...textFields(t("label_arabic"), h.hadeeth_ar, 2));
  if (h.grade) fields.push({ name: t("label_grade"), value: truncate(h.grade, 1024), inline: true });
  if (h.attribution) fields.push({ name: t("label_attribution"), value: truncate(h.attribution, 1024), inline: true });
  if (h.lang !== requestedLang && requestedLang !== "en")
    fields.push({ name: "​", value: `*${t("hadith_lang_fallback")}*` });

  return {
    embeds: [
      {
        color: COLORS.gold,
        ...(opts.heading ? { author: { name: opts.heading } } : {}),
        title: truncate(h.title, 256),
        url: hadeethEncUrl(h.lang, h.id),
        description: truncate(h.hadeeth, 4096),
        fields,
        footer: { text: t("hadith_footer") },
      },
    ],
    components: [
      row(
        button(hadithId("exp", h.id, requestedLang), t("btn_explanation"), { emoji: "💡", style: ButtonStyle.Primary }),
        button(hadithId("ben", h.id, requestedLang), t("btn_benefits"), { emoji: "🌿" }),
        button(hadithId("rnd", opts.category ?? "0", requestedLang), t("btn_another"), { emoji: "🎲" }),
        linkButton(hadeethEncUrl(h.lang, h.id), t("btn_hadeethenc"), "🔗"),
      ),
    ],
  };
}

export function hadithDetailMessage(h: Hadith, kind: "exp" | "ben", t: Translator): MessageData {
  const body =
    kind === "exp"
      ? h.explanation
      : (h.hints ?? [])
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x) => `• ${x}`)
          .join("\n");
  return {
    embeds: [
      {
        color: kind === "exp" ? COLORS.teal : COLORS.green,
        author: {
          name: `${kind === "exp" ? "💡" : "🌿"} ${t(kind === "exp" ? "label_explanation" : "label_benefits")}`,
        },
        title: truncate(h.title, 256),
        url: hadeethEncUrl(h.lang, h.id),
        description: truncate(body || "—", 4096),
        footer: { text: t("hadith_footer") },
      },
    ],
  };
}
