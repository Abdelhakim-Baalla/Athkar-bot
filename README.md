<div align="center">

<img src="public/img/logo.png" alt="" width="120">

# Athkar Bot

A free Discord bot that posts the morning and evening athkar after Fajr and Asr in your city, then reads them with you, one dhikr at a time. It also brings the Quran in 77 languages, authentic hadith, prayer times, a shared tasbih and a server khatma.

[![CI](https://github.com/Abdelhakim-Baalla/Athkar-bot/actions/workflows/ci.yml/badge.svg)](https://github.com/Abdelhakim-Baalla/Athkar-bot/actions/workflows/ci.yml)
[![Add to Discord](https://img.shields.io/badge/Add_to-Discord-5865F2?logo=discord&logoColor=white)](https://athkar-bot.netlify.app/invite)
[![Runs on Cloudflare Workers](https://img.shields.io/badge/Runs_on-Cloudflare_Workers-F38020?logo=cloudflare&logoColor=white)](https://workers.cloudflare.com)
[![Licence: MIT](https://img.shields.io/badge/Licence-MIT-14545d)](LICENSE)

[Website](https://athkar-bot.netlify.app) · [Add to a server](https://athkar-bot.netlify.app/invite) · [Add to your account](https://athkar-bot.netlify.app/install) · [Report a problem](https://github.com/Abdelhakim-Baalla/Athkar-bot/issues/new/choose)

<img src="docs/images/website.webp" alt="The Athkar Bot website: the logo and the headline “Morning and evening athkar for Discord” beside a Discord channel where the bot has posted the morning athkar, a Friday reminder and the verse of the day" width="820">

</div>

## What it does

- **Reminders at the right time for each city.** Morning athkar 20 minutes after Fajr, evening athkar 20 minutes after Asr, a verse at 10:00 and a hadith at 21:00. On Fridays, Surah Al-Kahf at 08:00 and a reminder in the last hour before Maghrib. On the eve of a Sunnah fast (Mondays, Thursdays, the White Days, Arafah, Tasu'a and Ashura), a reminder at Isha. Prayer-time alerts can be switched on as well.
- **A guided reader.** `/athkar` opens a private reader: one dhikr at a time, its Arabic text, a translation or transliteration, how many times to say it, and a button that counts for you. Finishing a set grows your streak.
- **The Quran in 77 languages.** Verses with their translations from QuranEnc, footnotes, the Al-Mukhtasar tafsir in 28 languages, and the recitation of Mishary Alafasy.
- **Authentic hadith.** From HadeethEnc, with the Arabic text, grade, narrator, explanation and benefits.
- **Together.** A tasbih the whole server counts, and a khatma that shares the 30 juz' between members.
- **Private.** `/me` shows your streaks to you alone and has a button that deletes everything the bot keeps about you.
- **In your language.** The interface speaks English, French and Arabic, and follows each member's Discord language.

## Commands

| Command                        | What it does                                                                  | Where                  |
| ------------------------------ | ----------------------------------------------------------------------------- | ---------------------- |
| `/athkar`                      | Guided morning, evening, sleep, waking and after-prayer athkar with a counter | Anywhere               |
| `/dua`                         | The authentic du'a for any situation, from the 132 chapters of Hisn al-Muslim | Anywhere               |
| `/verse`                       | A verse with translation, tafsir and recitation, random if left empty         | Anywhere               |
| `/hadith`                      | An authentic hadith with explanation and benefits                             | Anywhere               |
| `/prayer`                      | Prayer times, the Hijri date, the next prayer and the Qibla                   | Anywhere               |
| `/tasbih`                      | A tasbih the whole server counts together                                     | Servers                |
| `/khatma start · status · end` | Complete the Quran together, one juz' each                                    | Servers                |
| `/setup`                       | Server reminders: channel, city, language, role to mention                    | Servers, Manage Server |
| `/remind`                      | Personal reminders in your direct messages                                    | Anywhere               |
| `/settings`                    | Your language, city, Asr method and Hijri adjustment                          | Anywhere               |
| `/me`                          | Your private streaks and stats, and "Delete my data"                          | Anywhere               |
| `/help` · `/about`             | All commands · sources and credits                                            | Anywhere               |

## How it works

```
Discord ──POST /interactions──▶ Cloudflare Worker ──▶ D1 (settings, streaks, counters)
                                    │   ▲
            cron, every minute ─────┘   └── QuranEnc · HadeethEnc · Open-Meteo
```

Discord sends every command and button press to the Worker over HTTP. The Worker checks the request's signature, answers, and keeps settings in a D1 database. A cron trigger runs every minute and sends the reminders that are due. There is no gateway connection and no server to keep running, and the whole bot fits in Cloudflare's free plan.

[docs/architecture.md](docs/architecture.md) covers the reminders, the database, the content sources and the website.

## Run your own copy

You need Node.js 22.18 or newer, a free Cloudflare account and a Discord application.

```sh
npm install
npx wrangler d1 create athkar-bot     # put the id it prints in wrangler.jsonc
npm run db:init
npx wrangler secret put DISCORD_PUBLIC_KEY
npx wrangler secret put DISCORD_TOKEN
npm run deploy
npm run register
```

Then set the Interactions Endpoint URL in the Developer Portal. [docs/self-hosting.md](docs/self-hosting.md) walks through each step, and through deploying from GitHub Actions.

## Development

```sh
npm install
npm run check   # typecheck, format check and tests
npm run dev     # a local Worker on http://localhost:8787
```

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to try changes in Discord, the rules for religious texts, and how the website's pictures are built.

## Sources and credits

| Source                                          | Used for                                       |
| ----------------------------------------------- | ---------------------------------------------- |
| [Hisn al-Muslim](https://www.hisnmuslim.com)    | The athkar and du'a                            |
| [QuranEnc.com](https://quranenc.com)            | Quran translations and the Al-Mukhtasar tafsir |
| [HadeethEnc.com](https://hadeethenc.com)        | Hadith, explanations and benefits              |
| [EveryAyah](https://everyayah.com)              | Recitation by Mishary Alafasy                  |
| [Al Quran Cloud](https://alquran.cloud)         | Surah names and juz' boundaries                |
| [Adhan](https://github.com/batoulapps/adhan-js) | Prayer time calculation (MIT)                  |
| [Open-Meteo](https://open-meteo.com)            | City search and time zones (CC BY 4.0)         |
| [Twemoji](https://github.com/jdecked/twemoji)   | Emoji on the website (CC BY 4.0)               |

QuranEnc, HadeethEnc and IslamHouse.com make their content free to use. Each message names its source.

Pictures on the website: "Astrolabio andalusí Toledo 1067 (M.A.N.) 04", an astrolabe by Ibrahim ibn Said al-Sahli, photographed for [Wikimedia Commons](https://commons.wikimedia.org/w/index.php?curid=5587833), CC BY-SA 3.0, cropped; "Tasbih or prayer beads" by Fauwaz Alhassan, [Wikimedia Commons](https://commons.wikimedia.org/w/index.php?curid=177766499), CC0.

## Privacy and terms

The bot keeps Discord IDs, the settings you choose, the days you finished a set of athkar, and tasbih and khatma counts. It cannot read messages. The [privacy page](https://athkar-bot.netlify.app/privacy) lists everything and the [terms](https://athkar-bot.netlify.app/terms) are short.

## Licence

[MIT](LICENSE) © Abdelhakim Baalla. The religious texts belong to their sources.
