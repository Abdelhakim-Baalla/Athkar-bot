/**
 * Renders the bot's real Discord message payloads (embeds, buttons, selects)
 * as HTML, in the look of Discord's dark theme. Used by scripts/build-site.ts
 * to pre-render the page and by the page itself when a visitor changes state.
 * Plain ES module, no dependencies.
 */

const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );

// Emoji are drawn as Twemoji images, the way Discord draws them.
const EMOJI_RE = /\p{Extended_Pictographic}(?:️|⃣)?(?:‍\p{Extended_Pictographic}️?)*/gu;
export const emojiCode = (e) =>
  [...e]
    .map((c) => c.codePointAt(0).toString(16))
    .filter((c) => c !== "fe0f")
    .join("-");
export const findEmoji = (text) => String(text ?? "").match(EMOJI_RE) ?? [];
const emojiImg = (e, base) => `<img class="dc-emoji" src="${base}${emojiCode(e)}.svg" alt="${e}" draggable="false">`;
const withEmoji = (html, base) => html.replace(EMOJI_RE, (e) => emojiImg(e, base));

const pad = (n) => String(n).padStart(2, "0");

function clock(unix, tz) {
  return new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone: tz,
  }).format(unix * 1000);
}

function relative(unix, now) {
  const diff = unix - now;
  const abs = Math.abs(diff);
  const fmt = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  if (abs < 3600) return fmt.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return fmt.format(Math.round(diff / 3600), "hour");
  return fmt.format(Math.round(diff / 86400), "day");
}

/** Discord-flavoured markdown, the subset the bot uses. */
export function markdown(text, o) {
  const lines = String(text ?? "").split("\n");
  const out = lines.map((raw) => {
    let line = esc(raw);
    let sub = false;
    if (line.startsWith("-# ")) {
      sub = true;
      line = line.slice(3);
    }
    line = line
      .replace(/`([^`]+)`/g, "<code>$1</code>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*])\*([^*\s][^*]*?)\*(?!\*)/g, "$1<em>$2</em>")
      .replace(/&lt;t:(\d+):([tTdDfFR])&gt;/g, (_, u, style) => {
        const n = Number(u);
        const label = style === "R" ? relative(n, o.now) : clock(n, o.tz);
        return `<span class="dc-ts" data-ts="${n}" data-style="${style}">${label}</span>`;
      })
      .replace(/&lt;@!?(\d+)&gt;/g, (_, id) => `<span class="dc-mention">@${esc(o.users?.[id] ?? "member")}</span>`)
      .replace(/&lt;#(\d+)&gt;/g, () => `<span class="dc-mention">#${esc(o.channel)}</span>`)
      .replace(/&lt;@&amp;(\d+)&gt;/g, () => `<span class="dc-mention">@${esc(o.role)}</span>`)
      .replace(/\[([^\]]+)\]\((https?:[^)\s]+)\)/g, '<a href="$2" rel="noopener" target="_blank">$1</a>');
    return sub ? `<span class="dc-sub">${line}</span>` : line;
  });
  return withEmoji(out.join("<br>"), o.emojiBase);
}

const BTN = { 1: "primary", 2: "secondary", 3: "success", 4: "danger", 5: "link" };

function renderButton(b, o) {
  const emoji = b.emoji?.name ? emojiImg(b.emoji.name, o.emojiBase) : "";
  const style = BTN[b.style] ?? "secondary";
  // Discord draws a plain check glyph; an icon keeps it from reading as an emoji.
  const label =
    b.label === "✓"
      ? '<svg class="dc-check" viewBox="0 0 24 24" aria-label="Done"><path fill="currentColor" d="M9.6 16.6 5 12l1.4-1.4 3.2 3.2 8-8L19 7.2z"/></svg>'
      : b.label
        ? `<span>${esc(b.label)}</span>`
        : "";
  const ext =
    style === "link"
      ? '<svg class="dc-ext" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15 2a1 1 0 1 0 0 2h3.6l-7.3 7.3a1 1 0 0 0 1.4 1.4L20 5.4V9a1 1 0 1 0 2 0V3a1 1 0 0 0-1-1h-6Z"/><path fill="currentColor" d="M5 5a3 3 0 0 0-3 3v11a3 3 0 0 0 3 3h11a3 3 0 0 0 3-3v-6a1 1 0 1 0-2 0v6a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h6a1 1 0 1 0 0-2H5Z"/></svg>'
      : "";
  const id = b.custom_id ? ` data-id="${esc(b.custom_id)}"` : "";
  return `<span class="dc-btn dc-btn--${style}${b.disabled ? " is-disabled" : ""}"${id}>${emoji}${label}${ext}</span>`;
}

function renderComponent(c, o) {
  if (c.type === 2) return renderButton(c, o);
  if (c.type === 3)
    return `<span class="dc-select"><span>${esc(c.placeholder ?? c.options?.[0]?.label ?? "")}</span><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M5.3 9.3a1 1 0 0 1 1.4 0L12 14.6l5.3-5.3a1 1 0 1 1 1.4 1.4l-6 6a1 1 0 0 1-1.4 0l-6-6a1 1 0 0 1 0-1.4Z"/></svg></span>`;
  return "";
}

function renderEmbed(e, o) {
  const color = `#${(e.color ?? 0x4e5058).toString(16).padStart(6, "0")}`;
  const parts = [];
  if (e.author?.name) parts.push(`<div class="dc-author">${withEmoji(esc(e.author.name), o.emojiBase)}</div>`);
  if (e.title) {
    const t = markdown(e.title, o);
    parts.push(
      e.url
        ? `<a class="dc-title" href="${esc(e.url)}" rel="noopener" target="_blank">${t}</a>`
        : `<div class="dc-title">${t}</div>`,
    );
  }
  if (e.description) parts.push(`<div class="dc-desc"${o.dir(e.description)}>${markdown(e.description, o)}</div>`);
  if (e.fields?.length) {
    const fields = e.fields
      .map((f) => {
        const name = f.name === "​" ? "" : `<div class="dc-fname">${markdown(f.name, o)}</div>`;
        return `<div class="dc-field${f.inline ? " is-inline" : ""}">${name}<div class="dc-fvalue"${o.dir(f.value)}>${markdown(f.value, o)}</div></div>`;
      })
      .join("");
    parts.push(`<div class="dc-fields">${fields}</div>`);
  }
  if (e.footer?.text) parts.push(`<div class="dc-footer">${markdown(e.footer.text, o)}</div>`);
  return `<div class="dc-embed" style="--bar:${color}">${parts.join("")}</div>`;
}

const ARABIC = /[؀-ۿ]/;
const LATIN = /[A-Za-z]/;

/**
 * @param {object} msg   Discord message payload ({content, embeds, components})
 * @param {object} opts  {time, now, tz, channel, role, ephemeral, command, user, avatar, emojiBase, highlight, id}
 */
export function renderMessage(msg, opts = {}) {
  const o = {
    now: opts.now ?? Math.floor(Date.now() / 1000),
    tz: opts.tz ?? "UTC",
    channel: opts.channel ?? "athkar",
    role: opts.role ?? "athkar",
    emojiBase: opts.emojiBase ?? "/emoji/",
    users: opts.users ?? {},
    // Mostly-Arabic blocks read right to left, as Discord shows them.
    dir: (s) => (ARABIC.test(s ?? "") && !LATIN.test(s ?? "") ? ' dir="rtl"' : ""),
  };
  const head = [
    `<span class="dc-name">${esc(opts.bot ?? "Athkar Bot")}</span>`,
    '<span class="dc-app">App</span>',
    opts.time != null
      ? `<span class="dc-time" data-at="${opts.time}">${esc(opts.timeLabel ?? `Today at ${clock(opts.time, o.tz)}`)}</span>`
      : "",
  ].join("");
  const reply = opts.command
    ? `<div class="dc-reply"><span class="dc-reply-user">${esc(opts.user ?? "Maryam")}</span> used <span class="dc-reply-cmd">/${esc(opts.command)}</span></div>`
    : "";
  const content = msg.content ? `<div class="dc-content">${markdown(msg.content, o)}</div>` : "";
  const embeds = (msg.embeds ?? []).map((e) => renderEmbed(e, o)).join("");
  const rows = (msg.components ?? [])
    .map((r) => `<div class="dc-row">${(r.components ?? []).map((c) => renderComponent(c, o)).join("")}</div>`)
    .join("");
  const eph = opts.ephemeral
    ? `<div class="dc-eph"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 5C5.6 5 2.2 10.6 2 11.5c.2.9 3.6 6.5 10 6.5s9.8-5.6 10-6.5C21.8 10.6 18.4 5 12 5Zm0 10.5a4 4 0 1 1 0-8 4 4 0 0 1 0 8Zm0-2a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z"/></svg>Only you can see this · <span class="dc-link">Dismiss message</span></div>`
    : "";
  const cls = `dc-msg${reply ? " has-reply" : ""}${opts.highlight ? " is-highlight" : ""}`;
  const id = opts.id ? ` data-msg="${esc(opts.id)}"` : "";
  return `<div class="${cls}"${id}>${reply}<img class="dc-avatar" src="${esc(opts.avatar ?? "/img/avatar.png")}" alt="" width="40" height="40"><div class="dc-body"><div class="dc-head">${head}</div>${content}${embeds}${rows ? `<div class="dc-rows">${rows}</div>` : ""}${eph}</div></div>`;
}

/** Re-label every relative or clock timestamp inside `root` (after a city or clock change). */
export function retime(root, { now, tz }) {
  for (const el of root.querySelectorAll(".dc-ts")) {
    const n = Number(el.dataset.ts);
    el.textContent = el.dataset.style === "R" ? relative(n, now) : clock(n, tz);
  }
}

export { clock, pad };
