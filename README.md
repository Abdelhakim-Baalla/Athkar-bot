# Athkar Bot

A free Discord bot that posts the morning and evening athkar after Fajr and Asr in your city, then reads them with you, one dhikr at a time. It also brings the Quran with translation, tafsir and recitation, authentic hadith with their explanation, prayer times, a shared tasbih and a server khatma.

**[Website](https://athkar-bot.netlify.app)** · **[Add to a server](https://athkar-bot.netlify.app/invite)** · **[Add to your account](https://athkar-bot.netlify.app/install)**

Version 2 is a full rewrite. It runs on Cloudflare Workers, on the free plan, around the clock, with no server to look after.

## What it does

- **Reminders at the right time for each city.** Morning athkar 20 minutes after Fajr, evening athkar 20 minutes after Asr, a verse at 10:00 and a hadith at 21:00. On Fridays, Surah Al-Kahf at 08:00 and a reminder in the last hour before Maghrib. On the eve of a Sunnah fast (Mondays, Thursdays, the White Days, Arafah, Tasu'a and Ashura), a reminder at Isha. Prayer-time alerts can be switched on as well.
- **A guided reader.** `/athkar` opens a private reader: one dhikr at a time, its Arabic text, a translation or transliteration, how many times to say it, and a button that counts for you. Finishing a set grows your streak.
- **The Quran in 77 languages.** Verses with their translations from QuranEnc, footnotes, the Al-Mukhtasar tafsir in 28 languages, and the recitation of Mishary Alafasy.
- **Authentic hadith.** From HadeethEnc, with the Arabic text, grade, narrator, explanation and benefits.
- **Together.** A tasbih the whole server counts, and a khatma that shares the 30 juz' between members.
- **Private.** `/me` shows your streaks to you alone and has a button that deletes everything the bot keeps about you.
- **In your language.** The interface speaks English, French and Arabic, and follows each member's Discord language.

## Commands

| Command | What it does | Where |
| --- | --- | --- |
| `/athkar` | Guided morning, evening, sleep, waking and after-prayer athkar with a counter | Anywhere |
| `/dua` | The authentic du'a for any situation, from the 132 chapters of Hisn al-Muslim | Anywhere |
| `/verse` | A verse with translation, tafsir and recitation, random if left empty | Anywhere |
| `/hadith` | An authentic hadith with explanation and benefits | Anywhere |
| `/prayer` | Prayer times, the Hijri date, the next prayer and the Qibla | Anywhere |
| `/tasbih` | A tasbih the whole server counts together | Servers |
| `/khatma start · status · end` | Complete the Quran together, one juz' each | Servers |
| `/setup` | Server reminders: channel, city, language, role to mention | Servers, Manage Server |
| `/remind` | Personal reminders in your direct messages | Anywhere |
| `/settings` | Your language, city, Asr method and Hijri adjustment | Anywhere |
| `/me` | Your private streaks and stats, and "Delete my data" | Anywhere |
| `/help` · `/about` | All commands · sources and credits | Anywhere |

## How it works

```
Discord ──POST /interactions──▶ Cloudflare Worker ──▶ D1 (settings, streaks, counters)
                                    │   ▲
            cron, every minute ─────┘   └── QuranEnc · HadeethEnc · Open-Meteo
```

- **Interactions over HTTP.** Discord sends each command, button press and menu choice to `/interactions`. The Worker checks the Ed25519 signature and answers straight away, or defers and follows up when it has to fetch a text. There is no gateway connection, so nothing has to stay running.
- **Reminders.** A cron trigger runs every minute. Each server or member has a `next_run` time; the scheduler sends what is due, works out the next time and stores it, so a run with nothing due costs a single query. A delivery log makes sure a reminder is never posted twice, and is cleared after three days.
- **Planning** lives in [`src/reminders/plan.ts`](src/reminders/plan.ts): prayer times come from the [Adhan](https://github.com/batoulapps/adhan-js) library with the calculation method of each country, and the Hijri calendar decides the fasting reminders. The website runs this same file in the browser to show a visitor their own day.
- **Content.** The athkar of Hisn al-Muslim and the surah list are bundled with the Worker. Verses, translations, tafsir and hadith are fetched from QuranEnc and HadeethEnc when needed.
- **The website** is the `public/` folder, served by the same Worker. Its pictured Discord messages are rendered by the bot's own code, so the page always shows what the bot really sends.

### Within the free plan

The Workers free plan allows 100,000 requests a day, and D1's free plan 5 million rows read and 100,000 rows written a day. Each reminder costs about three rows written. A Worker run may make 50 outgoing requests, so the scheduler stops at 40 and leaves the rest for the next minute, which is still within each reminder's window.

## Deploy your own

You need Node.js 22.18 or newer, a [Cloudflare account](https://dash.cloudflare.com/sign-up) (free) and a Discord application from the [Developer Portal](https://discord.com/developers/applications).

1. **Install.**
   ```sh
   npm install
   npx wrangler login
   ```
2. **Create the database** and put the `database_id` it prints into [`wrangler.jsonc`](wrangler.jsonc), with your application ID in `DISCORD_APPLICATION_ID`.
   ```sh
   npx wrangler d1 create athkar-bot
   npm run db:init
   ```
3. **Add the secrets** from the Developer Portal: the public key from General Information, and the bot token from Bot.
   ```sh
   npx wrangler secret put DISCORD_PUBLIC_KEY
   npx wrangler secret put DISCORD_TOKEN
   ```
4. **Deploy.**
   ```sh
   npm run deploy
   ```
   Wrangler prints the Worker's address, such as `https://athkar-bot.<you>.workers.dev`.
5. **Connect Discord.** In the Developer Portal, under General Information, set **Interactions Endpoint URL** to `https://athkar-bot.<you>.workers.dev/interactions`. Discord checks it when you save.
6. **Register the commands.** Copy `.dev.vars.example` to `.dev.vars`, fill it in, then:
   ```sh
   npm run register
   ```
7. **Add the bot.** Open `https://athkar-bot.<you>.workers.dev/invite` to add it to a server, or `/install` to add it to your account. Under Installation in the Developer Portal, keep both **Guild Install** and **User Install** enabled.

Then run `/setup` in a server, choose a channel and a city, and the first reminder comes after the next Fajr.

## Develop

```sh
npm test            # 57 tests: signatures, commands, reminders, scheduling, khatma, tasbih
npm run typecheck
npm run dev         # local Worker on http://localhost:8787, with a local database (run npm run db:init:local first)
npm run smoke       # checks every live content source
```

To try commands from Discord against the local Worker, expose it with a tunnel (for example `npx cloudflared tunnel --url http://localhost:8787`) and set the tunnel's `/interactions` address as the Interactions Endpoint URL of a test application.

### Content and website

```sh
npm run data        # refresh the bundled Hisn al-Muslim, surah list and language list
npm run site        # rebuild the website's pictured messages, emoji and schedule bundle
```

`npm run site` renders real messages with the bot's views and live texts, writes them to `public/data/fragments.json`, pre-renders them into `public/index.html` so the page reads without JavaScript, and bundles `src/site/schedule.ts` for the browser. Run it after changing a view or the reminder planning.

The site is also published at athkar-bot.netlify.app: [`netlify.toml`](netlify.toml) serves the same `public/` folder and redirects `/invite` and `/install` to Discord.

### Layout

```
src/
  index.ts            fetch (interactions, /invite, /install, /health, the website) and the cron
  interactions.ts     routes commands, buttons and autocomplete
  commands/           one file per command
  views/              the messages: reader, verse, tafsir, hadith
  content/            Hisn al-Muslim, QuranEnc, HadeethEnc, prayer times, Hijri dates, city search
  plan.ts             which reminders are due when (shared with the website)
  scheduler.ts        the cron runner
  db.ts · i18n.ts     the database and the three interface languages
migrations/           the D1 schema
public/               the website
scripts/              command registration, content and website builds, smoke test
test/                 Vitest in the Workers runtime
```

## Sources and credits

| Source | Used for |
| --- | --- |
| [Hisn al-Muslim](https://www.hisnmuslim.com) | The athkar and du'a |
| [QuranEnc.com](https://quranenc.com) | Quran translations and the Al-Mukhtasar tafsir |
| [HadeethEnc.com](https://hadeethenc.com) | Hadith, explanations and benefits |
| [EveryAyah](https://everyayah.com) | Recitation by Mishary Alafasy |
| [Al Quran Cloud](https://alquran.cloud) | Surah names and juz' boundaries |
| [Adhan](https://github.com/batoulapps/adhan-js) | Prayer time calculation (MIT) |
| [Open-Meteo](https://open-meteo.com) | City search and time zones (CC BY 4.0) |
| [Twemoji](https://github.com/jdecked/twemoji) | Emoji on the website (CC BY 4.0) |

QuranEnc, HadeethEnc and IslamHouse.com make their content free to use. Each message names its source.

Pictures on the website: "Astrolabio andalusí Toledo 1067 (M.A.N.) 04", an astrolabe by Ibrahim ibn Said al-Sahli, photographed for [Wikimedia Commons](https://commons.wikimedia.org/w/index.php?curid=5587833), CC BY-SA 3.0, cropped; "Tasbih or prayer beads" by Fauwaz Alhassan, [Wikimedia Commons](https://commons.wikimedia.org/w/index.php?curid=177766499), CC0.

## Privacy and terms

The bot keeps Discord IDs, the settings you choose, the days you finished a set of athkar, and tasbih and khatma counts. It cannot read messages. The [privacy page](https://athkar-bot.netlify.app/privacy) lists everything and the [terms](https://athkar-bot.netlify.app/terms) are short.

## Licence

MIT. See [LICENSE](LICENSE).
