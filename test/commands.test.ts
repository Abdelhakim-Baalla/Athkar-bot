import { env } from "cloudflare:test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getSub } from "../src/storage/db.ts";
import { autocomplete, command, component, findButton, mockFetch, send } from "./helpers.ts";

const HADITH = {
  id: "6274",
  title: "Whoever recites the last two verses of Surat al-Baqarah at night…",
  hadeeth: "Abu Mas'ud reported: The Prophet said: …",
  attribution: "Agreed upon",
  grade: "Authentic",
  explanation: "EXPLANATION TEXT",
  hints: ["Benefit one.", "Benefit two."],
  hadeeth_ar: "عن أبي مسعود رضي الله عنه …",
};

let fetchMock: ReturnType<typeof mockFetch>;
let quranStatus = 200;
beforeEach(() => {
  quranStatus = 200;
  fetchMock = mockFetch([
    [
      /quranenc\.com\/api\/v1\/translation\/aya\/(\w+)\/(\d+)\/(\d+)/,
      (url) => {
        if (quranStatus !== 200) return new Response("err", { status: quranStatus });
        const [, key, s, a] = /aya\/(\w+)\/(\d+)\/(\d+)/.exec(url)!;
        return {
          result: { sura: s, aya: a, arabic_text: `AR ${s}:${a}`, translation: `${key} ${s}:${a}`, footnotes: "" },
        };
      },
    ],
    [
      /quranenc\.com\/api\/v1\/translations\/list/,
      () => ({
        translations: [
          { key: "english_rwwad", title: "English - Rowwad", version: "1.0.21", language_iso_code: "en" },
          { key: "french_rashid", title: "French - Rachid Maach", version: "1.0.3", language_iso_code: "fr" },
        ],
      }),
    ],
    [
      /hadeethenc\.com\/api\/v1\/categories\/list/,
      () => [
        { id: "5", title: "Virtues", hadeeths_count: "10", parent_id: null },
        { id: "301", title: "Morning and Evening Dhikr", hadeeths_count: "7", parent_id: "268" },
      ],
    ],
    [/hadeethenc\.com\/api\/v1\/hadeeths\/list/, () => ({ data: [{ id: "6274" }], meta: { total_items: 7 } })],
    [/hadeethenc\.com\/api\/v1\/hadeeths\/one/, () => HADITH],
    [
      /geocoding-api\.open-meteo\.com/,
      () => ({
        results: [
          {
            name: "Casablanca",
            latitude: 33.58831,
            longitude: -7.61138,
            timezone: "Africa/Casablanca",
            country: "Morocco",
            country_code: "MA",
            admin1: "Casablanca-Settat",
          },
        ],
      }),
    ],
    [/discord\.com\/api\/v10\/webhooks\//, () => ({ id: "m" })],
    [/discord\.com\/api\/v10\/users\/@me\/channels/, () => ({ id: "dm-1" })],
    // A server that added the app without its bot user: Discord answers "Missing Access".
    [
      /discord\.com\/api\/v10\/channels\/c-noaccess\/messages/,
      () =>
        new Response(JSON.stringify({ code: 50001, message: "Missing Access" }), {
          status: 403,
          headers: { "content-type": "application/json" },
        }),
    ],
    [/discord\.com\/api\/v10\/channels\/.+\/messages/, () => ({ id: "m" })],
  ]);
});
afterEach(() => vi.restoreAllMocks());

const edits = () => fetchMock.calls.filter((c) => c.method === "PATCH" && c.url.includes("/messages/@original"));

describe("/verse", () => {
  it("defers, then shows the verse with translation name and version", async () => {
    const res = await send(command("verse", { surah: 2, ayah: 255 }));
    expect(res.type).toBe(5);
    const embed = edits().at(-1)!.body.embeds[0];
    expect(embed.title).toBe("Al-Baqara (البَقَرَةِ) · 2:255");
    expect(embed.description).toBe("AR 2:255 ﴿٢٥٥﴾");
    expect(embed.fields[0]).toMatchObject({ name: "English - Rowwad", value: "english_rwwad 2:255" });
    expect(embed.footer.text).toBe("QuranEnc.com — English - Rowwad · v1.0.21");
  });

  it("uses the chosen language, and the tafsir button opens Al-Mukhtasar privately", async () => {
    await send(command("verse", { surah: 1, ayah: 2, language: "fr" }));
    expect(edits().at(-1)!.body.embeds[0].footer.text).toContain("French - Rachid Maach · v1.0.3");
    const res = await send(component("qv:taf:1:2:fr", { userId: "x" }));
    expect(res).toMatchObject({ type: 5, data: { flags: 64 } });
    expect(edits().at(-1)!.body.embeds[0].description).toBe("french_mokhtasar 1:2");
  });

  it("navigates in place for its owner and privately for others", async () => {
    const own = await send(component("qv:next:1:7:en", { userId: "owner", ownerId: "owner" }));
    expect(own.type).toBe(6);
    expect(edits().at(-1)!.body.embeds[0].title).toContain("2:1");
    const other = await send(component("qv:next:1:7:en", { userId: "guest", ownerId: "owner" }));
    expect(other).toMatchObject({ type: 5, data: { flags: 64 } });
  });

  it("validates the ayah number and explains source outages", async () => {
    const bad = await send(command("verse", { surah: 1, ayah: 8 }));
    expect(bad.data.content).toContain("has 7 ayahs");
    quranStatus = 503;
    await send(command("verse", { surah: 1, ayah: 1 }));
    expect(edits().at(-1)!.body.content).toContain("couldn't reach QuranEnc.com");
  });

  it("autocompletes surah names", async () => {
    const res = await send(autocomplete("verse", "surah", "kahf"));
    expect(res.data.choices[0]).toMatchObject({ value: 18 });
  });
});

describe("/hadith", () => {
  it("shows an authentic hadith with grade, source and Arabic", async () => {
    await send(command("hadith", { topic: "301" }));
    const embed = edits().at(-1)!.body.embeds[0];
    expect(embed.title).toBe(HADITH.title);
    expect(embed.fields.map((f: any) => f.name)).toEqual(["Arabic", "Grade", "Reported by"]);
    expect(embed.url).toBe("https://hadeethenc.com/en/browse/hadith/6274");
  });

  it("explanation and benefits open privately", async () => {
    await send(component("hd:exp:6274:en"));
    expect(edits().at(-1)!.body.embeds[0].description).toBe("EXPLANATION TEXT");
    await send(component("hd:ben:6274:en"));
    expect(edits().at(-1)!.body.embeds[0].description).toBe("• Benefit one.\n• Benefit two.");
  });
});

describe("/prayer", () => {
  it("shows today's times, saves the first city, then remembers it", async () => {
    const first = await send(command("prayer", { city: "Casablanca" }, { userId: "pray" }));
    expect(first.type).toBe(4);
    expect(first.data.content).toContain("Saved **Casablanca**");
    expect(first.data.embeds[0].fields.map((f: any) => f.name.replace("▶ ", ""))).toEqual([
      "Fajr",
      "Sunrise",
      "Dhuhr",
      "Asr",
      "Maghrib",
      "Isha",
    ]);
    expect(first.data.embeds[0].footer.text).toContain("Morocco");
    const sub = await getSub(env.DB, "u:pray");
    expect(sub).toMatchObject({ city: "Casablanca", country: "MA", tz: "Africa/Casablanca" });

    const again = await send(command("prayer", {}, { userId: "pray" }));
    expect(again.data.embeds[0].title).toContain("Casablanca");
  });

  it("asks for a city when none is known", async () => {
    const res = await send(command("prayer", {}, { userId: "nocity", guildId: "g-nocity" }));
    expect(res.data.flags).toBe(64);
    expect(res.data.content).toContain("Which city");
  });
});

describe("/setup and reminders panel", () => {
  const MANAGER = { guildId: "g-setup", userId: "admin", permissions: String(1 << 5) };

  it("requires Manage Server", async () => {
    const res = await send(command("setup", { channel: "c1" }, { guildId: "g-setup", userId: "kid" }));
    expect(res.data.content).toContain("Manage Server");
  });

  it("saves the config, test-posts in the channel and schedules the next reminder", async () => {
    const res = await send(command("setup", { channel: "c-remind", city: "Casablanca", language: "fr" }, MANAGER));
    expect(res).toMatchObject({ type: 5, data: { flags: 64 } });
    const hello = fetchMock.calls.find((c) => c.url.endsWith("/channels/c-remind/messages"));
    expect(hello?.body.embeds[0].description).toContain("Les rappels seront publiés");
    const panel = edits().at(-1)!.body;
    expect(panel.embeds[0].title).toContain("rappels du serveur");
    const sub = (await getSub(env.DB, "g:g-setup"))!;
    expect(sub).toMatchObject({ channel_id: "c-remind", lang: "fr", country: "MA", f_morning: 1 });
    expect(sub.next_run).toBeGreaterThan(Date.now() / 1000);
  });

  it("offers the full invite when it cannot post in the channel", async () => {
    await send(command("setup", { channel: "c-noaccess" }, { ...MANAGER, guildId: "g-noaccess" }));
    const panel = edits().at(-1)!.body;
    expect(panel.content).toContain("can't post");
    const invite = panel.components.flatMap((r: any) => r.components).find((c: any) => c.url?.includes("scope=bot"));
    expect(invite?.url).toContain("permissions=19456");
  });

  it("toggles a reminder from the panel", async () => {
    await send(command("setup", { channel: "c-t" }, { ...MANAGER, guildId: "g-toggle" }));
    const res = await send(component("cfg:g:verse", { ...MANAGER, guildId: "g-toggle", ephemeral: true }));
    expect(res.type).toBe(7);
    expect((await getSub(env.DB, "g:g-toggle"))!.f_verse).toBe(0);
    const off = await send(component("cfg:g:off", { ...MANAGER, guildId: "g-toggle", ephemeral: true }));
    expect(off.data.embeds[0].description).toContain("No channel yet");
    expect((await getSub(env.DB, "g:g-toggle"))!.next_run).toBeNull();
  });

  it("/remind opens a DM and turns on personal reminders", async () => {
    await send(command("remind", {}, { userId: "solo", guildId: null }));
    const sub = (await getSub(env.DB, "u:solo"))!;
    expect(sub.channel_id).toBe("dm-1");
    expect(fetchMock.calls.some((c) => c.url.endsWith("/channels/dm-1/messages"))).toBe(true);
  });

  it("/settings saves language and city", async () => {
    const res = await send(
      command("settings", { language: "ar", city: "Casablanca", asr: "hanafi" }, { userId: "prefs" }),
    );
    expect(res.data.content).toBe("تم الحفظ ✅");
    expect(await getSub(env.DB, "u:prefs")).toMatchObject({ lang: "ar", asr_hanafi: 1, city: "Casablanca" });
  });
});

describe("/me, /help, /about", () => {
  it("/me shows private streaks", async () => {
    await env.DB.prepare(
      "INSERT INTO completions (user_id, wird, day) VALUES ('meuser', 'morning', date('now'))",
    ).run();
    const res = await send(command("me", {}, { userId: "meuser" }));
    expect(res.data.flags).toBe(64);
    expect(res.data.embeds[0].description).toContain("Morning athkar");
  });

  it("/about credits every content source", async () => {
    const res = await send(command("about"));
    const text = res.data.embeds[0].description as string;
    for (const s of ["Hisn al-Muslim", "QuranEnc.com", "HadeethEnc.com", "IslamHouse.com"]) expect(text).toContain(s);
  });
});
