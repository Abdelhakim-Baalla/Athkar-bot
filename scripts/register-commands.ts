/// <reference types="node" />
/**
 * Register (overwrite) the bot's global slash commands with Discord.
 *
 *   DISCORD_TOKEN=… DISCORD_APPLICATION_ID=… npm run register
 *   npm run register -- --dry-run     # print the payload, don't call Discord
 *
 * `npm run register` also reads these from .dev.vars if present.
 */
import { COMMANDS } from "../src/commands/definitions.ts";

const dryRun = process.argv.includes("--dry-run");
const appId = process.env.DISCORD_APPLICATION_ID ?? "1368232333349486724";
const token = process.env.DISCORD_TOKEN;

if (dryRun) {
  console.log(JSON.stringify(COMMANDS, null, 2));
  console.error(`\n${COMMANDS.length} commands (dry run, nothing sent)`);
  process.exit(0);
}
if (!token) {
  console.error("Set DISCORD_TOKEN (and DISCORD_APPLICATION_ID) — e.g. in .dev.vars");
  process.exit(1);
}

const res = await fetch(`https://discord.com/api/v10/applications/${appId}/commands`, {
  method: "PUT",
  headers: { authorization: `Bot ${token}`, "content-type": "application/json" },
  body: JSON.stringify(COMMANDS),
});
const body = await res.text();
if (!res.ok) {
  console.error(`Discord returned ${res.status}:\n${body}`);
  process.exit(1);
}
const registered = JSON.parse(body) as { name: string }[];
console.log(`Registered ${registered.length} global commands: ${registered.map((c) => "/" + c.name).join(" ")}`);
