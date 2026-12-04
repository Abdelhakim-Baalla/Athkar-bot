# Changelog

Notable changes to Athkar Bot. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- The source files are grouped by area: `interactions/`, `reminders/`, `storage/`, `i18n/` and `site/` inside `src/`.
- The README is shorter, with a screenshot; the architecture and self-hosting guides move to `docs/`.
- Old links to `/about.html` on athkar-bot.netlify.app now lead to the page's letter instead of a 404.
- TypeScript 7 and Vitest 5. The GitHub Actions use `checkout` v7 and `setup-node` v6.

### Added

- Prettier, checked in CI, with `.editorconfig` and `.nvmrc`.
- `npm run check`: the typecheck, format check and tests in one command.
- A deploy workflow that ships `master` to Cloudflare once CI passes, after the repository's Cloudflare secrets are added.
- Contributing guide, security policy, code of conduct, issue forms, a pull request template and Dependabot.

## [2.0.0] - 2026-12-04

A complete rewrite. The Python bot ran from an hourly GitHub Actions job that had stopped, so every command answered "The application did not respond". Version 2 runs on Cloudflare Workers, on the free plan, around the clock.

### Added

- Reminders at each city's prayer times: morning athkar after Fajr, evening athkar after Asr, a verse at 10:00, a hadith at 21:00, Surah Al-Kahf on Fridays, reminders on the eve of Sunnah fasts, and optional prayer alerts. For servers with `/setup`, and in direct messages with `/remind`.
- `/athkar`, a guided reader with a counter and private streaks, and `/dua` with the 132 chapters of Hisn al-Muslim.
- `/verse` with QuranEnc translations in 77 languages, the Al-Mukhtasar tafsir and recitation; `/hadith` from HadeethEnc with explanation and benefits.
- `/prayer` with prayer times, the Hijri date and the Qibla.
- `/tasbih`, counted by the whole server, and `/khatma`, which shares the 30 juz' between members.
- `/settings` and `/me`, with a button that deletes everything the bot keeps about a member.
- An interface in English, French and Arabic.
- The bot can be added to an account as well as to a server.
- A new website, with a privacy policy and terms of use.
- Tests in the Workers runtime, and CI.

### Removed

- The Python bot, its keep-alive server and the GitHub Actions job that ran it.
- The old website pages.

## [1.0.0] - 2025-05-03

The first version: a Python bot that posted athkar to a channel, run from GitHub Actions, with a website on Netlify.

[Unreleased]: https://github.com/Abdelhakim-Baalla/Athkar-bot/compare/v2.0.0...HEAD
[2.0.0]: https://github.com/Abdelhakim-Baalla/Athkar-bot/compare/v1.0.0...v2.0.0
[1.0.0]: https://github.com/Abdelhakim-Baalla/Athkar-bot/tree/v1.0.0
