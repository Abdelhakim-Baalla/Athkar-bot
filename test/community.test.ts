import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { command, component, findButton, mockFetch, send } from "./helpers.ts";

const GUILD = { guildId: "g-comm" };

describe("/tasbih collective counter", () => {
  it("counts everyone's taps and stops exactly at the goal", async () => {
    const created = await send(command("tasbih", { phrase: "istighfar", goal: 10 }, { ...GUILD, userId: "starter" }));
    expect(created.data.embeds[0].title).toBe("أَسْتَغْفِرُ اللَّهَ");
    const id = findButton(created.data, "tsb:").custom_id as string;

    let last: any;
    for (let i = 0; i < 12; i++) last = await send(component(id, { ...GUILD, userId: `u${i % 3}` }));
    expect(last.type).toBe(7);
    expect(last.data.embeds[0].description).toContain("**10** / 10");
    expect(last.data.embeds[0].description).toContain("3 taking part");
    expect(findButton(last.data, "tsb:").disabled).toBe(true);

    const total = await env.DB.prepare(
      "SELECT SUM(tasbih_total) AS n FROM user_stats WHERE user_id IN ('u0','u1','u2')",
    ).first("n");
    expect(total).toBe(10);
  });
});

describe("/khatma", () => {
  let fetchMock: ReturnType<typeof mockFetch>;
  beforeEach(() => {
    fetchMock = mockFetch([[/discord\.com\/api\/v10\/webhooks\//, () => ({ id: "followup" })]]);
  });
  afterEach(() => vi.restoreAllMocks());

  it("lets members claim, read and complete all 30 juz'", async () => {
    const start = await send(command("khatma", {}, { ...GUILD, userId: "starter" }, "start"));
    const claimA = findButton(start.data, "kh:claim:").custom_id as string;
    const kid = Number(claimA.split(":")[2]);
    expect(start.data.components[0].components[0].options).toHaveLength(15);

    const claimed = await send(component(claimA, { ...GUILD, userId: "reader1", values: ["1"] }));
    expect(claimed.type).toBe(7);
    expect(claimed.data.embeds[0].description).toContain("🟨");
    const whisper = fetchMock.calls.find((c) => c.url.includes("/webhooks/"));
    expect(whisper?.body.content).toContain("Juz' 1 is yours");
    expect(whisper?.body.flags).toBe(64);

    // Someone else picks the same juz' from a stale menu.
    await send(component(claimA, { ...GUILD, userId: "reader2", values: ["1"] }));
    expect(fetchMock.calls.at(-1)?.body.content).toContain("was just taken");

    // Everyone else has already read juz' 2–30.
    const stmt = env.DB.prepare("INSERT INTO khatma_parts (khatma_id, juz, user_id, done) VALUES (?, ?, ?, 1)");
    await env.DB.batch(Array.from({ length: 29 }, (_, i) => stmt.bind(kid, i + 2, `r${i}`)));

    const done = await send(component(`kh:done:${kid}:en`, { ...GUILD, userId: "reader1" }));
    expect(done.data.embeds[0].description).toContain("Khatma complete");
    expect(done.data.components).toEqual([]);
    const status = await env.DB.prepare("SELECT status FROM khatma WHERE id = ?").bind(kid).first("status");
    expect(status).toBe("done");
    expect(await env.DB.prepare("SELECT juz_read FROM user_stats WHERE user_id = 'reader1'").first("juz_read")).toBe(1);
  });

  it("refuses to end someone else's khatma without Manage Server", async () => {
    await send(command("khatma", {}, { guildId: "g-end", userId: "owner" }, "start"));
    const denied = await send(command("khatma", {}, { guildId: "g-end", userId: "random" }, "end"));
    expect(denied.data.content).toContain("Only the person");
    const ok = await send(
      command("khatma", {}, { guildId: "g-end", userId: "mod", permissions: String(1 << 5) }, "end"),
    );
    expect(ok.data.embeds[0].description).toContain("ended");
  });
});

describe("/me delete my data", () => {
  it("asks first, then erases the presser's data and anonymises shared records", async () => {
    const me = "eraser";
    const db = env.DB;
    await db.batch([
      db.prepare(
        "INSERT INTO subs (id, kind, channel_id, city, tz) VALUES ('u:eraser', 'user', 'dm', 'Rabat', 'Africa/Casablanca')",
      ),
      db.prepare("INSERT INTO sent_log (sub_id, event, day) VALUES ('u:eraser', 'morning', '2026-12-04')"),
      db.prepare("INSERT INTO completions (user_id, wird, day) VALUES ('eraser', 'morning', '2026-12-04')"),
      db.prepare("INSERT INTO completions (user_id, wird, day) VALUES ('keeper', 'morning', '2026-12-04')"),
      db.prepare("INSERT INTO user_stats (user_id, tasbih_total, juz_read) VALUES ('eraser', 99, 1)"),
      db.prepare("INSERT INTO khatma (guild_id, started_by) VALUES ('g-erase', 'eraser')"),
    ]);
    const kid = await db.prepare("SELECT id FROM khatma WHERE guild_id = 'g-erase'").first<number>("id");
    await db.batch([
      db.prepare("INSERT INTO khatma_parts (khatma_id, juz, user_id, done) VALUES (?, 1, 'eraser', 1)").bind(kid),
      db.prepare("INSERT INTO khatma_parts (khatma_id, juz, user_id, done) VALUES (?, 2, 'eraser', 0)").bind(kid),
    ]);

    const view = await send(command("me", {}, { userId: me }));
    expect(findButton(view.data, "me:erase")).toBeDefined();

    const ask = await send(component("me:erase", { userId: me, ephemeral: true }));
    expect(ask.type).toBe(7);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM completions WHERE user_id = 'eraser'").first("n")).toBe(1);

    const kept = await send(component("me:keep", { userId: me, ephemeral: true }));
    expect(kept.data.components).toEqual([]);
    expect(await db.prepare("SELECT COUNT(*) AS n FROM completions WHERE user_id = 'eraser'").first("n")).toBe(1);

    const done = await send(component("me:erase!", { userId: me, ephemeral: true }));
    expect(done.data.embeds[0].description).toContain("deleted");
    const count = (sql: string) => db.prepare(sql).first("n");
    expect(await count("SELECT COUNT(*) AS n FROM subs WHERE id = 'u:eraser'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM sent_log WHERE sub_id = 'u:eraser'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM completions WHERE user_id = 'eraser'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM user_stats WHERE user_id = 'eraser'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM khatma_parts WHERE user_id = 'eraser'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM khatma_parts WHERE khatma_id = " + kid + " AND done = 1")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM khatma WHERE started_by = 'eraser'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM completions WHERE user_id = 'keeper'")).toBe(1);
  });
});
