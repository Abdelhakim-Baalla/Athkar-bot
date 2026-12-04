import { createExecutionContext, env, waitOnExecutionContext } from "cloudflare:test";
import type { APIInteractionResponse } from "discord-api-types/v10";
import { ApplicationCommandOptionType, ComponentType, InteractionType } from "../src/discord/constants.ts";
import { vi } from "vitest";
import worker from "../src/index.ts";

const enc = new TextEncoder();
const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

let keyPromise: Promise<CryptoKey> | undefined;
const privateKey = () =>
  (keyPromise ??= crypto.subtle.importKey("pkcs8", b64(env.TEST_PRIVATE_KEY), { name: "Ed25519" }, false, ["sign"]));

export async function signedRequest(
  body: string,
  opts: { timestamp?: number; tamper?: boolean } = {},
): Promise<Request> {
  const timestamp = String(opts.timestamp ?? Math.floor(Date.now() / 1000));
  const sig = hex(await crypto.subtle.sign("Ed25519", await privateKey(), enc.encode(timestamp + body)));
  return new Request("https://athkar.test/interactions", {
    method: "POST",
    headers: { "x-signature-ed25519": sig, "x-signature-timestamp": timestamp, "content-type": "application/json" },
    body: opts.tamper ? body.replace(/}$/, ',"x":1}') : body,
  });
}

type WorkerRequest = Parameters<typeof worker.fetch>[0];
/** Call the Worker's fetch handler directly (same isolate, so fetch mocks apply). */
export const callWorker = (req: Request, ctx = createExecutionContext()) =>
  worker.fetch(req as WorkerRequest, env, ctx);

/** POST a signed interaction to the Worker and wait for any background (deferred) work. */
export async function send(interaction: object): Promise<APIInteractionResponse & { data?: any }> {
  const ctx = createExecutionContext();
  const res = await callWorker(await signedRequest(JSON.stringify(interaction)), ctx);
  await waitOnExecutionContext(ctx);
  if (res.status !== 200) throw new Error(`status ${res.status}: ${await res.text()}`);
  return (await res.json()) as APIInteractionResponse & { data?: any };
}

let seq = 1000;
const nextId = () => String(++seq) + "000000000000";

export interface Who {
  userId?: string;
  guildId?: string | null;
  locale?: string;
  permissions?: string;
}
const base = (who: Who = {}) => {
  const user = { id: who.userId ?? "111", username: "tester", discriminator: "0", global_name: "Tester", avatar: null };
  const guildId = who.guildId === undefined ? "999" : who.guildId;
  return {
    id: nextId(),
    application_id: env.DISCORD_APPLICATION_ID,
    token: "itok-" + nextId(),
    version: 1,
    locale: who.locale ?? "en-US",
    app_permissions: "0",
    entitlements: [],
    authorizing_integration_owners: {},
    ...(guildId
      ? {
          guild_id: guildId,
          guild_locale: "en-US",
          member: { user, roles: [], joined_at: "", deaf: false, mute: false, permissions: who.permissions ?? "0" },
        }
      : { user }),
  };
};

type Opt = { name: string; type: number; value?: unknown; focused?: boolean; options?: Opt[] };

export function command(
  name: string,
  options: Record<string, string | number | boolean> = {},
  who?: Who,
  sub?: string,
) {
  let opts: Opt[] = Object.entries(options).map(([n, value]) => ({
    name: n,
    value,
    type:
      typeof value === "number"
        ? ApplicationCommandOptionType.Integer
        : typeof value === "boolean"
          ? ApplicationCommandOptionType.Boolean
          : ApplicationCommandOptionType.String,
  }));
  if (sub) opts = [{ name: sub, type: ApplicationCommandOptionType.Subcommand, options: opts }];
  return { ...base(who), type: InteractionType.ApplicationCommand, data: { id: "cmd", name, type: 1, options: opts } };
}

export function autocomplete(name: string, focused: string, value: string, who?: Who) {
  return {
    ...base(who),
    type: InteractionType.ApplicationCommandAutocomplete,
    data: {
      id: "cmd",
      name,
      type: 1,
      options: [{ name: focused, value, focused: true, type: ApplicationCommandOptionType.String }],
    },
  };
}

export function component(customId: string, who?: Who & { ephemeral?: boolean; ownerId?: string; values?: string[] }) {
  return {
    ...base(who),
    type: InteractionType.MessageComponent,
    message: {
      id: "msg-" + nextId(),
      channel_id: "chan",
      flags: who?.ephemeral ? 64 : 0,
      interaction_metadata: who?.ownerId ? { id: "x", type: 2, user: { id: who.ownerId } } : undefined,
      content: "",
      embeds: [],
      components: [],
    },
    data: who?.values
      ? { custom_id: customId, component_type: ComponentType.StringSelect, values: who.values }
      : { custom_id: customId, component_type: ComponentType.Button },
  };
}

/** Find a component by custom_id prefix in a response. */
export function findButton(data: any, prefix: string): any {
  for (const r of data?.components ?? [])
    for (const c of r.components) if ((c.custom_id ?? "").startsWith(prefix)) return c;
  return undefined;
}

export interface Call {
  url: string;
  method: string;
  body: any;
}

/**
 * Replace global fetch with a router: [pattern, responder]. Unmatched requests fail
 * loudly so tests never hit the network.
 */
export function mockFetch(routes: [RegExp, (url: string, init?: RequestInit) => unknown][]) {
  const calls: Call[] = [];
  const spy = vi.spyOn(globalThis, "fetch").mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const method = init?.method ?? (input instanceof Request ? input.method : "GET");
    const body = typeof init?.body === "string" ? safeJson(init.body) : undefined;
    calls.push({ url, method, body });
    for (const [re, fn] of routes) {
      if (re.test(url)) {
        const out = fn(url, init);
        if (out instanceof Response) return out;
        return new Response(JSON.stringify(out), { status: 200, headers: { "content-type": "application/json" } });
      }
    }
    return new Response(`unmocked ${url}`, { status: 599 });
  });
  return { calls, spy };
}

const safeJson = (s: string) => {
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};
