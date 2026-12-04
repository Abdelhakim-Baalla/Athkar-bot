import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { ALL_DICTS } from "../src/i18n/strings.ts";
import { COMMANDS } from "../src/commands/definitions.ts";
import { callWorker, signedRequest } from "./helpers.ts";

describe("request verification", () => {
  it("answers Discord's PING when the signature is valid", async () => {
    const res = await callWorker(await signedRequest(JSON.stringify({ type: 1 })));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ type: 1 });
  });

  it("rejects a tampered body", async () => {
    const res = await callWorker(await signedRequest(JSON.stringify({ type: 1 }), { tamper: true }));
    expect(res.status).toBe(401);
  });

  it("rejects a replayed (old) request", async () => {
    const old = Math.floor(Date.now() / 1000) - 3600;
    const res = await callWorker(await signedRequest(JSON.stringify({ type: 1 }), { timestamp: old }));
    expect(res.status).toBe(401);
  });

  it("rejects unsigned requests", async () => {
    const res = await callWorker(
      new Request("https://athkar.test/interactions", { method: "POST", body: '{"type":1}' }),
    );
    expect(res.status).toBe(401);
  });

  it("serves health and invite routes", async () => {
    const health = await callWorker(new Request("https://athkar.test/health"));
    expect(await health.json()).toMatchObject({ ok: true });
    const invite = await callWorker(new Request("https://athkar.test/invite"));
    expect(invite.status).toBe(302);
    expect(invite.headers.get("location")).toContain(`client_id=${env.DISCORD_APPLICATION_ID}`);
  });
});

describe("translations", () => {
  const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1] ?? "").sort();
  for (const [lang, dict] of Object.entries(ALL_DICTS)) {
    it(`${lang}: every string is filled and keeps the English placeholders`, () => {
      for (const [key, value] of Object.entries(dict)) {
        expect(value, key).not.toBe("");
        expect(placeholders(value), `${lang}.${key}`).toEqual(
          placeholders(ALL_DICTS.en[key as keyof typeof dict] ?? ""),
        );
      }
    });
  }
});

describe("command definitions", () => {
  it("respect Discord limits", () => {
    expect(COMMANDS.length).toBeLessThanOrEqual(100);
    for (const c of COMMANDS) {
      expect(c.name).toMatch(/^[a-z_-]{1,32}$/);
      expect(("description" in c ? (c.description ?? "") : "").length).toBeLessThanOrEqual(100);
      for (const o of ("options" in c ? c.options : []) ?? []) {
        expect(o.description.length, `${c.name}.${o.name}`).toBeLessThanOrEqual(100);
        expect(("choices" in o ? (o.choices ?? []) : []).length).toBeLessThanOrEqual(25);
      }
    }
  });
});
