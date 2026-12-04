/** Permissions: View Channel (1024) + Send Messages (2048) + Embed Links (16384). */
export const BOT_PERMISSIONS = 1024 + 2048 + 16384;

export const inviteUrl = (appId: string) =>
  `https://discord.com/oauth2/authorize?client_id=${appId}&permissions=${BOT_PERMISSIONS}&integration_type=0&scope=bot+applications.commands`;

/** Install for yourself: use /athkar, /verse… in any server or DM, with reminders in your DMs. */
export const userInstallUrl = (appId: string) =>
  `https://discord.com/oauth2/authorize?client_id=${appId}&integration_type=1&scope=applications.commands`;

export const GITHUB_URL = "https://github.com/Abdelhakim-Baalla/Athkar-bot";
export const SITE_URL = "https://athkar-bot.netlify.app";
