import type { RESTPostAPIChannelMessageJSONBody } from "discord-api-types/v10";

const API = "https://discord.com/api/v10";

export type MessageBody = RESTPostAPIChannelMessageJSONBody;
export interface RestResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T;
}

/** Minimal Discord REST client (bot token auth, one retry on rate limits). */
export class DiscordRest {
  private readonly token: string;
  private readonly applicationId: string;
  constructor(token: string, applicationId: string) {
    this.token = token;
    this.applicationId = applicationId;
  }

  async request<T = unknown>(method: string, path: string, body?: unknown, auth = true): Promise<RestResult<T>> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await fetch(API + path, {
        method,
        headers: {
          ...(auth ? { authorization: `Bot ${this.token}` } : {}),
          ...(body !== undefined ? { "content-type": "application/json" } : {}),
          "user-agent": "DiscordBot (https://github.com/Abdelhakim-Baalla/Athkar-bot, 2.0)",
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      });
      if (res.status === 429 && attempt === 0) {
        const retry = Number(((await res.json().catch(() => ({}))) as { retry_after?: number }).retry_after ?? 1);
        await new Promise((r) => setTimeout(r, Math.min(retry, 5) * 1000));
        continue;
      }
      const text = await res.text();
      let data: unknown = text;
      try {
        data = text ? JSON.parse(text) : null;
      } catch {
        /* keep raw text */
      }
      return { ok: res.ok, status: res.status, data: data as T };
    }
    return { ok: false, status: 429, data: null as T };
  }

  sendMessage(channelId: string, body: MessageBody) {
    return this.request<{ id: string }>("POST", `/channels/${channelId}/messages`, body);
  }

  /** Open (or reuse) the DM channel with a user. */
  createDM(userId: string) {
    return this.request<{ id: string }>("POST", "/users/@me/channels", { recipient_id: userId });
  }

  editOriginal(interactionToken: string, body: MessageBody) {
    return this.request("PATCH", `/webhooks/${this.applicationId}/${interactionToken}/messages/@original`, body, false);
  }

  followup(interactionToken: string, body: MessageBody & { flags?: number }) {
    return this.request("POST", `/webhooks/${this.applicationId}/${interactionToken}`, body, false);
  }

  putGlobalCommands(commands: unknown[]) {
    return this.request("PUT", `/applications/${this.applicationId}/commands`, commands);
  }
}
