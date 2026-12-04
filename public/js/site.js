import { clock, renderMessage } from "./discord.js";
import { CITIES, composeChannel, dayTexts, FOCUS, fillTokens, makePlan, nextReminder, USERS } from "./day.js";
import * as lib from "./schedule.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
document.documentElement.classList.add("motion");

// ---- motion: the stripe counts, the parts of each section rise -------------------

function stripes() {
  for (const band of $$(".stripe")) {
    const w = band.getBoundingClientRect().width || window.innerWidth;
    const n = Math.ceil(w / 56) + 1;
    band.innerHTML = Array.from({ length: n }, (_, i) => `<span style="--n:${i}"></span>`).join("");
  }
  requestAnimationFrame(() => requestAnimationFrame(() => $$(".stripe.count").forEach((b) => b.classList.add("in"))));
}

function entrances() {
  const els = $$(".rise");
  if (!("IntersectionObserver" in window) || reduced.matches) return;
  // An element is hidden ("armed") only when it is about to scroll into view, then revealed as it
  // enters, so nothing the visitor has not reached yet ever sits hidden.
  const reveal = new IntersectionObserver(
    (entries) => {
      for (const e of entries)
        if (e.isIntersecting) {
          requestAnimationFrame(() => e.target.classList.add("in"));
          reveal.unobserve(e.target);
          arm.unobserve(e.target);
        }
    },
    { rootMargin: "0px 0px -6% 0px" },
  );
  const arm = new IntersectionObserver(
    (entries) => {
      // Armed within a screen below the viewport; disarmed again if the visitor turns back first.
      for (const e of entries)
        if (!e.target.classList.contains("in")) e.target.classList.toggle("armed", e.isIntersecting);
    },
    { rootMargin: "0px 0px 100% 0px" },
  );
  els.forEach((e) => {
    arm.observe(e);
    reveal.observe(e);
  });
}

stripes();
entrances();

// ---- content ------------------------------------------------------------------------

let F;
try {
  F = await (await fetch("/data/fragments.json")).json();
} catch {
  F = null; // the pre-rendered page stays as it is
}

if (F) {
  initDay();
  initReader();
  initOutput();
  initCommands();
}
initAdd();

// ---- a day in your server: the live city schedule ------------------------------------

function initDay() {
  const channel = $("#channel");
  const select = $("#city");
  const note = $("#city-note");
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let city = CITIES.find((c) => c.tz === tz) ?? CITIES[0];
  let plan;
  let stage = "hero";

  select.innerHTML = CITIES.map((c, i) => `<option value="${i}">${c.name}</option>`).join("");
  select.value = String(CITIES.indexOf(city));
  $(".city").hidden = false;

  function focus(name, animate = true) {
    stage = name;
    const id = FOCUS[name];
    const box = channel.parentElement;
    const target = channel.querySelector(`[data-msg="${id}"]`) ?? channel.querySelector(".dc-msg");
    if (!target) return;
    for (const m of $$(".dc-msg", channel)) {
      const on = name !== "hero" && (m === target || (name === "night" && m.dataset.msg === "fast"));
      m.classList.toggle("is-highlight", on);
    }
    const max = Math.max(0, channel.scrollHeight - box.clientHeight);
    const y = Math.min(max, Math.max(0, target.offsetTop - 24));
    if (!animate) channel.style.transition = "none";
    channel.style.transform = `translateY(${-y}px)`;
    if (!animate) requestAnimationFrame(() => (channel.style.transition = ""));
  }

  function render() {
    plan = makePlan(lib, city);
    channel.innerHTML = composeChannel(F, plan, lib, renderMessage);
    const texts = dayTexts(plan, lib, clock);
    for (const el of $$("[data-bind]")) {
      const v = texts[el.dataset.bind];
      if (v != null) el.textContent = v;
    }
    focus(stage, false);
  }

  select.addEventListener("change", () => {
    city = CITIES[Number(select.value)];
    note.textContent = "Your location is used on this page only and never leaves your browser.";
    render();
  });

  $("#locate").addEventListener("click", () => {
    if (!navigator.geolocation) {
      note.textContent = "This browser cannot share a location. Pick a city instead.";
      return;
    }
    note.textContent = "Finding your location…";
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        city = { name: "your location", lat: pos.coords.latitude, lon: pos.coords.longitude, tz, cc: null };
        note.textContent = `Times for ${pos.coords.latitude.toFixed(2)}, ${pos.coords.longitude.toFixed(2)}, in ${tz}.`;
        render();
      },
      () => (note.textContent = "No location was shared. Pick a city instead."),
      { maximumAge: 600000, timeout: 10000 },
    );
  });

  // The statement nearest the middle of the screen drives the channel.
  const steps = $$(".step");
  const hero = $(".hero");
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const name = e.target === hero ? "hero" : e.target.dataset.state;
        steps.forEach((s) => s.classList.toggle("is-active", s === e.target || (e.target === hero && s === steps[0])));
        focus(name);
      }
    },
    { rootMargin: "-45% 0px -45% 0px" },
  );
  [hero, ...steps].forEach((s) => io.observe(s));
  addEventListener("resize", () => focus(stage, false));
  render();
}

// ---- the reader -----------------------------------------------------------------------

function initReader() {
  const view = $("#reader-view");
  const tabs = $$(".tabs [role=tab]");
  const show = (tab) => {
    tabs.forEach((t) => {
      t.setAttribute("aria-selected", String(t === tab));
      t.tabIndex = t === tab ? 0 : -1;
    });
    view.innerHTML = renderMessage(F.reader[tab.dataset.wird], { ephemeral: true, command: "athkar", users: USERS });
  };
  tabs.forEach((t, i) => {
    t.tabIndex = i === 0 ? 0 : -1;
    t.addEventListener("click", () => show(t));
    t.addEventListener("keydown", (e) => {
      const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
      if (!d) return;
      const next = tabs[(i + d + tabs.length) % tabs.length];
      next.focus();
      show(next);
    });
  });
}

// ---- verse and hadith, with live controls ----------------------------------------------

function initOutput() {
  const out = $("#output");
  const explain = $("#explain");
  const explainLabel = $("#explain-label");
  const play = $("#play");
  const playLabel = $("#play-label");
  const state = { lang: "en", kind: "verse", explain: false };

  const listen = F.verse.en.components?.[0]?.components?.find((c) => c.url?.includes("everyayah"))?.url;
  const audio = new Audio();
  audio.preload = "none";

  function render() {
    const L = state.lang;
    const main = state.kind === "verse" ? F.verse[L] : F.hadith[L];
    const extra = state.kind === "verse" ? F.tafsir[L] : F.explanation[L];
    let html = renderMessage(main, { command: state.kind, users: USERS });
    if (state.explain) html += renderMessage(extra, { ephemeral: true, users: USERS });
    out.innerHTML = html;
    if (!audio.paused && state.kind === "verse") markListen(true);
    out.scrollTop = state.explain ? out.scrollHeight : 0;
  }

  function markListen(on) {
    for (const b of $$(".dc-btn--link", out))
      if (b.textContent.includes("Listen") || b.textContent.includes("Écouter") || b.textContent.includes("استمع"))
        b.classList.toggle("is-pressed", on);
  }

  $$("#lang input").forEach((r) =>
    r.addEventListener("change", () => {
      state.lang = r.value;
      render();
    }),
  );
  $$("#kind input").forEach((r) =>
    r.addEventListener("change", () => {
      state.kind = r.value;
      explainLabel.textContent = state.kind === "verse" ? "Show the tafsir" : "Show the explanation";
      render();
    }),
  );
  explain.addEventListener("change", () => {
    state.explain = explain.checked;
    render();
  });

  play.addEventListener("click", () => {
    if (!listen) return;
    if (audio.paused) {
      if (!audio.src) audio.src = listen;
      audio.play().catch(() => (playLabel.textContent = "Could not play the recitation"));
    } else audio.pause();
  });
  const sync = () => {
    const on = !audio.paused && !audio.ended;
    play.setAttribute("aria-pressed", String(on));
    playLabel.textContent = on ? "Pause the recitation" : "Play Al-Baqarah 2:152";
    markListen(on);
  };
  ["play", "pause", "ended"].forEach((e) => audio.addEventListener(e, sync));
}

// ---- commands -------------------------------------------------------------------------

function initCommands() {
  const view = $("#cmd-view");
  const rows = $$(".cmd-row");
  const built = Math.floor(Date.parse(F.builtAt) / 1000);
  const casa = CITIES[0];
  const o = { users: USERS, tz: casa.tz };
  const setupFor = () => {
    const plan = makePlan(lib, casa);
    return fillTokens(F.setup, casa, nextReminder(plan));
  };
  const VIEWS = {
    athkar: () => renderMessage(F.reader.tasbih, { ...o, ephemeral: true, command: "athkar" }),
    dua: () => renderMessage(F.dua, { ...o, ephemeral: true, command: "dua" }),
    verse: () => renderMessage(F.verse.en, { ...o, command: "verse" }),
    hadith: () => renderMessage(F.hadith.en, { ...o, command: "hadith" }),
    prayer: () => renderMessage(F.prayer, { ...o, now: built, command: "prayer" }),
    tasbih: () => renderMessage(F.tasbih, { ...o, command: "tasbih", user: "Yusuf" }),
    khatma: () => renderMessage(F.khatma, { ...o, command: "khatma", user: "Amina" }),
    setup: () => renderMessage(setupFor(), { ...o, ephemeral: true, command: "setup" }),
    remind: () =>
      renderMessage(fillTokens(F.remind, casa, nextReminder(makePlan(lib, casa))), {
        ...o,
        ephemeral: true,
        command: "remind",
      }),
  };
  let current = "athkar";
  let timer;
  function activate(row) {
    const cmd = row.dataset.cmd;
    rows.forEach((r) => {
      const on = r === row;
      r.classList.toggle("is-active", on);
      $("button", r).setAttribute("aria-expanded", String(on));
    });
    if (cmd === current) return;
    current = cmd;
    clearTimeout(timer);
    if (reduced.matches) {
      view.innerHTML = VIEWS[cmd]();
      return;
    }
    view.classList.add("is-out");
    timer = setTimeout(() => {
      view.innerHTML = VIEWS[cmd]();
      view.classList.remove("is-out");
    }, 300);
  }
  for (const row of rows) {
    const b = $("button", row);
    b.addEventListener("click", () => activate(row));
    b.addEventListener("focus", () => activate(row));
    b.addEventListener("mouseenter", () => activate(row));
  }
}

// ---- add: to a server or to my account -------------------------------------------------

function initAdd() {
  const form = $("#add-form");
  const go = $("#add-go");
  for (const r of $$("input[name=to]", form)) {
    r.addEventListener("change", () => {
      const to = r.value;
      for (const li of $$("[data-for]", form)) li.hidden = li.dataset.for !== to;
      go.href = to === "server" ? "/invite" : "/install";
      form.action = go.href;
    });
  }
}
