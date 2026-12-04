# Contributing

Thank you for helping. Athkar Bot is free and maintained by one person, so every report, translation and fix counts.

## Ways to help

- **Report a wrong text, translation or prayer time.** Use the [content form](https://github.com/Abdelhakim-Baalla/Athkar-bot/issues/new?template=content.yml). Say which command, which verse, hadith or dhikr, and what is wrong.
- **Report a bug.** Use the [bug form](https://github.com/Abdelhakim-Baalla/Athkar-bot/issues/new?template=bug.yml), with the command and what you expected.
- **Improve a translation of the interface.** The strings are in [`src/i18n/strings.ts`](src/i18n/strings.ts).
- **Suggest an idea**, or send a pull request.

## The religious texts

These rules matter more than any code style.

- **Never type, retype or edit a verse, hadith or dhikr by hand.** The athkar come from Hisn al-Muslim, the translations and tafsir from QuranEnc, and the hadith from HadeethEnc. They are fetched, or bundled by `npm run data`, exactly as published.
- **If a text is wrong at its source**, report it to the source. QuranEnc and HadeethEnc correct their texts, and the bot picks up the correction.
- **Every message names its source.** Keep the source line in any new or changed view, and keep the translation's name and version for QuranEnc texts.
- The bot does not give rulings. Wording in the interface stays descriptive.

## Setting up

You need Node.js 22.18 or newer (`.nvmrc` says 22).

```sh
npm install
npm run check
```

`npm run check` runs the typecheck, the format check and the tests. CI runs the same, plus a Worker build.

| Script                       | Does                                                                     |
| ---------------------------- | ------------------------------------------------------------------------ |
| `npm test`                   | The tests, in the Workers runtime with a local D1 database               |
| `npm run test:watch`         | The same, rerunning on each change                                       |
| `npm run typecheck`          | TypeScript, strict                                                       |
| `npm run format`             | Formats the code with Prettier                                           |
| `npm run dev`                | A local Worker on http://localhost:8787 (run `npm run db:init:local` once first) |
| `npm run register`           | Registers the slash commands with Discord, from `.dev.vars`              |
| `npm run site`               | Rebuilds the website's pictured messages and its schedule bundle          |
| `npm run data`               | Refreshes the bundled Hisn al-Muslim, surah list and language list       |
| `npm run smoke`              | Checks every live content source                                         |

## Trying a change in Discord

1. Create a separate application in the [Developer Portal](https://discord.com/developers/applications) for testing, and put its keys in `.dev.vars`.
2. Start the Worker with `npm run dev`, and expose it with a tunnel, for example `npx cloudflared tunnel --url http://localhost:8787`.
3. Set the tunnel's `/interactions` address as the test application's Interactions Endpoint URL, run `npm run register`, and add the test application to a server of your own.

## Where things go

[docs/architecture.md](docs/architecture.md) describes the layout. In short:

- **A new command:** its definition in [`src/commands/definitions.ts`](src/commands/definitions.ts), its handler in `src/commands/`, its route in [`src/interactions/router.ts`](src/interactions/router.ts), and a test.
- **A new interface string:** add the key to English, French and Arabic in `src/i18n/strings.ts`. A test fails if a language is missing a key or a placeholder.
- **A change to a message's look:** edit `src/views/`, then run `npm run site` so the website shows the new version.
- **A change to the database:** add a new file to `migrations/`. Never edit one that has been applied.

## Code style

- TypeScript in strict mode, ES modules, imports with their `.ts` extension.
- Prettier formats everything (`npm run format`); CI checks it.
- Keep functions small and named for what they do, and keep Discord's limits in mind (2,000 characters per message, 4,096 per embed description, 25 choices per menu).
- Test behaviour, not implementation: [`test/helpers.ts`](test/helpers.ts) signs requests exactly like Discord and fakes the outside APIs.

## Pull requests

- One topic per pull request, with a short description of what changes and why.
- `npm run check` passes.
- For a change members will see, a screenshot from Discord helps.
- Add a line to [CHANGELOG.md](CHANGELOG.md) under **Unreleased**.

By contributing, you agree that your contribution is released under the [MIT licence](LICENSE), and you agree to follow the [code of conduct](CODE_OF_CONDUCT.md).
