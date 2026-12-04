import type { APIInteraction } from "discord-api-types/v10";
import { verifyDiscordRequest } from "./discord/verify.ts";
import { json } from "./discord/ui.ts";
import type { Env } from "./env.ts";
import { handleInteraction } from "./interactions/router.ts";
import { inviteUrl, userInstallUrl } from "./discord/links.ts";
import { pruneSentLog } from "./storage/db.ts";
import { runScheduler } from "./reminders/scheduler.ts";

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/interactions") {
      if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
      const body = await verifyDiscordRequest(request, env.DISCORD_PUBLIC_KEY);
      if (body === null) return new Response("Invalid request signature", { status: 401 });
      return json(await handleInteraction(JSON.parse(body) as APIInteraction, env, ctx));
    }
    if (url.pathname === "/invite") return Response.redirect(inviteUrl(env.DISCORD_APPLICATION_ID), 302);
    if (url.pathname === "/install") return Response.redirect(userInstallUrl(env.DISCORD_APPLICATION_ID), 302);
    if (url.pathname === "/health") return json({ ok: true, name: "athkar-bot", version: "2.0.0" });

    return env.ASSETS.fetch(request);
  },

  async scheduled(controller, env, ctx): Promise<void> {
    const now = new Date(controller.scheduledTime);
    ctx.waitUntil(
      runScheduler(env, now).then((r) => {
        if (r.sent || r.failed || r.deferred) console.log("reminders", JSON.stringify(r));
      }),
    );
    // Once a day, drop delivery-log rows older than three days.
    if (now.getUTCHours() === 3 && now.getUTCMinutes() === 30)
      ctx.waitUntil(pruneSentLog(env.DB, Math.floor(now.getTime() / 1000)));
  },
} satisfies ExportedHandler<Env>;
