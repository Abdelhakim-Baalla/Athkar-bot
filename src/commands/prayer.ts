import { Coordinates, Qibla } from "adhan";
import type { APIInteractionResponse } from "discord-api-types/v10";
import { decodePlace, encodePlace, placeLabel, resolvePlace, searchPlaces, type Place } from "../content/geo.ts";
import { METHODS, PRAYERS, prayerKey, prayerTimes, SALAH, type PrayerName } from "../content/prayer.ts";
import { addDays, formatCivilDate, formatClock, formatHijri, hijriDate, localParts } from "../content/time.ts";
import type { Ctx } from "../interactions/context.ts";
import { userSubId } from "../storage/db.ts";
import { COLORS, respond, ts, type MessageData } from "../discord/ui.ts";
import type { Translator } from "../i18n/strings.ts";
import { updateSub } from "../reminders/scheduler.ts";

export interface PrayerPlace {
  name: string;
  lat: number;
  lon: number;
  tz: string;
  country: string | null;
  method?: string | null;
  hanafi?: boolean;
  hijriOffset?: number;
}

/** Next obligatory prayer after `now` (rolls over to tomorrow's Fajr). */
export function nextPrayer(p: PrayerPlace, now: Date): { name: Exclude<PrayerName, "sunrise">; at: Date } {
  const lp = localParts(now, p.tz);
  const opts = { country: p.country, method: p.method, hanafi: p.hanafi };
  const today = prayerTimes(p.lat, p.lon, lp, opts).times;
  for (const name of SALAH) if (today[name] > now) return { name, at: today[name] };
  const tomorrow = addDays(lp.year, lp.month, lp.day, 1);
  return { name: "fajr", at: prayerTimes(p.lat, p.lon, tomorrow, opts).times.fajr };
}

export function prayerView(p: PrayerPlace, t: Translator, ui: string, now = new Date()): MessageData {
  const lp = localParts(now, p.tz);
  const { method, times } = prayerTimes(p.lat, p.lon, lp, { country: p.country, method: p.method, hanafi: p.hanafi });
  const next = nextPrayer(p, now);
  const hijri = hijriDate(lp.year, lp.month, lp.day, p.hijriOffset ?? 0, ui);
  const qibla = Math.round(Qibla(new Coordinates(p.lat, p.lon)));

  return {
    embeds: [
      {
        color: COLORS.green,
        title: `🕌 ${t("prayer_title", { city: p.name })}`,
        description: [
          `📅 ${formatCivilDate(now, p.tz, ui)}`,
          `🌙 ${formatHijri(hijri, ui)}`,
          "",
          `⏳ ${t("prayer_next", { name: t(prayerKey(next.name)), rel: ts(next.at.getTime() / 1000, "R") })}`,
        ].join("\n"),
        fields: PRAYERS.map((name) => ({
          name: `${name === next.name && times[name].getTime() === next.at.getTime() ? "▶ " : ""}${t(prayerKey(name))}`,
          value: `**${formatClock(times[name], p.tz)}**`,
          inline: true,
        })),
        footer: {
          text: `${t("prayer_method", { method: METHODS[method]!.label, asr: t(p.hanafi ? "asr_hanafi" : "asr_standard") })} · 🧭 Qibla ${qibla}° · ${p.tz}`,
        },
      },
    ],
  };
}

export async function prayerCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  const { ui, t } = await ctx.lang();
  const { user, guild } = await ctx.settings();
  const cityOpt = typeof ctx.options.city === "string" ? ctx.options.city.trim() : "";

  let place: PrayerPlace | null = null;
  let savedNote = "";
  if (cityOpt) {
    const found: Place | null = await resolvePlace(cityOpt, ui);
    if (!found) return ctx.whisper("city_not_found");
    place = { name: found.name, lat: found.lat, lon: found.lon, tz: found.tz, country: found.cc };
    // First city someone looks up becomes their saved city.
    if (user?.lat == null) {
      await updateSub(ctx.env, userSubId(ctx.userId), {
        city: found.name,
        country: found.cc,
        lat: found.lat,
        lon: found.lon,
        tz: found.tz,
      });
      savedNote = t("prayer_saved_city", { city: found.name });
    }
  } else {
    const src = user?.lat != null ? user : guild?.lat != null ? guild : null;
    if (!src || src.lat == null || src.lon == null) return ctx.whisper("prayer_need_city");
    place = { name: src.city ?? "", lat: src.lat, lon: src.lon, tz: src.tz, country: src.country };
  }
  const prefs = user ?? guild;
  place.method = prefs?.method;
  place.hanafi = !!prefs?.asr_hanafi;
  place.hijriOffset = prefs?.hijri_offset ?? 0;
  const view = prayerView(place, t, ui);
  if (savedNote) view.content = savedNote;
  return respond.message(view);
}

export async function cityAutocomplete(ctx: Ctx): Promise<APIInteractionResponse> {
  const { ui } = await ctx.lang();
  const q = ctx.focused.value;
  if (decodePlace(q)) return respond.choices([]);
  const places = await searchPlaces(q, ui);
  return respond.choices(places.map((p) => ({ name: placeLabel(p), value: encodePlace(p) })));
}
