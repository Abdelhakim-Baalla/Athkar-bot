# Architecture

Athkar Bot is one Cloudflare Worker with a D1 database. The Worker answers Discord's interactions over HTTP, sends reminders from a cron trigger, and serves the website from `public/`.

```
Discord ──POST /interactions──▶ Cloudflare Worker ──▶ D1 (settings, streaks, counters)
                                    │   ▲
            cron, every minute ─────┘   └── QuranEnc · HadeethEnc · Open-Meteo
```

## Interactions

Discord sends each slash command, button press, menu choice and autocomplete request to `POST /interactions`.

1. [`src/discord/verify.ts`](../src/discord/verify.ts) checks the Ed25519 signature against the application's public key, and refuses requests more than ten minutes old.
2. [`src/interactions/router.ts`](../src/interactions/router.ts) answers Discord's ping, then routes the request by command name, or by the prefix of a button's `custom_id` (`ath:` for the reader, `tsb:` for the tasbih, `kh:` for the khatma, `me:` for `/me`).
3. [`src/interactions/context.ts`](../src/interactions/context.ts) wraps the request in a `Ctx`: who is asking, from where, in which language, and helpers to reply, defer or edit the original message.
4. The command in [`src/commands/`](../src/commands) answers straight away. When it has to fetch a text first, `ctx.defer()` acknowledges within Discord's three seconds, finishes the work in the background and edits the reply. If a content source fails, the member sees a friendly message instead of "interaction failed".

There is no gateway connection, so the bot cannot read messages and never needs the privileged intents.

## Reminders

Each server or member that asked for reminders has one row in `subs`, with a `next_run` time.

- [`src/reminders/plan.ts`](../src/reminders/plan.ts) is pure planning. For a city and a day it computes the prayer times with the [Adhan](https://github.com/batoulapps/adhan-js) library and the calculation method of the city's country, then lists the events: morning athkar 20 minutes after Fajr, evening athkar 20 minutes after Asr, the verse at 10:00, the hadith at 21:00, Friday's Al-Kahf and last-hour reminders, the eve of Sunnah fasts from the Hijri calendar, and prayer alerts when they are on.
- [`src/reminders/scheduler.ts`](../src/reminders/scheduler.ts) runs every minute. It reads the rows whose `next_run` has passed, sends what is due, works out the next time and stores it, so a minute with nothing due costs one query.
- [`src/reminders/messages.ts`](../src/reminders/messages.ts) builds each message. The verse and hadith of the day are fetched once per run and shared between every target in the same language.
- A row in `sent_log` is claimed before each post, so a reminder is never sent twice, even if two runs overlap. The log is pruned after three days.
- A channel that keeps refusing posts (deleted, or the bot lost access) is switched off after five failures instead of being retried forever.

## Database

The schema is in [`migrations/`](../migrations); D1 applies the files in order. Never edit a migration that has been applied; add a new file.

| Table                   | Holds                                                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `subs`                  | One row per reminder target: a server (`g:<guild id>`) or a member (`u:<user id>`), with the channel, city, language, role and switched-on reminders. A member's row also holds their personal settings. |
| `sent_log`              | One row per target, event and local day, so nothing is posted twice. Kept three days.                                                                     |
| `completions`           | The days a member finished a set of athkar, for their private streaks.                                                                                    |
| `user_stats`            | A member's lifetime tasbih total.                                                                                                                         |
| `tasbih`, `tasbih_users` | Each shared tasbih message and who counted on it.                                                                                                        |
| `khatma`, `khatma_parts` | Each server khatma and who took which juz'.                                                                                                              |

`/me` → **Delete my data** removes a member's rows and anonymises their part in shared counters ([`eraseUser`](../src/storage/db.ts)).

## Content

| Content                                         | Where it comes from                                                                 |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- |
| Athkar and du'a, 132 chapters of Hisn al-Muslim | Bundled in `src/data/hisn.json`, built by `npm run data` from hisnmuslim.com        |
| Surah names, juz' boundaries                    | Bundled in `src/data/quran-meta.json`, from Al Quran Cloud                          |
| Translation languages                           | Bundled in `src/data/languages.json`, from QuranEnc                                 |
| Verses, translations, footnotes, tafsir         | Fetched from the QuranEnc API when needed ([`src/content/quran.ts`](../src/content/quran.ts))   |
| Hadith, explanations, benefits                  | Fetched from the HadeethEnc API when needed ([`src/content/hadith.ts`](../src/content/hadith.ts)) |
| City search, time zones                         | Open-Meteo's geocoding API ([`src/content/geo.ts`](../src/content/geo.ts))          |

The texts are shown exactly as their sources publish them, and every message names its source.

## The website

The site is the static `public/` folder. The Worker serves it, with its own routes (`/interactions`, `/invite`, `/install`, `/health`) taking priority, and Netlify serves the same folder at athkar-bot.netlify.app, where [`netlify.toml`](../netlify.toml) stands in for the two redirects.

The Discord messages pictured on the page are real: `npm run site` ([`scripts/build-site.ts`](../scripts/build-site.ts)) renders them with the bot's own views and live texts, writes them to `public/data/fragments.json`, and pre-renders them into `public/index.html` so the page reads without JavaScript. It also bundles [`src/site/schedule.ts`](../src/site/schedule.ts), the bot's planning code, into `public/js/schedule.js`, so "A day in your server" shows a visitor exactly what the bot would post in their city.

## Within the free plan

The Workers free plan allows 100,000 requests a day, and D1's free plan 5 million rows read and 100,000 rows written a day. Each reminder costs about three rows written. A Worker run may make 50 outgoing requests, so the scheduler stops at 40 and leaves the rest for the next minute, which is still within each reminder's window.

## Project layout

```
src/
  index.ts              the Worker: fetch (interactions, links, health, website) and the cron
  env.ts                bindings and secrets
  interactions/         request routing and the per-request context
  commands/             one file per slash command, plus their definitions
  views/                the messages: athkar reader, verse, tafsir, hadith
  reminders/            planning, the cron scheduler, reminder messages
  content/              Hisn al-Muslim, QuranEnc, HadeethEnc, prayer times, Hijri dates, city search
  discord/              signature check, REST client, message components, invite links
  i18n/                 interface strings (English, French, Arabic) and content languages
  storage/              database queries and streaks
  site/                 the website's browser bundle entry
  data/                 bundled content, generated by `npm run data`
migrations/             the D1 schema
public/                 the website
scripts/                command registration, content and website builds, live smoke test
test/                   Vitest, running inside the Workers runtime
docs/                   this guide and self-hosting
```
