import { env } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { wirdChapter } from "../src/content/hisn.ts";
import { localDay } from "../src/content/time.ts";
import { streaks } from "../src/storage/streaks.ts";
import { parseReaderId, step } from "../src/views/athkar.ts";
import { command, component, findButton, send } from "./helpers.ts";

describe("/athkar guided reader", () => {
  it("opens a private reader on the first dhikr with a counter", async () => {
    const res = await send(command("athkar", { type: "morning" }));
    expect(res.type).toBe(4);
    expect(res.data.flags).toBe(64); // ephemeral
    const first = wirdChapter("morning")!.items[0]!;
    expect(res.data.embeds[0].description).toBe(first.ar); // text shown exactly as published
    expect(findButton(res.data, "ath:tap:morning:0:0:0:")).toBeTruthy();
  });

  it("counts repetitions then moves on by itself", () => {
    const items = wirdChapter("morning")!.items;
    const idx = items.findIndex((i) => i.repeat === 3);
    let s: ReturnType<typeof step> = { wird: "morning", i: idx, c: 0, mode: 0, lang: "en" };
    s = step("tap", s);
    expect(s).toMatchObject({ i: idx, c: 1 });
    s = step("tap", s as Exclude<typeof s, "done">);
    s = step("tap", s as Exclude<typeof s, "done">);
    expect(s).toMatchObject({ i: idx + 1, c: 0 });
  });

  it("completes the wird, records it and shows the streak", async () => {
    const items = wirdChapter("sleep")!.items;
    const last = items.length - 1;
    const id = `ath:tap:sleep:${last}:${items[last]!.repeat - 1}:0:en`;
    const res = await send(component(id, { ephemeral: true, userId: "u-streak" }));
    expect(res.type).toBe(7); // update in place
    expect(res.data.embeds[0].title).toContain("accept");
    expect(res.data.embeds[0].description).toContain("1-day streak");
    const row = await env.DB.prepare("SELECT wird, day FROM completions WHERE user_id = 'u-streak'").first();
    expect(row).toEqual({ wird: "sleep", day: localDay(new Date(), "UTC") });
  });

  it("translation toggle shows the English translation", async () => {
    const res = await send(component("ath:m1:morning:2:0:0:en", { ephemeral: true }));
    const fields = res.data.embeds[0].fields.map((f: any) => f.name);
    expect(fields[0]).toBe("Translation (English)");
    expect(findButton(res.data, "ath:m0:")).toBeTruthy();
  });

  it("a public share card opens a fresh private reader for whoever taps Start", async () => {
    const card = await send(command("athkar", { type: "evening", share: true }));
    expect(card.data.flags).toBeUndefined();
    const start = findButton(card.data, "ath:start:evening");
    const res = await send(component(start.custom_id, { userId: "someone-else" }));
    expect(res.type).toBe(4);
    expect(res.data.flags).toBe(64);
    expect(res.data.embeds[0].footer.text).toContain("أمسينا"); // evening hint
  });

  it("speaks Arabic when the user chose Arabic", async () => {
    await env.DB.prepare("INSERT INTO subs (id, kind, lang) VALUES ('u:arab', 'user', 'ar')").run();
    const res = await send(command("athkar", { type: "morning" }, { userId: "arab" }));
    expect(res.data.embeds[0].author.name).toContain("أذكار الصباح");
    expect(parseReaderId(findButton(res.data, "ath:tap").custom_id)?.state.lang).toBe("ar");
  });
});

describe("/dua finder", () => {
  it("autocompletes Hisn al-Muslim chapters in English and Arabic", async () => {
    const en = await send(autocompleteDua("travel"));
    expect(en.data.choices.length).toBeGreaterThan(0);
    expect(en.data.choices[0].name.toLowerCase()).toContain("travel");
    const ar = await send(autocompleteDua("السفر"));
    expect(ar.data.choices.length).toBeGreaterThan(0);
  });

  it("opens the chosen chapter in the reader", async () => {
    const res = await send(command("dua", { topic: "28" }));
    expect(findButton(res.data, "ath:tap:c28:0:0:0")).toBeTruthy();
  });
});

describe("streak maths", () => {
  it("counts consecutive days and keeps yesterday's streak alive today", () => {
    expect(streaks(["2026-12-04", "2026-12-03", "2026-12-02", "2026-11-28"], "2026-12-04")).toEqual({
      current: 3,
      best: 3,
    });
    expect(streaks(["2026-12-03", "2026-12-02"], "2026-12-04")).toEqual({ current: 2, best: 2 });
    expect(streaks(["2026-12-01"], "2026-12-04")).toEqual({ current: 0, best: 1 });
    expect(streaks([], "2026-12-04")).toEqual({ current: 0, best: 0 });
  });
});

import { autocomplete } from "./helpers.ts";
function autocompleteDua(q: string) {
  return autocomplete("dua", "topic", q);
}
