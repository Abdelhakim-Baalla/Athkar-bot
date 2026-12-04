import type { APIInteractionResponse } from "discord-api-types/v10";
import { WIRDS, isDailyWird } from "../content/hisn.ts";
import { localDay } from "../content/time.ts";
import type { Ctx } from "../interactions/context.ts";
import { eraseUser, userStats } from "../storage/db.ts";
import { ButtonStyle } from "../discord/constants.ts";
import { button, COLORS, linkButton, respond, row } from "../discord/ui.ts";
import { GITHUB_URL, inviteUrl, SITE_URL } from "../discord/links.ts";
import { streaks } from "../storage/streaks.ts";

export async function meCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  const { t } = await ctx.lang();
  const db = ctx.env.DB;
  const today = localDay(new Date(), await ctx.timezone());
  const { results } = await db
    .prepare("SELECT wird, day FROM completions WHERE user_id = ? ORDER BY day DESC LIMIT 3000")
    .bind(ctx.userId)
    .all<{ wird: string; day: string }>();
  const byWird = new Map<string, string[]>();
  for (const r of results) byWird.set(r.wird, [...(byWird.get(r.wird) ?? []), r.day]);

  const lines: string[] = [];
  for (const [key, w] of Object.entries(WIRDS)) {
    const days = byWird.get(key);
    if (!days?.length || !isDailyWird(key)) continue;
    const s = streaks(days, today);
    lines.push(
      t("me_streak_row", { emoji: w.emoji, wird: t(w.title), cur: s.current, best: s.best, total: days.length }),
    );
  }
  const stats = await userStats(db, ctx.userId);
  if (!lines.length) lines.push(t("me_none"));
  lines.push("", t("me_tasbih", { n: stats.tasbih_total.toLocaleString("en") }), t("me_juz", { n: stats.juz_read }));

  return respond.message(
    {
      embeds: [
        {
          color: COLORS.teal,
          title: `🌱 ${t("me_title")}`,
          description: lines.join("\n"),
          footer: { text: t("me_private") },
        },
      ],
      components: [row(button("me:erase", t("btn_erase"), { emoji: "🗑️" }))],
    },
    true,
  );
}

/** "Delete my data": ask once, then erase. It always acts on whoever pressed the button. */
export async function meComponent(ctx: Ctx): Promise<APIInteractionResponse> {
  const { t } = await ctx.lang();
  const action = ctx.customId.split(":")[1];
  if (action === "erase") {
    return respond.update({
      embeds: [{ color: COLORS.rose, title: `🗑️ ${t("erase_title")}`, description: t("erase_confirm") }],
      components: [
        row(button("me:erase!", t("btn_erase_yes"), { style: ButtonStyle.Danger }), button("me:keep", t("btn_keep"))),
      ],
    });
  }
  if (action === "erase!") {
    await eraseUser(ctx.env.DB, ctx.userId);
    return respond.update({ embeds: [{ color: COLORS.gray, description: `✅ ${t("erase_done")}` }], components: [] });
  }
  return respond.update({ embeds: [{ color: COLORS.gray, description: t("erase_kept") }], components: [] });
}

export async function helpCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  const { t } = await ctx.lang();
  return respond.message(
    {
      embeds: [{ color: COLORS.green, title: `📿 ${t("help_title")}`, description: t("help_body") }],
      components: [
        row(
          linkButton(inviteUrl(ctx.env.DISCORD_APPLICATION_ID), t("btn_invite"), "➕"),
          linkButton(SITE_URL, t("btn_website"), "🌐"),
          linkButton(GITHUB_URL, t("btn_github"), "💻"),
        ),
      ],
    },
    true,
  );
}

export async function aboutCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  const { t } = await ctx.lang();
  return respond.message({
    embeds: [{ color: COLORS.gold, title: `ℹ️ ${t("about_title")}`, description: t("about_body") }],
    components: [
      row(
        linkButton("https://quranenc.com", "QuranEnc", "📖"),
        linkButton("https://hadeethenc.com", "HadeethEnc", "📜"),
        linkButton("https://islamhouse.com", "IslamHouse", "🏛️"),
        linkButton("https://www.hisnmuslim.com", "Hisn al-Muslim", "🤲"),
        linkButton(GITHUB_URL, t("btn_github"), "💻"),
      ),
    ],
  });
}
