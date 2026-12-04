# Running your own copy

This guide puts a copy of Athkar Bot on your own Cloudflare account and Discord application. It all fits in Cloudflare's free plan.

You need:

- Node.js 22.18 or newer
- a [Cloudflare account](https://dash.cloudflare.com/sign-up) (free)
- a Discord application from the [Developer Portal](https://discord.com/developers/applications)

## 1. Install

```sh
git clone https://github.com/Abdelhakim-Baalla/Athkar-bot.git
cd Athkar-bot
npm install
npx wrangler login
```

## 2. Create the database

```sh
npx wrangler d1 create athkar-bot
```

Put the `database_id` it prints into [`wrangler.jsonc`](../wrangler.jsonc), and your application ID (General Information → Application ID) into `DISCORD_APPLICATION_ID`. Then create the tables:

```sh
npm run db:init
```

## 3. Add the secrets

Both values are in the Developer Portal: the public key under General Information, and the bot token under Bot → Reset Token.

```sh
npx wrangler secret put DISCORD_PUBLIC_KEY
npx wrangler secret put DISCORD_TOKEN
```

## 4. Deploy

```sh
npm run deploy
```

Wrangler prints the Worker's address, such as `https://athkar-bot.<you>.workers.dev`. Opening it shows the website.

## 5. Connect Discord

In the Developer Portal, under General Information, set **Interactions Endpoint URL** to `https://athkar-bot.<you>.workers.dev/interactions`. Discord sends a signed test request when you save, and refuses the address if the Worker doesn't answer it correctly.

Fill in **Terms of Service URL** and **Privacy Policy URL** with `/terms` and `/privacy` on the same address.

## 6. Register the commands

Copy `.dev.vars.example` to `.dev.vars` and fill it in, then:

```sh
npm run register
```

Global commands can take a few minutes to appear. Run this again whenever you change [`src/commands/definitions.ts`](../src/commands/definitions.ts).

## 7. Add the bot

Open `https://athkar-bot.<you>.workers.dev/invite` to add it to a server, or `/install` to add it to your account. Under Installation in the Developer Portal, keep both **Guild Install** and **User Install** enabled, and give Guild Install the `bot` and `applications.commands` scopes.

Then run `/setup` in a server, choose a channel and a city, and the first reminder comes after the next Fajr.

The bot only needs to view the channel, send messages and embed links. It needs none of the privileged gateway intents, so leave Presence, Server Members and Message Content switched off under Bot.

## Deploying from GitHub

[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) deploys every push to `master` once CI has passed: it applies new database migrations, then deploys the Worker. It stays switched off until the repository has two secrets, under Settings → Secrets and variables → Actions:

| Secret                  | Value                                                                                                                                                                                  |
| ----------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | A token from [API Tokens](https://dash.cloudflare.com/profile/api-tokens), made from the **Edit Cloudflare Workers** template, with **Account → D1 → Edit** added, for your account only |
| `CLOUDFLARE_ACCOUNT_ID` | Your account ID, shown in the dashboard under Workers & Pages → Account details                                                                                                         |

The workflow can also be started by hand from the Actions tab.

## Updating

- **Code:** `npm run deploy`, or push to `master` when deploying from GitHub.
- **Database:** add a file to [`migrations/`](../migrations), then `npm run db:init`. Wrangler applies only the migrations that haven't run yet.
- **Commands:** `npm run register` after changing their definitions.
- **Bundled content:** `npm run data` refreshes Hisn al-Muslim, the surah list and the language list from their sources.

## Watching it run

```sh
npx wrangler tail
```

shows each interaction and cron run live. The Workers dashboard keeps the same logs, because `observability` is on in `wrangler.jsonc`. `GET /health` answers `{"ok":true,…}` while the Worker is up, which suits an uptime monitor.
