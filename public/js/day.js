/**
 * "A day in your server": which posts Athkar Bot makes today in a city, and
 * the sentences that describe them. Shared by scripts/build-site.ts (default
 * city, no JavaScript) and site.js (the visitor's city). The planning itself
 * is the bot's own code, passed in as `lib`.
 */

export const CITIES = [
  { name: "Casablanca", lat: 33.5731, lon: -7.5898, tz: "Africa/Casablanca", cc: "MA" },
  { name: "Rabat", lat: 34.0209, lon: -6.8416, tz: "Africa/Casablanca", cc: "MA" },
  { name: "Algiers", lat: 36.7538, lon: 3.0588, tz: "Africa/Algiers", cc: "DZ" },
  { name: "Tunis", lat: 36.8065, lon: 10.1815, tz: "Africa/Tunis", cc: "TN" },
  { name: "Cairo", lat: 30.0444, lon: 31.2357, tz: "Africa/Cairo", cc: "EG" },
  { name: "Makkah", lat: 21.3891, lon: 39.8579, tz: "Asia/Riyadh", cc: "SA" },
  { name: "Riyadh", lat: 24.7136, lon: 46.6753, tz: "Asia/Riyadh", cc: "SA" },
  { name: "Dubai", lat: 25.2048, lon: 55.2708, tz: "Asia/Dubai", cc: "AE" },
  { name: "Istanbul", lat: 41.0082, lon: 28.9784, tz: "Europe/Istanbul", cc: "TR" },
  { name: "Karachi", lat: 24.8607, lon: 67.0011, tz: "Asia/Karachi", cc: "PK" },
  { name: "Dhaka", lat: 23.8103, lon: 90.4125, tz: "Asia/Dhaka", cc: "BD" },
  { name: "Kuala Lumpur", lat: 3.139, lon: 101.6869, tz: "Asia/Kuala_Lumpur", cc: "MY" },
  { name: "Jakarta", lat: -6.2088, lon: 106.8456, tz: "Asia/Jakarta", cc: "ID" },
  { name: "Lagos", lat: 6.5244, lon: 3.3792, tz: "Africa/Lagos", cc: "NG" },
  { name: "Paris", lat: 48.8566, lon: 2.3522, tz: "Europe/Paris", cc: "FR" },
  { name: "Brussels", lat: 50.8503, lon: 4.3517, tz: "Europe/Brussels", cc: "BE" },
  { name: "London", lat: 51.5074, lon: -0.1278, tz: "Europe/London", cc: "GB" },
  { name: "Toronto", lat: 43.6532, lon: -79.3832, tz: "America/Toronto", cc: "CA" },
  { name: "New York", lat: 40.7128, lon: -74.006, tz: "America/New_York", cc: "US" },
];

/** Sample member names for mentions inside the pictured messages. */
export const USERS = { 11: "Maryam", 12: "Yusuf", 13: "Amina", 14: "Idris", 15: "Khadija", 16: "Bilal", 17: "Salma" };

/** Which channel message each part of the page points at. */
export const FOCUS = { hero: "morning", setup: "setup", morning: "morning", evening: "evening", night: "hadith" };

const TOKEN_TIME = "1999999999";

export function makePlan(lib, city, now = new Date()) {
  const nowSec = Math.floor(now.getTime() / 1000);
  const lp = lib.localParts(now, city.tz);
  const date = { year: lp.year, month: lp.month, day: lp.day, weekday: lp.weekday };
  const sub = {
    tz: city.tz,
    lat: city.lat,
    lon: city.lon,
    country: city.cc,
    method: null,
    asr_hanafi: 0,
    hijri_offset: 0,
    f_morning: 1,
    f_evening: 1,
    f_verse: 1,
    f_hadith: 1,
    f_friday: 1,
    f_fasting: 1,
    f_prayers: 0,
  };
  const events = lib.planDay(sub, date);
  const { method, times } = lib.prayerTimes(city.lat, city.lon, date, { country: city.cc });
  return { city, nowSec, date, events, method, times };
}

const at = (plan, name) => plan.events.find((e) => e.event === name)?.at;

/** When the setup panel's "Next reminder" points: the next post today, else tomorrow's first. */
export const nextReminder = (plan) =>
  plan.events.find((e) => e.at > plan.nowSec)?.at ?? (plan.events[0]?.at ?? plan.nowSec) + 86400;

export function fillTokens(msg, city, next) {
  return JSON.parse(
    JSON.stringify(msg)
      .replaceAll("{{city}}", city.name)
      .replaceAll("{{tz}}", city.tz)
      .replaceAll(TOKEN_TIME, String(next)),
  );
}

function tomorrowMonth(plan, lib) {
  const { year, month, day } = plan.date;
  const t = lib.addDays(year, month, day, 1);
  return lib.hijriDate(t.year, t.month, t.day, 0, "en").monthName;
}

export function fastMessage(ev, plan, strings, lib) {
  const month = tomorrowMonth(plan, lib);
  const lines = (ev.fast ?? []).map((r) => (strings[`r_fast_${r}`] ?? "").replace("{month}", month));
  return { embeds: [{ color: 0x3b4a8c, title: strings.r_fast_title, description: lines.join("\n") }] };
}

/** The channel: yesterday's /setup reply, then today's posts in order. */
export function composeChannel(F, plan, lib, renderMessage) {
  const city = plan.city;
  const opts = { now: plan.nowSec, tz: city.tz, users: USERS };
  const setup = fillTokens(F.setup, city, nextReminder(plan));
  let html = '<div class="ch-day">Yesterday</div>';
  html += renderMessage(setup, {
    ...opts,
    ephemeral: true,
    command: "setup",
    id: "setup",
    time: 0,
    timeLabel: "Yesterday at 21:40",
  });
  html += '<div class="ch-day">Today</div>';
  for (const e of plan.events) {
    const msg = e.event === "fast" ? fastMessage(e, plan, F.strings, lib) : F.posts[e.event];
    if (msg) html += renderMessage(msg, { ...opts, time: e.at, id: e.event });
  }
  return html;
}

const REASON = {
  monday: "a Monday",
  thursday: "a Thursday",
  white: "the first of the White Days",
  arafah: "the Day of Arafah",
  tasua: "Tasu’a",
  ashura: "Ashura",
};

/** The values bound into the "A day in your server" sentences. */
export function dayTexts(plan, lib, clock) {
  const tz = plan.city.tz;
  const c = (unix) => (unix ? clock(unix, tz) : "");
  const p = (d) => clock(Math.floor(d.getTime() / 1000), tz);
  const fast = plan.events.find((e) => e.event === "fast");
  const isha = p(plan.times.isha);
  const friday =
    plan.date.weekday === 5
      ? `It is Friday, so Surah Al-Kahf came at ${c(at(plan, "friday"))}, and a reminder comes in the last hour before Maghrib, at ${c(at(plan, "friday_asr"))}.`
      : "On Fridays, Surah Al-Kahf comes at 08:00, with a reminder in the last hour before Maghrib.";
  const fastText = fast
    ? `Tomorrow is ${fast.fast.map((r) => REASON[r]).join(" and ")}, so a fasting reminder comes at Isha, ${c(fast.at)}.`
    : `Tomorrow is not a Sunnah fast. On the eve of a Monday, a Thursday or the White Days, a reminder would come at Isha, ${isha}.`;
  return {
    city: plan.city.name,
    method: lib.METHODS[plan.method]?.label ?? plan.method,
    fajr: p(plan.times.fajr),
    asr: p(plan.times.asr),
    morning: c(at(plan, "morning")),
    evening: c(at(plan, "evening")),
    verse: c(at(plan, "verse")),
    hadith: c(at(plan, "hadith")),
    friday,
    fast: fastText,
  };
}
