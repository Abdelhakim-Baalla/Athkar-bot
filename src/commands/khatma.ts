import type { APIInteractionResponse } from "discord-api-types/v10";
import { MessageFlags } from "../discord/constants.ts";
import { JUZ_STARTS, surah } from "../content/quran.ts";
import type { Ctx } from "../interactions/context.ts";
import { button, COLORS, respond, row, select, type MessageData } from "../discord/ui.ts";
import { translator, type Translator } from "../i18n/strings.ts";
import { uiLang } from "../i18n/languages.ts";

interface Khatma {
  id: number;
  guild_id: string;
  started_by: string;
  status: "active" | "done" | "ended";
  created_at: number;
  finished_at: number | null;
}
interface Part {
  juz: number;
  user_id: string;
  done: number;
}

async function loadParts(db: D1Database, id: number): Promise<Part[]> {
  return (await db.prepare("SELECT juz, user_id, done FROM khatma_parts WHERE khatma_id = ?").bind(id).all<Part>())
    .results;
}

const juzLabel = (j: number, ui: string) => {
  const start = JUZ_STARTS[j - 1]!;
  const s = surah(start.surah)!;
  return ui === "ar"
    ? `الجزء ${j} · سورة ${s.ar} ${start.surah}:${start.ayah}`
    : `Juz' ${j} · ${s.en} ${start.surah}:${start.ayah}`;
};

export function khatmaView(k: Khatma, parts: Part[], lang: string, t: Translator): MessageData {
  const ui = uiLang(lang);
  const byJuz = new Map(parts.map((p) => [p.juz, p]));
  const cell = (j: number) => (byJuz.get(j)?.done ? "🟩" : byJuz.has(j) ? "🟨" : "⬜");
  const grid = [0, 10, 20].map(
    (o) =>
      `\`${String(o + 1).padStart(2, "0")}–${o + 10}\` ${Array.from({ length: 10 }, (_, i) => cell(o + i + 1)).join("")}`,
  );
  const done = parts.filter((p) => p.done).length;
  const reading = parts.length - done;
  const people = new Set(parts.map((p) => p.user_id)).size;

  if (k.status !== "active") {
    const days = Math.max(1, Math.ceil(((k.finished_at ?? k.created_at) - k.created_at) / 86_400));
    return {
      embeds: [
        {
          color: k.status === "done" ? COLORS.green : COLORS.gray,
          author: { name: `📚 ${t("khatma_title")}` },
          description: [
            k.status === "done" ? t("khatma_complete", { people, days }) : t("khatma_ended"),
            "",
            ...grid,
          ].join("\n"),
        },
      ],
      components: [],
    };
  }

  const free = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => from + i)
      .filter((j) => !byJuz.has(j))
      .map((j) => ({ label: juzLabel(j, ui), value: String(j) }));
  const menu = (from: number, to: number, part: "a" | "b") => {
    const options = free(from, to);
    return select(
      `kh:claim:${k.id}:${lang}:${part}`,
      t("khatma_claim_ph", { from, to }),
      options.length ? options : [{ label: "—", value: "0" }],
      { disabled: !options.length },
    );
  };

  return {
    embeds: [
      {
        color: COLORS.teal,
        author: { name: `📚 ${t("khatma_title")}` },
        description: [
          t("khatma_desc"),
          "",
          ...grid,
          "",
          t("khatma_legend"),
          t("khatma_progress", { done, reading, people }),
        ].join("\n"),
      },
    ],
    components: [
      row(menu(1, 15, "a")),
      row(menu(16, 30, "b")),
      row(
        button(`kh:done:${k.id}:${lang}`, t("khatma_btn_done"), { emoji: "✅" }),
        button(`kh:rel:${k.id}:${lang}`, t("khatma_btn_release"), { emoji: "↩️" }),
      ),
    ],
  };
}

const activeKhatma = (db: D1Database, guildId: string) =>
  db.prepare("SELECT * FROM khatma WHERE guild_id = ? AND status = 'active'").bind(guildId).first<Khatma>();

export async function khatmaCommand(ctx: Ctx): Promise<APIInteractionResponse> {
  if (!ctx.guildId) return ctx.whisper("guild_only");
  const { lang, t } = await ctx.lang();
  const db = ctx.env.DB;
  const sub = ctx.subcommand ?? "status";
  let k = await activeKhatma(db, ctx.guildId);

  if (sub === "start") {
    if (k) {
      const view = khatmaView(k, await loadParts(db, k.id), lang, t);
      return respond.message({ ...view, content: t("khatma_exists") });
    }
    k = await db
      .prepare("INSERT INTO khatma (guild_id, started_by) VALUES (?, ?) RETURNING *")
      .bind(ctx.guildId, ctx.userId)
      .first<Khatma>();
    return respond.message(khatmaView(k!, [], lang, t));
  }
  if (!k) return ctx.whisper("khatma_none");
  if (sub === "end") {
    if (k.started_by !== ctx.userId && !ctx.canManageGuild()) return ctx.whisper("khatma_end_denied");
    k = await db
      .prepare("UPDATE khatma SET status = 'ended', finished_at = unixepoch() WHERE id = ? RETURNING *")
      .bind(k.id)
      .first<Khatma>();
    return respond.message(khatmaView(k!, await loadParts(db, k!.id), lang, t));
  }
  return respond.message(khatmaView(k, await loadParts(db, k.id), lang, t));
}

export async function khatmaComponent(ctx: Ctx): Promise<APIInteractionResponse> {
  const [, action, idRaw, lang = "en"] = ctx.customId.split(":");
  const ui = uiLang(lang);
  const t = translator(ui);
  const db = ctx.env.DB;
  const id = Number(idRaw);
  const k = await db.prepare("SELECT * FROM khatma WHERE id = ?").bind(id).first<Khatma>();
  if (!k || k.guild_id !== ctx.guildId) return ctx.whisper("unknown_action");
  if (k.status !== "active") return respond.update(khatmaView(k, await loadParts(db, id), lang, t));

  // Private confirmation sent after we update the public message.
  const whisperLater = (content: string) =>
    ctx.exec.waitUntil(
      ctx.rest.followup(ctx.i.token, { content, flags: MessageFlags.Ephemeral, allowed_mentions: { parse: [] } }),
    );

  if (action === "claim") {
    const juz = Number(ctx.selectValues[0]);
    if (!(juz >= 1 && juz <= 30)) return ctx.whisper("unknown_action");
    const res = await db
      .prepare("INSERT INTO khatma_parts (khatma_id, juz, user_id) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
      .bind(id, juz, ctx.userId)
      .run();
    const parts = await loadParts(db, id);
    if (!res.meta.changes) {
      whisperLater(t("khatma_taken", { juz }));
    } else {
      const start = JUZ_STARTS[juz - 1]!;
      const s = surah(start.surah)!;
      whisperLater(t("khatma_claimed", { juz, surah: ui === "ar" ? s.ar : s.en, s: start.surah, a: start.ayah }));
    }
    return respond.update(khatmaView(k, parts, lang, t));
  }

  if (action === "done" || action === "rel") {
    const changed =
      action === "done"
        ? await db
            .prepare(
              "UPDATE khatma_parts SET done = 1, updated_at = unixepoch() WHERE khatma_id = ? AND user_id = ? AND done = 0 RETURNING juz",
            )
            .bind(id, ctx.userId)
            .all<{ juz: number }>()
        : await db
            .prepare("DELETE FROM khatma_parts WHERE khatma_id = ? AND user_id = ? AND done = 0 RETURNING juz")
            .bind(id, ctx.userId)
            .all<{ juz: number }>();
    const juzs = changed.results.map((r) => r.juz).sort((a, b) => a - b);
    if (!juzs.length) return ctx.whisper("khatma_none_claimed");
    const list = juzs.join(", ");
    let current = k;
    if (action === "done") {
      await db
        .prepare(
          "INSERT INTO user_stats (user_id, juz_read) VALUES (?, ?) ON CONFLICT DO UPDATE SET juz_read = juz_read + excluded.juz_read",
        )
        .bind(ctx.userId, juzs.length)
        .run();
      const doneCount =
        (await db
          .prepare("SELECT COUNT(*) AS n FROM khatma_parts WHERE khatma_id = ? AND done = 1")
          .bind(id)
          .first<number>("n")) ?? 0;
      if (doneCount >= 30) {
        current = (await db
          .prepare("UPDATE khatma SET status = 'done', finished_at = unixepoch() WHERE id = ? RETURNING *")
          .bind(id)
          .first<Khatma>())!;
      }
      whisperLater(t("khatma_marked", { list }));
    } else {
      whisperLater(t("khatma_released", { list }));
    }
    return respond.update(khatmaView(current, await loadParts(db, id), lang, t));
  }
  return ctx.whisper("unknown_action");
}
