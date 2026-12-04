import type { APIInteractionResponse, APIEmbed } from "discord-api-types/v10";
import { ButtonStyle } from "../discord/constants.ts";
import { resolvePlace } from "../content/geo.ts";
import { METHODS } from "../content/prayer.ts";
import type { Ctx } from "../interactions/context.ts";
import { FEATURES, featureColumn, guildSubId, userSubId, type Feature, type Sub } from "../storage/db.ts";
import { button, COLORS, linkButton, respond, row, ts, type MessageData } from "../discord/ui.ts";
import { inviteUrl } from "../discord/links.ts";
import { translator, type Key, type Translator } from "../i18n/strings.ts";
import { isSupportedLang, localeToLang, nativeName, uiLang } from "../i18n/languages.ts";
import { updateSub } from "../reminders/scheduler.ts";

const FEATURE_UI: Record<Feature, { key: Key; emoji: string }> = {
  morning: { key: "feat_morning", emoji: "☀️" },
  evening: { key: "feat_evening", emoji: "🌙" },
  verse: { key: "feat_verse", emoji: "📖" },
  hadith: { key: "feat_hadith", emoji: "📜" },
  friday: { key: "feat_friday", emoji: "🕌" },
  fasting: { key: "feat_fasting", emoji: "🌘" },
  prayers: { key: "feat_prayers", emoji: "🔔" },
};

export function panel(sub: Sub, t: Translator): MessageData {
  const isGuild = sub.kind === "guild";
  const k = isGuild ? "g" : "u";
  const lines: string[] = [];
  if (sub.channel_id) lines.push(isGuild ? t("setup_channel", { channel: `<#${sub.channel_id}>` }) : t("setup_dm"));
  else lines.push(isGuild ? t("setup_no_channel") : t("setup_off"));
  lines.push(sub.lat != null ? t("setup_city", { city: sub.city ?? "?", tz: sub.tz }) : t("setup_no_city"));
  lines.push(t("setup_lang", { lang: nativeName(sub.lang ?? "en") }));
  if (isGuild && sub.role_id) lines.push(t("setup_role", { role: `<@&${sub.role_id}>` }));
  if (sub.channel_id && sub.next_run) lines.push(t("setup_next", { when: ts(sub.next_run, "R") }));

  const embed: APIEmbed = {
    color: COLORS.green,
    title: `⚙️ ${t(isGuild ? "setup_title" : "remind_title")}`,
    description: [
      ...lines,
      "",
      `-# ${t(sub.lat != null ? "times_with_city" : "times_without_city")}`,
      "",
      t("setup_hint"),
    ].join("\n"),
  };
  const toggle = (f: Feature) => {
    const on = !!sub[featureColumn(f)];
    const needsCity = f === "prayers" && sub.lat == null;
    return button(`cfg:${k}:${f}`, t(FEATURE_UI[f].key), {
      style: on && !needsCity ? ButtonStyle.Success : ButtonStyle.Secondary,
      emoji: FEATURE_UI[f].emoji,
      disabled: needsCity || !sub.channel_id,
    });
  };
  const [a, b, c, d, e, f, g] = FEATURES.map(toggle);
  const last = sub.channel_id
    ? button(`cfg:${k}:off`, t("btn_turn_off"), { style: ButtonStyle.Danger, emoji: "⏹️" })
    : isGuild
      ? null
      : button(`cfg:u:on`, t("btn_turn_on_dm"), { style: ButtonStyle.Primary, emoji: "📨" });
  return {
    embeds: [embed],
    components: [row(a!, b!, c!, d!), row(e!, f!, g!, ...(last ? [last] : []))],
  };
}

/** Options shared by /setup and /settings: city, language, Asr method, Hijri offset, calculation method. */
async function commonPatch(ctx: Ctx, ui: string): Promise<{ patch: Partial<Sub>; error?: Key }> {
  const o = ctx.options;
  const patch: Partial<Sub> = {};
  if (typeof o.city === "string" && o.city.trim()) {
    const place = await resolvePlace(o.city, ui);
    if (!place) return { patch, error: "city_not_found" };
    Object.assign(patch, { city: place.name, country: place.cc, lat: place.lat, lon: place.lon, tz: place.tz });
  }
  if (typeof o.language === "string" && isSupportedLang(o.language)) patch.lang = o.language;
  if (typeof o.asr === "string") patch.asr_hanafi = o.asr === "hanafi" ? 1 : 0;
  if (typeof o.hijri_offset === "number") patch.hijri_offset = Math.max(-2, Math.min(2, Math.trunc(o.hijri_offset)));
  if (typeof o.method === "string") patch.method = o.method === "auto" || !METHODS[o.method] ? null : o.method;
  return { patch };
}

export async function setupCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  if (!ctx.guildId) return ctx.whisper("guild_only");
  if (!ctx.canManageGuild()) return ctx.whisper("need_manage");
  const guildId = ctx.guildId;
  return ctx.defer(respond.defer(true), async () => {
    const { guild } = await ctx.settings();
    const { ui: ui0 } = await ctx.lang();
    const { patch, error } = await commonPatch(ctx, ui0);
    if (error) return { content: translator(ui0)(error) };
    if (typeof ctx.options.channel === "string") patch.channel_id = ctx.options.channel;
    if (typeof ctx.options.role === "string") patch.role_id = ctx.options.role;
    if (!guild?.lang && !patch.lang) patch.lang = localeToLang(ctx.i.guild_locale);
    patch.fails = 0;

    const sub = await updateSub(ctx.env, guildSubId(guildId), patch);
    const t = translator(uiLang(sub.lang));
    const view = panel(sub, t);
    // Prove we can post in the chosen channel right away, instead of failing silently at 6am.
    if (patch.channel_id) {
      const hello = await ctx.rest.sendMessage(patch.channel_id, {
        embeds: [{ color: COLORS.green, description: `✅ ${t("setup_title")}\n${t("setup_here")}` }],
        allowed_mentions: { parse: [] },
      });
      if (!hello.ok) {
        // Often the app was added from the App Directory without its bot user: offer the full invite.
        view.content = `⚠️ ${t("setup_cant_post")}`;
        view.components = [
          ...(view.components ?? []),
          row(linkButton(inviteUrl(ctx.env.DISCORD_APPLICATION_ID), t("btn_invite"), "➕")),
        ];
      }
    }
    return view;
  });
}

export async function remindCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  return ctx.defer(respond.defer(true), async () => {
    const { user } = await ctx.settings();
    const { lang, t } = await ctx.lang();
    if (user?.channel_id) return panel(user, t);
    return enableDm(ctx, lang, t);
  });
}

async function enableDm(ctx: Ctx, lang: string, t: Translator): Promise<MessageData> {
  const dm = await ctx.rest.createDM(ctx.userId);
  const hello = dm.ok
    ? await ctx.rest.sendMessage(dm.data.id, {
        embeds: [{ color: COLORS.green, title: `⚙️ ${t("remind_title")}`, description: t("remind_desc") }],
      })
    : dm;
  if (!dm.ok || !hello.ok) return { content: `⚠️ ${t("remind_dm_failed")}` };
  const { user } = await ctx.settings();
  const sub = await updateSub(ctx.env, userSubId(ctx.userId), {
    channel_id: dm.data.id,
    lang: user?.lang ?? lang,
    fails: 0,
  });
  const view = panel(sub, t);
  if (sub.lat == null) view.content = `💡 ${t("remind_need_city")}`;
  return view;
}

export async function settingsCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  const { ui: ui0 } = await ctx.lang();
  const { patch, error } = await commonPatch(ctx, ui0);
  if (error) return ctx.whisper(error);
  const { user } = await ctx.settings();
  const sub = Object.keys(patch).length ? await updateSub(ctx.env, userSubId(ctx.userId), patch) : user;
  const { t } = await ctx.lang(sub?.lang ?? null);
  const lines = [
    t("settings_lang", { lang: nativeName(sub?.lang ?? (await ctx.lang()).lang) }),
    sub?.lat != null ? t("settings_city", { city: `${sub.city} · ${sub.tz}` }) : t("settings_city_none"),
    t("settings_asr", { asr: t(sub?.asr_hanafi ? "asr_hanafi" : "asr_standard") }),
    t("settings_hijri", { n: sub?.hijri_offset ?? 0 }),
  ];
  return respond.message(
    {
      ...(Object.keys(patch).length ? { content: t("settings_saved") } : {}),
      embeds: [{ color: COLORS.teal, title: `👤 ${t("settings_title")}`, description: lines.join("\n") }],
    },
    true,
  );
}

export async function configComponent(ctx: Ctx): Promise<APIInteractionResponse> {
  const [, kind, action = ""] = ctx.customId.split(":");
  const isGuild = kind === "g";
  if (isGuild && (!ctx.guildId || !ctx.canManageGuild())) return ctx.whisper("need_manage");
  const id = isGuild ? guildSubId(ctx.guildId!) : userSubId(ctx.userId);
  const { guild, user } = await ctx.settings();
  const current = isGuild ? guild : user;
  const t = translator(uiLang(current?.lang));

  if (action === "on" && !isGuild) {
    return ctx.defer(respond.deferUpdate(), () => enableDm(ctx, current?.lang ?? "en", t));
  }
  if (!current) return ctx.whisper("unknown_action");
  if (action === "off") return respond.update(panel(await updateSub(ctx.env, id, { channel_id: null }), t));
  if (!(FEATURES as readonly string[]).includes(action)) return ctx.whisper("unknown_action");
  const col = featureColumn(action as Feature);
  const sub = await updateSub(ctx.env, id, { [col]: current[col] ? 0 : 1 });
  return respond.update(panel(sub, t));
}
