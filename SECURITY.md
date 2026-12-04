# Security policy

## Supported versions

Only the running bot and the latest code on `master` are supported. Version 1, the Python bot, is retired.

## Reporting a vulnerability

Please report it privately, not in a public issue:

- with GitHub's [private vulnerability reporting](https://github.com/Abdelhakim-Baalla/Athkar-bot/security/advisories/new), or
- by email to [abdelhakimbaalla50@gmail.com](mailto:abdelhakimbaalla50@gmail.com), with "Athkar Bot security" in the subject.

Say what you found, how to reproduce it, and what it could let someone do. You will get an answer within a week. The project is looked after by one person, so a fix can take a little longer; you will be kept informed, and credited if you wish.

## What counts

- A way to send the Worker a request that it accepts without a valid Discord signature
- A way to read or change another member's or server's settings, streaks or counters
- A way to make the bot post somewhere, or mention someone, it shouldn't
- A leak of the bot token or of anything kept in the database
- A way to run up the Worker's or the database's usage far beyond normal

A wrong text or prayer time is not a security issue; please use the [content form](https://github.com/Abdelhakim-Baalla/Athkar-bot/issues/new?template=content.yml).
