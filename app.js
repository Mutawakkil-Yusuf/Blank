/* ═════════════════════════════════════════════════════════════════
   Blank — app logic
   ─────────────────────────────────────────────────────────────────
   A quiet diary that learned to write on a typewriter.
   The diary bones are unchanged: one page a day, read-only once
   the day turns, everything in localStorage on this device.
   The machine on top — paper, ink, rail, capsule, lamp, charms —
   is recreated from the Platen — Paper & Ink study in DESIGN_NOTES.md.

   Contents
     1. Storage        7.  Settings (paper · ink · capsule · lamp)
     2. Dates          8.  The machine (rail & capsule tracking)
     3. Markdown       9.  Editor (+ corrections, sheet limit)
     4. DOM helpers    10. Save status & close-day
     5. Toast          11. Views (today · reading · history · box)
     6. Theme          12. Export, backup & print    13. Studio & quick bar
                       14. Events    15. Boot
   ═════════════════════════════════════════════════════════════════ */

(function () {
  "use strict";

  const CHAR_LIMIT = 3000; /* Platen's sheet: 3,000 characters, spaces counted */

  /* ───────────────────────────────────────────────────────────────
     1. Storage
     ─────────────────────────────────────────────────────────────── */

  const KEY_PREFIX = "blank_entry_";
  const TRASH_PREFIX = "blank_trash_";
  const THEME_KEY = "blank_theme";
  const SETTINGS_KEY = "blank_settings";
  const DIVIDERS_KEY = "blank_dividers";

  const storage = {
    read(key) {
      let raw;
      try { raw = localStorage.getItem(key); }
      catch { return emptyEntry(); }
      if (!raw) return emptyEntry();
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && typeof parsed.html === "string") {
          return {
            html: parsed.html,
            createdAt: parsed.createdAt || null,
            updatedAt: parsed.updatedAt || null,
            settings: parsed.settings || null,
            dividerId: parsed.dividerId || null,
          };
        }
      } catch {}
      return { html: raw, createdAt: null, updatedAt: null, settings: null, dividerId: null };
    },
    write(key, entry) {
      try { localStorage.setItem(key, JSON.stringify(entry)); return true; } catch { return false; }
    },
    writeRaw(key, value) { try { localStorage.setItem(key, value); return true; } catch { return false; } },
    remove(key) { try { localStorage.removeItem(key); return true; } catch { return false; } },
    readRaw(key) { try { return localStorage.getItem(key) || ""; } catch { return ""; } },
    keysWithPrefix(prefix) {
      const keys = []; try { for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && k.startsWith(prefix)) keys.push(k.slice(prefix.length)); } } catch {} return keys;
    },
  };
  function emptyEntry() { return { html: "", createdAt: null, updatedAt: null, settings: null, dividerId: null }; }

  function loadDividers() {
    try { const v = JSON.parse(localStorage.getItem(DIVIDERS_KEY) || "[]"); return Array.isArray(v) ? v : []; } catch { return []; }
  }
  function saveDividers(list) { try { localStorage.setItem(DIVIDERS_KEY, JSON.stringify(list)); } catch {} }
  function dividerById(id) { return loadDividers().find((d) => d.id === id) || null; }
  const DIVIDER_COLOURS = ["#c9a0b4", "#7d8b66", "#c9992f", "#7d9db5", "#b0654a", "#9a7fc0"];

  /* ───────────────────────────────────────────────────────────────
     2. Dates
     ─────────────────────────────────────────────────────────────── */

  const dates = {
    todayKey(d = new Date()) { const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), day = String(d.getDate()).padStart(2, "0"); return `${y}-${m}-${day}`; },
    todayLabel(d = new Date()) { const weekday = d.toLocaleDateString("en-US", { weekday: "long" }), month = d.toLocaleDateString("en-US", { month: "long" }); return `${weekday} · ${month} ${d.getDate()}`; },
    longLabel(key) { return parseKey(key).toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" }); },
    shortLabel(key) { const date = parseKey(key), weekday = date.toLocaleDateString("en-US", { weekday: "long" }), month = date.toLocaleDateString("en-US", { month: "short" }); return `${weekday}, ${month} ${date.getDate()}`; },
    monthLabel(key) { return parseKey(key).toLocaleDateString("en-US", { month: "long", year: "numeric" }); },
    relative(key) { const date = parseKey(key), today = new Date(); today.setHours(0, 0, 0, 0); const days = Math.round((today - date) / 86400000); if (days === 1) return "yesterday"; if (days === 2) return "2 days ago"; if (days === 3) return "3 days ago"; if (days < 7) return `${days} days ago`; return ""; },
    greeting(hour = new Date().getHours()) { if (hour >= 5 && hour < 12) return "Good morning"; if (hour >= 12 && hour < 17) return "Good afternoon"; if (hour >= 17 && hour < 22) return "Good evening"; return "A quiet night"; },
    timeLabel(iso) { if (!iso) return ""; const d = new Date(iso); if (Number.isNaN(d.getTime())) return ""; return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }); }
  };
  function parseKey(key) { const [y, m, d] = key.split("-").map(Number); return new Date(y, m - 1, d); }

  /* ───────────────────────────────────────────────────────────────
     3. Markdown
     ─────────────────────────────────────────────────────────────── */

  const markdown = {
    escapeText(text) {
      return text
        .replace(/\\/g, "\\\\")
        .replace(/([`*_~[\]])/g, "\\$1");
    },
    inline(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        return markdown.escapeText(node.nodeValue || "");
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return "";
      const tag = node.tagName.toLowerCase();
      const inner = Array.from(node.childNodes).map(markdown.inline).join("");
      switch (tag) {
        case "br":     return "  \n";
        case "em":
        case "i":      return inner.trim() ? `*${inner}*` : inner;
        case "strong":
        case "b":      return inner.trim() ? `**${inner}**` : inner;
        case "code":   return inner ? `\`${inner}\`` : inner;
        case "del":
        case "s":
        case "strike": return inner.trim() ? `~~${inner}~~` : inner;
        case "a": {
          const href = node.getAttribute("href") || "";
          return href ? `[${inner}](${href})` : inner;
        }
        case "img": {
          const alt = node.getAttribute("alt") || "";
          const src = node.getAttribute("src") || "";
          return src ? `![${alt}](${src})` : "";
        }
        default: return inner;
      }
    },
    block(node) {
      if (node.nodeType === Node.TEXT_NODE) {
        return markdown.escapeText((node.nodeValue || "").trim());
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return "";
      const tag = node.tagName.toLowerCase();
      const inner = Array.from(node.childNodes).map(markdown.inline).join("");
      const heading = tag.match(/^h([1-6])$/);
      if (heading) {
        const level = Number(heading[1]);
        const text = inner.trim();
        return text ? `${"#".repeat(level)} ${text}` : "";
      }
      if (tag === "blockquote") {
        const text = inner.trim();
        if (!text) return "";
        return text.split("\n").map((l) => `> ${l}`.trimEnd()).join("\n");
      }
      if (tag === "ul" || tag === "ol") {
        const items = Array.from(node.children)
          .filter((c) => c.tagName.toLowerCase() === "li")
          .map((li, i) => {
            const marker = tag === "ol" ? `${i + 1}.` : "-";
            const content = Array.from(li.childNodes)
              .map(markdown.inline).join("")
              .trim()
              .replace(/\n{2,}/g, "\n");
            return `${marker} ${content}`;
          })
          .filter(Boolean);
        return items.join("\n");
      }
      if (tag === "pre") {
        const text = (node.textContent || "").replace(/\n+$/, "");
        return text ? "```\n" + text + "\n```" : "";
      }
      return inner.trim();
    },
    fromHTML(html) {
      if (!html) return "";
      const doc = document.implementation.createHTMLDocument();
      doc.body.innerHTML = html;
      return Array.from(doc.body.childNodes)
        .map(markdown.block)
        .map((chunk) => chunk.trim())
        .filter(Boolean)
        .join("\n\n");
    },
  };

  /* ───────────────────────────────────────────────────────────────
     4. DOM helpers
     ─────────────────────────────────────────────────────────────── */

  const $ = (id) => document.getElementById(id);

  function plainText(html) {
    if (!html) return "";
    const doc = document.implementation.createHTMLDocument();
    doc.body.innerHTML = html;
    return Array.from(doc.body.childNodes)
      .map((n) => (n.textContent || "").trim())
      .filter(Boolean)
      .join("\n\n");
  }

  function escapeHTML(s) {
    return s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  const prefersReducedMotion = () =>
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function formatCount(n) {
    return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  }

  /* ───────────────────────────────────────────────────────────────
     5. Toast
     ─────────────────────────────────────────────────────────────── */

  const toast = {
    el: $("toast"),
    timer: null,
    show(message) {
      this.el.textContent = message;
      this.el.classList.add("visible");
      clearTimeout(this.timer);
      this.timer = setTimeout(
        () => this.el.classList.remove("visible"),
        2400
      );
    },
  };

  /* ───────────────────────────────────────────────────────────────
     6. Theme
     ─────────────────────────────────────────────────────────────── */

  const theme = {
    btn: $("theme-toggle"),
    current() {
      return document.documentElement.dataset.theme || "light";
    },
    apply(name) {
      document.documentElement.dataset.theme = name;
      storage.write(THEME_KEY, name);
      const color = name === "dark" ? "#111318" : "#faf5ec";
      document
        .querySelectorAll('meta[name="theme-color"]')
        .forEach((m) => m.setAttribute("content", color));
    },
    toggle() {
      this.apply(this.current() === "dark" ? "light" : "dark");
    },
  };

  /* ───────────────────────────────────────────────────────────────
     7. Greeting
     ─────────────────────────────────────────────────────────────── */

  const greeting = {
    word: $("greeting-word"),
    date: $("greeting-date"),
    refresh() {
      this.word.textContent = dates.greeting();
      this.date.textContent = dates.todayLabel();
    },
  };

  /* ───────────────────────────────────────────────────────────────
     7b. Settings — the machine's setup, saved with each page
     ─────────────────────────────────────────────────────────────── */

  const PAPER_TINTS = [
    { id: "cream", name: "Cream", hex: "#f6efdd" },
    { id: "white", name: "Ivory", hex: "#fffdf4" },
    { id: "sky", name: "Sky", hex: "#dfeaf0" },
    { id: "blush", name: "Blush", hex: "#f3e2d8" },
  ];
  const CAPSULE_COLOURS = [
    { id: "cream", name: "Original", c1: "#fdf9ee", c2: "#e9e0c9" },
    { id: "tangerine", name: "Tangerine", c1: "#f6a24c", c2: "#e56a1f" },
    { id: "terracotta", name: "Terracotta", c1: "#c97a54", c2: "#a85a3e" },
    { id: "sage", name: "Sage", c1: "#a9b39a", c2: "#7d8b66" },
    { id: "cobalt", name: "Cobalt", c1: "#5b83d6", c2: "#2b4c9b" },
    { id: "charcoal", name: "Charcoal", c1: "#4a4d52", c2: "#22242a" },
    { id: "mustard", name: "Mustard", c1: "#eec25a", c2: "#d19a26" },
    { id: "burgundy", name: "Burgundy", c1: "#8e3a4c", c2: "#662636" },
    { id: "plum", name: "Plum", c1: "#6d5485", c2: "#4c355f" },
    { id: "teal", name: "Teal", c1: "#3d7d84", c2: "#25585f" },
    { id: "rose", name: "Rose", c1: "#e8b3c1", c2: "#d48aa0" },
    { id: "lime", name: "Lime", c1: "#cfd95e", c2: "#a9bd3d" },
    { id: "japan", name: "Japan", c1: "#efe6d2", c2: "#b9c4de" },
    { id: "italy", name: "Italy", c1: "#f3e9cf", c2: "#e5b83b" },
    { id: "peru", name: "Peru", c1: "#b03a5b", c2: "#28606b" },
  ];
  const CAPSULE_SHAPES = [
    { id: "classic", name: "Classic" },
    { id: "voxel", name: "Voxel" },
    { id: "volcanic", name: "Volcanic rock" },
    { id: "seaglass", name: "Sea glass" },
    { id: "meteor", name: "Meteor" },
    { id: "saddle", name: "Saddle leather" },
    { id: "pumpkin", name: "Lantern pumpkin" },
    { id: "franken", name: "Frankenstein" },
    { id: "crystal", name: "Crystal" },
    { id: "calavera", name: "Sugar calavera" },
    { id: "talavera", name: "Talavera" },
    { id: "tinheart", name: "Tin heart" },
    { id: "japan", name: "Magewappa" },
    { id: "italy", name: "Sicilian lemon" },
    { id: "peru", name: "Peruvian weave" },
  ];
  const CHARM_SVGS = {
    key: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="15" r="4"/><path d="M11 12 20 3M16.5 6.5l3 3M14 9l2.5 2.5"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 19C5 10 12 4 20 4c0 8-6 15-15 15z"/><path d="M5 19c3-6 7-9 11-11"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l2.6 5.6 6 .7-4.4 4.1 1.2 6-5.4-3-5.4 3 1.2-6L3.4 9.3l6-.7z"/></svg>',
    moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z"/></svg>',
    flower: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.2"/><circle cx="7.5" cy="12.5" r="3.2"/><circle cx="16.5" cy="12.5" r="3.2"/><path d="M12 15v6"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" aria-hidden="true"><path d="M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z"/></svg>',
  };
  const CHARMS = [
    { id: "key", name: "Key" },
    { id: "leaf", name: "Leaf" },
    { id: "star", name: "Star" },
    { id: "moon", name: "Moon" },
    { id: "flower", name: "Flower" },
    { id: "heart", name: "Heart" },
  ];

  const DEFAULT_SETTINGS = {
    paper: "cream", font: "typewriter", curve: "flat", margin: "normal",
    garden: false, gardenStyle: "meadow", painted: "none", mark: "none",
    typeSize: 18, ink: "fresh", darkness: 92,
    capsuleShape: "classic", capsuleColor: "cream",
    railFinish: "iron", railEnds: "ball",
    charms: [], charmLink: "chain",
    lamp: false, lampWarmth: 65, lampIntensity: 150, lampSpread: 112, lampReach: 120,
    corrections: "clean", soundVoice: "classic",
  };

  function loadSettings() {
    try {
      const raw = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
      const merged = { ...DEFAULT_SETTINGS, ...(raw && typeof raw === "object" ? raw : {}) };
      if (!Array.isArray(merged.charms)) merged.charms = [];
      return merged;
    } catch { return { ...DEFAULT_SETTINGS }; }
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings.current)); } catch {}
  }

  const settings = {
    current: loadSettings(),
    snapshot() { return JSON.parse(JSON.stringify(this.current)); },
  };

  const machinePage = $("page");
  const railEl = $("rail");

  function lampRGB(warmthPct) {
    const t = Math.min(1, Math.max(0, warmthPct / 100));
    const cool = [205, 225, 255], warm = [255, 190, 110];
    return cool.map((c, i) => Math.round(c + (warm[i] - c) * t)).join(" ");
  }

  function applySettings(s) {
    const page = machinePage;
    if (!page) return;
    page.dataset.paper = s.paper;
    page.dataset.font = s.font;
    page.dataset.curve = s.curve;
    page.dataset.margin = s.margin;
    page.dataset.ink = s.ink;
    page.dataset.garden = s.garden ? "on" : "off";
    page.dataset.gardenStyle = s.gardenStyle;
    page.dataset.painted = s.painted;
    page.dataset.mark = s.mark;
    page.style.setProperty("--type-size", `${s.typeSize / 16}rem`);
    page.style.setProperty("--ink-alpha", String(Math.min(1, Math.max(0.4, s.darkness / 100))));
    page.classList.toggle("lamp-on", !!s.lamp);

    page.style.setProperty("--lamp-rgb", lampRGB(s.lampWarmth));
    const reachPx = 150 + ((s.lampReach - 60) / 120) * 280;
    const beamW = Math.min(980, Math.max(140, 2 * reachPx * Math.tan((s.lampSpread * Math.PI / 180) / 2)));
    page.style.setProperty("--lamp-reach-px", `${Math.round(reachPx)}px`);
    page.style.setProperty("--lamp-beam-w", `${Math.round(beamW)}px`);
    page.style.setProperty("--lamp-dim-opacity", String(0.3 + (s.lampIntensity / 200) * 0.45));
    page.style.setProperty("--lamp-beam-opacity", String(Math.min(0.98, 0.3 + (s.lampIntensity / 200) * 0.72)));

    const colour = CAPSULE_COLOURS.find((c) => c.id === s.capsuleColor) || CAPSULE_COLOURS[0];
    /* only the live capsule and its studio preview take the chosen finish;
       the shape-grid thumbnails keep their own shapes */
    document.querySelectorAll("#capsule, #preview-capsule").forEach((cap) => {
      cap.style.setProperty("--cap-c1", colour.c1);
      cap.style.setProperty("--cap-c2", colour.c2);
      CAPSULE_SHAPES.forEach((sh) => cap.classList.toggle(`shape-${sh.id}`, sh.id === s.capsuleShape));
    });

    document.querySelectorAll(".rail").forEach((r) => {
      r.dataset.finish = s.railFinish;
      r.dataset.ends = s.railEnds;
    });

    document.querySelectorAll(".rail-charms").forEach((box) => {
      box.innerHTML = (s.charms || []).filter((id) => CHARM_SVGS[id]).map((id) =>
        `<span class="charm" data-link="${escapeHTML(s.charmLink || "chain")}"><span class="charm-link"></span>${CHARM_SVGS[id]}</span>`
      ).join("");
    });

    document.querySelectorAll("#lamp-toggle, #quick-lamp").forEach((b) => b.setAttribute("aria-pressed", String(!!s.lamp)));
    const lm = $("lamp-controls"), lstate = $("set-lamp-state");
    if (lm) lm.classList.toggle("lamp-controls-off", !s.lamp);
    if (lstate) lstate.textContent = s.lamp ? "on" : "off";
  }

  function updateSetting(key, value) {
    settings.current[key] = value;
    saveSettings();
    applySettings(settings.current);
    refreshStudio();
    machine.schedule();
    if (views.current === "today" && !editor.isEmpty()) editor.saveNow();
  }

  function setLamp(on) {
    settings.current.lamp = !!on;
    saveSettings();
    applySettings(settings.current);
    refreshStudio();
    machine.schedule();
  }

  /* ───────────────────────────────────────────────────────────────
     8. The machine — capsule & rail tracking
     ─────────────────────────────────────────────────────────────── */

  const machine = {
    capsule: $("capsule"),
    inner: $("capsule-inner"),
    x: 84,
    raf: 0,
    strikeTimer: null,
    schedule() {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => { this.raf = 0; this.update(); });
    },
    caretRect() {
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const r = sel.getRangeAt(0);
        /* only a text-node caret is trustworthy; an editor-element anchor
           (left behind when innerHTML is replaced) reports the first line */
        if (r.startContainer.nodeType === Node.TEXT_NODE && editor.el.contains(r.startContainer)) {
          try { const rects = r.getClientRects(); if (rects.length) return rects[rects.length - 1]; } catch {}
          try { const rect = r.getBoundingClientRect(); if (rect && (rect.height || rect.width)) return rect; } catch {}
        }
      }
      if (editor.isEmpty()) {
        /* a fresh sheet: the capsule waits at the first line, not the block bottom */
        const start = document.createRange();
        start.setStart(editor.el, 0);
        start.collapse(true);
        try { const rects = start.getClientRects(); if (rects.length) return rects[0]; } catch {}
        const er = editor.el.getBoundingClientRect();
        const fs = parseFloat(getComputedStyle(editor.el).fontSize) || 18;
        const lh = fs * 1.85;
        return { left: er.left, right: er.left, top: er.top, bottom: er.top + lh, width: 0, height: lh };
      }
      /* no live caret (returning to today, reading a kept page): rest at the end */
      const walker = document.createTreeWalker(editor.el, NodeFilter.SHOW_TEXT);
      let last = null, node;
      while ((node = walker.nextNode())) last = node;
      if (last) {
        const end = document.createRange();
        end.setStart(last, last.nodeValue.length);
        end.collapse(true);
        try { const rects = end.getClientRects(); if (rects.length) return rects[rects.length - 1]; } catch {}
        try { const rect = end.getBoundingClientRect(); if (rect && (rect.height || rect.width)) return rect; } catch {}
      }
      const er = editor.el.getBoundingClientRect();
      const fs = parseFloat(getComputedStyle(editor.el).fontSize) || 18;
      return { left: er.left, right: er.left, top: er.top, bottom: er.top + fs * 1.85, width: 0, height: fs * 1.85 };
    },
    update(opts = {}) {
      const page = machinePage, rail = railEl;
      if (!page || !rail || !this.capsule) return;
      const rect = this.caretRect();
      const pageRect = page.getBoundingClientRect();
      const railRect = rail.getBoundingClientRect();
      if (!pageRect.width || !railRect.width) return;
      const caretXPage = rect.left - pageRect.left;
      const minX = 56, maxX = Math.max(56, railRect.width - 56);
      const capX = Math.min(maxX, Math.max(minX, rect.left - railRect.left));
      const railY = Math.max(66, rect.bottom - pageRect.top + 12);
      page.style.setProperty("--beam-x", `${Math.round(caretXPage)}px`);
      page.style.setProperty("--cap-x", `${Math.round(capX)}px`);
      page.style.setProperty("--rail-y", `${Math.round(railY)}px`);
      const prevX = this.x;
      this.x = capX;
      if (opts.returnFrom != null && !prefersReducedMotion() && this.inner && this.inner.animate) {
        const dx = opts.returnFrom - capX;
        if (Math.abs(dx) > 8) {
          this.inner.animate(
            [{ transform: `translateX(${dx}px)` }, { transform: "translateX(0px)" }],
            { duration: 300, easing: "cubic-bezier(.22,1,.36,1)" }
          );
        }
      } else if (prevX !== capX) { /* plain move: capsule left is set instantly, hammer keeps up */ }
    },
    strike(back = false) {
      if (!this.capsule) return;
      this.capsule.classList.remove("striking", "backing");
      void this.capsule.offsetWidth;
      this.capsule.classList.add(back ? "backing" : "striking");
      clearTimeout(this.strikeTimer);
      this.strikeTimer = setTimeout(() => this.capsule.classList.remove("striking", "backing"), 170);
    },
  };

  let pendingReturnX = null;
  let limitToastAt = 0;
  function limitToast() {
    const now = Date.now();
    if (now - limitToastAt < 2200) return;
    limitToastAt = now;
    toast.show("3 000 characters — the sheet is full");
  }

  /* ───────────────────────────────────────────────────────────────
     9. Editor
     ─────────────────────────────────────────────────────────────── */

  const editor = {
    el: $("editor"), page: $("page"), saveTimer: null, currentKey: null, dividerId: null,
    load(key, { readonly = false } = {}) {
      this.currentKey = key;
      const entry = storage.read(KEY_PREFIX + key);
      this.el.innerHTML = entry.html;
      this.el.contentEditable = readonly ? "false" : "true";
      this.page.classList.toggle("reading", readonly);
      this.dividerId = entry.dividerId || null;
      /* past pages keep the setup they were written with; today uses the live setup */
      if (readonly && entry.settings) applySettings({ ...DEFAULT_SETTINGS, ...entry.settings });
      else applySettings(settings.current);
      this.refreshEmptyState();
      this.refreshChrome();
      updateCount();
      requestAnimationFrame(() => machine.update());
      setTimeout(() => machine.update(), 60);
    },
    isEmpty() { return this.el.textContent.trim().length === 0; },
    charCount() {
      const t = this.el.innerText !== undefined ? this.el.innerText : this.el.textContent;
      return (t || "").replace(/\n+$/, "").length;
    },
    refreshEmptyState() { this.page.classList.toggle("has-content", !this.isEmpty()); },
    refreshChrome() {
      const empty = this.isEmpty();
      const discard = $("discard-day"), wrap = $("today-divider-wrap");
      if (discard) discard.hidden = empty || this.el.contentEditable === "false";
      if (wrap) wrap.classList.toggle("visible", !empty && this.el.contentEditable !== "false");
    },
    scheduleSave() {
      this.refreshEmptyState();
      this.refreshChrome();
      saveStatus.hide();
      closeDay.hide();
      clearTimeout(this.saveTimer);
      this.saveTimer = setTimeout(() => this.saveNow(), 400);
    },
    saveNow() {
      if (this.currentKey !== dates.todayKey()) return;
      if (this.el.contentEditable === "false") return;
      const key = KEY_PREFIX + this.currentKey;
      if (this.isEmpty()) {
        const ok = storage.remove(key);
        if (ok) saveStatus.show(); else saveStatus.showError();
        return;
      }
      const existing = storage.read(key), now = new Date().toISOString();
      const entry = {
        html: this.el.innerHTML.trim(),
        createdAt: existing.createdAt || now,
        updatedAt: now,
        settings: settings.snapshot(),
        dividerId: this.dividerId || null,
      };
      const ok = storage.write(key, entry);
      if (ok) { saveStatus.show(); closeDay.schedule(); }
      else saveStatus.showError();
    },
    discardToday() {
      if (this.currentKey !== dates.todayKey() || this.isEmpty()) return;
      const entry = storage.read(KEY_PREFIX + this.currentKey);
      const trashKey = `${Date.now()}_${this.currentKey}`;
      storage.write(TRASH_PREFIX + trashKey, { ...entry, deletedAt: new Date().toISOString(), originalKey: this.currentKey });
      storage.remove(KEY_PREFIX + this.currentKey);
      this.el.innerHTML = "";
      this.dividerId = null;
      this.refreshEmptyState();
      this.refreshChrome();
      updateCount();
      saveStatus.hide(); closeDay.hide();
      machine.schedule();
      toast.show("page discarded — find it in recently deleted");
      if (views.current === "history") views.prepareHistory();
    },
    focusAtEnd() {
      this.el.focus();
      const range = document.createRange();
      range.selectNodeContents(this.el);
      range.collapse(false);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      machine.schedule();
    },
    hasSelection() { const sel = window.getSelection(); return sel && sel.toString().length > 0; }
  };

  function updateCount() {
    const el = $("sheet-count");
    if (el) el.textContent = `${formatCount(editor.charCount())} / 3 000`;
  }

  /* Crossed-out corrections: backspace strikes the letter through
     instead of deleting it, exactly like overtyping on the machine. */
  function crossOutPreviousChar() {
    const sel = window.getSelection();
    if (!sel || !sel.isCollapsed || !sel.rangeCount) return false;
    const range = sel.getRangeAt(0);
    if (!editor.el.contains(range.startContainer)) return false;

    /* Work in absolute character positions, skipping letters already
       struck. This survives the caret landing on an element boundary
       after the previous cross-out (setStartAfter puts it there). */
    const walker = document.createTreeWalker(editor.el, NodeFilter.SHOW_TEXT);
    const nodes = []; let n;
    while ((n = walker.nextNode())) nodes.push(n);
    if (!nodes.length) return false;

    let caretAbs = 0;
    if (range.startContainer.nodeType === Node.TEXT_NODE) {
      const idx = nodes.indexOf(range.startContainer);
      if (idx < 0) return false;
      for (let i = 0; i < idx; i++) caretAbs += nodes[i].nodeValue.length;
      caretAbs += range.startOffset;
    } else {
      const probe = document.createRange();
      probe.setStart(editor.el, 0);
      probe.setEnd(range.startContainer, range.startOffset);
      caretAbs = probe.toString().length;
    }

    const chars = [];
    for (const node of nodes) {
      const corrected = !!(node.parentElement && node.parentElement.closest && node.parentElement.closest("s.correction"));
      for (let i = 0; i < node.nodeValue.length; i++) chars.push({ node, offset: i, corrected });
    }
    let target = caretAbs - 1;
    while (target >= 0 && chars[target] && chars[target].corrected) target--;
    if (target < 0 || !chars[target]) return false;

    const { node, offset } = chars[target];
    const r = document.createRange();
    r.setStart(node, offset); r.setEnd(node, offset + 1);
    const s = document.createElement("s");
    s.className = "correction";
    try { r.surroundContents(s); } catch { return false; }
    const after = document.createRange();
    after.setStartAfter(s); after.collapse(true);
    sel.removeAllRanges(); sel.addRange(after);
    return true;
  }

  /* ───────────────────────────────────────────────────────────────
     10. Save status
     ─────────────────────────────────────────────────────────────── */

  const saveStatus = {
    el: $("save-status"),
    text: $("save-text"),
    dot: null,
    show() {
      this.el.classList.remove("error");
      this.text.textContent = "saved";
      this.el.classList.add("visible");
      this.pulseDot();
    },
    showError() {
      this.el.classList.add("error");
      this.text.textContent = "not saved";
      this.el.classList.add("visible");
    },
    hide() { this.el.classList.remove("visible"); },
    pulseDot() {
      if (prefersReducedMotion()) return;
      if (!this.dot) this.dot = this.el.querySelector(".save-status-dot");
      if (!this.dot) return;
      this.dot.classList.remove("pulse");
      void this.dot.offsetWidth;
      this.dot.classList.add("pulse");
      this.dot.addEventListener(
        "animationend",
        () => this.dot.classList.remove("pulse"),
        { once: true }
      );
    },
  };

  const closeDay = {
    el: $("close-day"), timer: null,
    schedule() { this.hide(); clearTimeout(this.timer); this.timer = setTimeout(() => { if (views.current !== "today") return; if (editor.isEmpty()) return; this.show(); }, 5000); },
    show() { this.el.hidden = false; requestAnimationFrame(() => this.el.classList.add("visible")); },
    hide() { this.el.classList.remove("visible"); clearTimeout(this.timer); setTimeout(() => { if (this.el) this.el.hidden = true; }, 500); },
    trigger() { editor.saveNow(); if (window.Sound) Sound.play("close"); toast.show("page closed"); views.go("history"); }
  };

  /* ───────────────────────────────────────────────────────────────
     11. Views — today · reading · history (Box, months, trash)
     ─────────────────────────────────────────────────────────────── */

  let historyQuery = "";
  let dividerFilter = null;

  function populateTodayDivider() {
    const sel = $("today-divider");
    if (!sel) return;
    const list = loadDividers();
    sel.innerHTML = `<option value="">no divider</option>` + list.map((d) =>
      `<option value="${escapeHTML(d.id)}">${escapeHTML(d.name)}</option>`).join("");
    sel.value = editor.dividerId || "";
  }

  const views = {
    today: $("view-today"),
    history: $("view-history"),
    historyList: $("history-list"),
    historyCount: $("history-count"),
    navToggle: $("nav-toggle"),
    exportBtn: $("export-btn"),
    pdfBtn: $("pdf-btn"),

    current: "today",
    readingKey: null,
    transitioning: false,

    prepareToday() {
      this.removeReadingBanner();
      greeting.refresh();
      editor.load(dates.todayKey());
      populateTodayDivider();
      closeDay.hide();
      if (editor.isEmpty()) saveStatus.hide();
      else { saveStatus.show(); closeDay.schedule(); }
    },

    prepareReading(key) {
      greeting.word.textContent = dates.shortLabel(key);
      greeting.date.textContent = dates.relative(key) || "kept page";
      editor.load(key, { readonly: true });
      saveStatus.hide();

      this.removeReadingBanner();
      const banner = document.createElement("div");
      banner.className = "reading-banner";
      banner.id = "reading-banner";
      banner.innerHTML = `
        <span class="reading-banner-label">
          reading <strong>${escapeHTML(dates.shortLabel(key))}</strong>
        </span>
        <button type="button" class="link-btn" id="reading-back">← back</button>
      `;
      editor.page.parentNode.insertBefore(banner, editor.page);
      banner
        .querySelector("#reading-back")
        .addEventListener("click", () => {
          this.removeReadingBanner();
          this.go("history");
        });
    },

    prepareHistory() {
      this.renderDividerBar();
      this.renderHistoryList();
      this.renderTrash();
    },

    renderDividerBar() {
      const bar = $("divider-bar");
      if (!bar) return;
      bar.innerHTML = "";
      const list = loadDividers();

      const all = document.createElement("button");
      all.type = "button";
      all.className = "divider-chip";
      all.textContent = "the box";
      all.setAttribute("aria-pressed", String(dividerFilter === null));
      all.addEventListener("click", () => { dividerFilter = null; this.renderDividerBar(); this.renderHistoryList(); });
      bar.appendChild(all);

      for (const d of list) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "divider-chip";
        chip.style.setProperty("--chip", d.color || DIVIDER_COLOURS[0]);
        chip.setAttribute("aria-pressed", String(dividerFilter === d.id));
        chip.innerHTML = `<span class="flower-dot"></span>${escapeHTML(d.name)}`;
        chip.addEventListener("click", () => {
          dividerFilter = dividerFilter === d.id ? null : d.id;
          this.renderDividerBar(); this.renderHistoryList();
        });
        bar.appendChild(chip);
      }

      const form = document.createElement("form");
      form.className = "divider-add-form";
      form.innerHTML = `<input type="text" maxlength="24" placeholder="new divider" aria-label="New divider name" /><button type="submit" class="link-btn">add</button>`;
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = form.querySelector("input");
        const name = input.value.trim();
        if (!name) return;
        const dividers = loadDividers();
        dividers.push({
          id: Date.now().toString(36),
          name,
          color: DIVIDER_COLOURS[dividers.length % DIVIDER_COLOURS.length],
        });
        saveDividers(dividers);
        populateTodayDividerSoon();
        this.renderDividerBar();
        toast.show(`divider “${name}” added to the box`);
      });
      bar.appendChild(form);
    },

    renderHistoryList() {
      const keys = storage
        .keysWithPrefix(KEY_PREFIX)
        .sort((a, b) => b.localeCompare(a));

      this.historyList.innerHTML = "";
      this.exportBtn.disabled = keys.length === 0;
      this.pdfBtn.disabled = keys.length === 0;

      const entries = new Map();
      for (const key of keys) entries.set(key, storage.read(KEY_PREFIX + key));

      const filtered = keys.filter((key) => {
        const entry = entries.get(key);
        if (dividerFilter && entry.dividerId !== dividerFilter) return false;
        if (historyQuery) {
          const hay = `${plainText(entry.html)} ${dates.shortLabel(key)} ${dates.longLabel(key)}`.toLowerCase();
          if (!hay.includes(historyQuery)) return false;
        }
        return true;
      });

      this.historyCount.textContent =
        filtered.length === keys.length
          ? (keys.length === 1 ? "1 page" : `${keys.length} pages`)
          : `${filtered.length} of ${keys.length} pages`;

      if (keys.length === 0) {
        const empty = document.createElement("div");
        empty.className = "history-empty";
        empty.textContent = "Nothing written yet. Everything you write here stays.";
        this.historyList.appendChild(empty);
        return;
      }
      if (filtered.length === 0) {
        const empty = document.createElement("div");
        empty.className = "history-empty";
        empty.textContent = "No page matches. The box is quiet.";
        this.historyList.appendChild(empty);
        return;
      }

      const MAX_STAGGER = 8;
      const STAGGER_MS = 50;
      const fragment = document.createDocumentFragment();
      let index = 0;
      let lastMonth = "";

      for (const key of filtered) {
        const entry = entries.get(key);
        const text = plainText(entry.html);
        if (!text) continue;

        const month = dates.monthLabel(key);
        if (month !== lastMonth) {
          lastMonth = month;
          const head = document.createElement("div");
          head.className = "month-head";
          head.textContent = month;
          fragment.appendChild(head);
        }

        const preview = text.length > 180 ? text.slice(0, 180) + "…" : text;
        const relative = dates.relative(key);
        const div = entry.dividerId ? dividerById(entry.dividerId) : null;

        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "entry";
        btn.style.setProperty(
          "--stagger-delay",
          `${Math.min(index, MAX_STAGGER - 1) * STAGGER_MS}ms`
        );
        btn.innerHTML = `
          <div class="entry-date">
            ${escapeHTML(dates.shortLabel(key))}
            ${relative ? `<span class="entry-when">${escapeHTML(relative)}</span>` : ""}
            ${div ? `<span class="entry-divider"><span class="flower-dot" style="--chip:${escapeHTML(div.color || DIVIDER_COLOURS[0])}"></span>${escapeHTML(div.name)}</span>` : ""}
          </div>
          <div class="entry-preview">${escapeHTML(preview)}</div>
        `;
        btn.addEventListener("click", () => this.go("reading", key));
        fragment.appendChild(btn);
        index++;
      }

      this.historyList.appendChild(fragment);
    },

    renderTrash() {
      const wrap = $("trash-wrap"), list = $("trash-list");
      if (!wrap || !list) return;
      const keys = storage.keysWithPrefix(TRASH_PREFIX).sort((a, b) => b.localeCompare(a));
      wrap.hidden = keys.length === 0;
      list.innerHTML = "";
      for (const suffix of keys) {
        const fullKey = TRASH_PREFIX + suffix;
        let parsed = null;
        try { parsed = JSON.parse(storage.readRaw(fullKey)); } catch {}
        const item = document.createElement("div");
        item.className = "entry";
        const when = parsed && parsed.originalKey ? dates.shortLabel(parsed.originalKey) : "a discarded page";
        const preview = parsed ? plainText(parsed.html || "") : "";
        item.innerHTML = `
          <div class="entry-date">${escapeHTML(when)}<span class="entry-when">discarded</span></div>
          <div class="entry-preview">${escapeHTML(preview.slice(0, 180))}</div>
          <button type="button" class="link-btn restore-trash-btn">restore page</button>
        `;
        item.querySelector(".restore-trash-btn").addEventListener("click", () => restoreTrash(fullKey, parsed));
        list.appendChild(item);
      }
    },

    go(view, key = null) {
      if (this.transitioning) return;

      if (this.current === "today" && view !== "today") {
        editor.saveNow();
      }

      const fromEl = this.current === "history" ? this.history : this.today;
      const toEl = view === "history" ? this.history : this.today;

      this.current = view === "reading" ? "reading" : view;
      this.readingKey = view === "reading" ? key : null;
      document.body.dataset.view = view === "history" ? "history" : "today";

      if (view === "today") this.prepareToday();
      else if (view === "reading") this.prepareReading(key);
      else if (view === "history") this.prepareHistory();

      this.navToggle.textContent =
        view === "today" ? "earlier pages"
        : view === "history" ? "← today"
        : "← earlier pages";

      if (window.Sound) Sound.play(view === "today" ? "open" : "page");

      if (fromEl === toEl || fromEl.hidden) {
        toEl.hidden = false;
        window.scrollTo({ top: 0, behavior: "instant" });
        machine.schedule();
        return;
      }

      if (prefersReducedMotion()) {
        fromEl.hidden = true;
        toEl.hidden = false;
        window.scrollTo({ top: 0, behavior: "instant" });
        machine.schedule();
        return;
      }

      this.transitioning = true;
      const FADE_OUT = 160;
      const FADE_IN = 200;
      fromEl.classList.add("view-fade-out");
      setTimeout(() => {
        fromEl.classList.remove("view-fade-out");
        fromEl.hidden = true;
        toEl.hidden = false;
        window.scrollTo({ top: 0, behavior: "instant" });
        toEl.classList.add("view-fade-in");
        this.transitioning = false;
        setTimeout(() => {
          toEl.classList.remove("view-fade-in");
          machine.schedule();
        }, FADE_IN);
      }, FADE_OUT);
    },

    removeReadingBanner() {
      const b = document.getElementById("reading-banner");
      if (b) b.remove();
    },
  };

  function populateTodayDividerSoon() {
    if (views.current === "today") populateTodayDivider();
  }

  function restoreTrash(fullKey, parsed) {
    if (!parsed || !parsed.originalKey) return;
    const dest = KEY_PREFIX + parsed.originalKey;
    const existing = storage.read(dest);
    if (existing.html && existing.html.trim()) {
      toast.show("that day already has a page");
      return;
    }
    const ok = storage.write(dest, {
      html: parsed.html || "",
      createdAt: parsed.createdAt || null,
      updatedAt: new Date().toISOString(),
      settings: parsed.settings || null,
      dividerId: parsed.dividerId || null,
    });
    if (!ok) { toast.show("could not restore — storage is full"); return; }
    storage.remove(fullKey);
    toast.show("page restored");
    if (views.current === "today" && editor.currentKey === parsed.originalKey) {
      editor.load(parsed.originalKey);
      populateTodayDivider();
    }
    if (views.current === "history") views.prepareHistory();
  }

  /* ───────────────────────────────────────────────────────────────
     12. Export, backup & print
     ─────────────────────────────────────────────────────────────── */

  function sortedEntryKeys() {
    return storage.keysWithPrefix(KEY_PREFIX).sort((a, b) => b.localeCompare(a));
  }

  function exportMarkdown() {
    const keys = sortedEntryKeys();
    if (keys.length === 0) {
      toast.show("nothing to export yet");
      return;
    }
    const lines = [
      "# Blank archive",
      "",
      `Exported ${dates.longLabel(dates.todayKey())}.`,
      "",
    ];
    let included = 0;
    for (const key of keys) {
      const entry = storage.read(KEY_PREFIX + key);
      const body = markdown.fromHTML(entry.html);
      if (!body) continue;
      included++;
      lines.push("---", "");
      lines.push(`## ${dates.longLabel(key)}`, "");
      lines.push(body, "");
    }
    if (included === 0) {
      toast.show("nothing to export yet");
      return;
    }
    const blob = new Blob([lines.join("\n")], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `blank-archive-${dates.todayKey()}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast.show(`exported ${included} ${included === 1 ? "page" : "pages"}`);
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /* A full backup: every page, the trash, dividers and machine setup.
     This is Blank's answer to sync — a file you keep yourself. */
  function exportBackup() {
    const entries = {};
    for (const key of storage.keysWithPrefix(KEY_PREFIX)) {
      try { entries[key] = JSON.parse(storage.readRaw(KEY_PREFIX + key)); } catch {}
    }
    const trash = {};
    for (const key of storage.keysWithPrefix(TRASH_PREFIX)) {
      try { trash[key] = JSON.parse(storage.readRaw(TRASH_PREFIX + key)); } catch {}
    }
    const data = {
      app: "blank",
      version: 1,
      exportedAt: new Date().toISOString(),
      entries,
      trash,
      settings: settings.snapshot(),
      dividers: loadDividers(),
      prefs: {
        theme: storage.readRaw(THEME_KEY),
        sound: storage.readRaw("blank_sound"),
        soundVoice: storage.readRaw("blank_sound_voice"),
      },
    };
    downloadBlob(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }),
      `blank-backup-${dates.todayKey()}.json`
    );
    toast.show(`backup saved — ${Object.keys(entries).length} ${Object.keys(entries).length === 1 ? "page" : "pages"}`);
  }

  function restoreBackup(file) {
    if (!file) return;
    file.text().then((text) => {
      let data;
      try { data = JSON.parse(text); } catch { toast.show("that file is not a Blank backup"); return; }
      if (!data || typeof data !== "object" || !data.entries || typeof data.entries !== "object") {
        toast.show("that file is not a Blank backup");
        return;
      }
      if (!window.confirm("Restore this backup? Pages currently on this device will be replaced.")) return;
      let count = 0;
      for (const [suffix, entry] of Object.entries(data.entries)) {
        if (entry && typeof entry.html === "string") {
          storage.write(KEY_PREFIX + suffix, entry);
          count++;
        }
      }
      if (data.trash && typeof data.trash === "object") {
        for (const [suffix, entry] of Object.entries(data.trash)) {
          storage.write(TRASH_PREFIX + suffix, entry);
        }
      }
      if (Array.isArray(data.dividers)) saveDividers(data.dividers);
      if (data.settings && typeof data.settings === "object") {
        settings.current = { ...DEFAULT_SETTINGS, ...data.settings };
        saveSettings();
        applySettings(settings.current);
        refreshStudio();
        if (window.Sound && settings.current.soundVoice) Sound.setVoice(settings.current.soundVoice);
      }
      if (data.prefs && data.prefs.theme) theme.apply(data.prefs.theme === "dark" ? "dark" : "light");
      views.prepareToday();
      if (views.current === "history") views.prepareHistory();
      toast.show(`restored ${count} ${count === 1 ? "page" : "pages"}`);
    }).catch(() => toast.show("could not read that file"));
  }

  function exportPDF() {
    const keys = storage.keysWithPrefix(KEY_PREFIX).sort((a, b) => a.localeCompare(b));
    if (!keys.length) { toast.show("nothing to export yet"); return; }
    const entries = [];
    for (const key of keys) {
      const entry = storage.read(KEY_PREFIX + key), body = markdown.fromHTML(entry.html);
      if (body) entries.push({ key, body, date: dates.longLabel(key), time: dates.timeLabel(entry.updatedAt) });
    }
    if (!entries.length) { toast.show("nothing to export yet"); return; }
    const sizeSel = $("print-size");
    const size = sizeSel ? sizeSel.value : "A4";
    const html = buildPrintDocument(entries, theme.current(), size);
    const win = window.open("", "_blank");
    if (!win) { toast.show("allow pop-ups to save as PDF"); return; }
    win.document.open(); win.document.write(html); win.document.close();
    const trigger = () => { try { win.focus(); win.print(); } catch {} };
    if (win.document.readyState === "complete") setTimeout(trigger, 400);
    else win.addEventListener("load", () => setTimeout(trigger, 400), { once: true });
  }
  function buildPrintDocument(entries, currentTheme, size) {
    const total = entries.length, pages = entries.map((entry, i) => { const n = String(i + 1).padStart(2, "0"), time = entry.time ? `<p class="pdf-time">written at ${escapeHTML(entry.time)}</p>` : "", body = entry.body.split("\n\n").map(p => `<p>${escapeHTML(p).replace(/\n/g, "<br>")}</p>`).join(""); return `<article class="pdf-page"><header class="pdf-head"><p class="pdf-date">${escapeHTML(entry.date)}</p>${time}</header><div class="pdf-body">${body}</div><footer class="pdf-foot"><span class="pdf-mark">blank<span class="pdf-dot">.</span></span><span class="pdf-num">${n} / ${String(total).padStart(2, "0")}</span></footer></article>`; }).join("");
    return `<!doctype html><html lang="en" data-theme="${currentTheme === "dark" ? "dark" : "light"}"><head><meta charset="utf-8"/><title>Blank — ${escapeHTML(dates.longLabel(dates.todayKey()))}</title><link rel="preconnect" href="https://fonts.googleapis.com"/><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/><link href="https://fonts.googleapis.com/css2?family=Fraunces:ital,opsz,wght@0,9..144,300;0,9..144,400;1,9..144,300;1,9..144,400&family=Newsreader:ital,opsz,wght@0,6..72,300;0,6..72,400;1,6..72,300;1,6..72,400&family=JetBrains+Mono:wght@300;400&family=Special+Elite&display=swap" rel="stylesheet"/><style>${printStyles(size)}</style></head><body><div class="print-bar"><span>use your browser's <strong>Save as PDF</strong> in the print dialog</span><button type="button" onclick="window.print()">print again</button></div>${pages}</body></html>`;
  }
  function printStyles(size) {
    const sz = size === "Letter" ? "letter" : (size === "A5" ? "A5" : "A4");
    return `:root,[data-theme="light"]{--paper:#faf5ec;--card:#fffdf8;--ink:#2a2520;--ink-2:#544d42;--muted:#968a76;--line:#ebe3d1;--warm:#c47a3f;--warm-soft:rgba(196,122,63,.07)}[data-theme="dark"]{--paper:#111318;--card:#1a1e24;--ink:#e8e6e1;--ink-2:#a9a9ab;--muted:#6b7076;--line:#22262d;--warm:#d9a679;--warm-soft:rgba(217,166,121,.08)}:root{--display:"Fraunces",ui-serif,Georgia,serif;--serif:"Newsreader",ui-serif,Georgia,serif;--mono:"JetBrains Mono",ui-monospace,Menlo,monospace}*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}html,body{background:var(--paper);color:var(--ink);font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}.print-bar{position:sticky;top:0;z-index:10;display:flex;align-items:center;justify-content:space-between;gap:1rem;padding:.75rem 1.5rem;background:var(--card);border-bottom:1px solid var(--line);font-family:var(--mono);font-size:.72rem;letter-spacing:.06em;color:var(--muted)}.print-bar strong{color:var(--warm);font-weight:400}.print-bar button{font:inherit;padding:.4rem .85rem;border:1px solid var(--line);border-radius:999px;color:var(--muted);background:transparent;cursor:pointer}.pdf-page{max-width:720px;margin:2.5rem auto;padding:3rem 3.25rem 2.5rem;background:var(--card);border:1px solid var(--line);border-radius:18px;box-shadow:0 1px 2px rgba(0,0,0,.03),0 12px 40px rgba(0,0,0,.05);display:flex;flex-direction:column;min-height:26rem}.pdf-head{padding-bottom:1.25rem;margin-bottom:1.75rem;border-bottom:1px solid var(--line)}.pdf-date{font-family:var(--display);font-size:1.5rem;line-height:1.15;color:var(--ink);margin-bottom:.35rem}.pdf-time{font-family:var(--mono);font-size:.68rem;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}.pdf-body{font-family:"Special Elite","Courier Prime","Courier New",monospace;font-size:1.05rem;line-height:1.85;color:var(--ink);flex:1}.pdf-body p{margin:0 0 1.15em}.pdf-foot{display:flex;align-items:baseline;justify-content:space-between;margin-top:2rem;padding-top:1rem;border-top:1px solid var(--line);font-family:var(--mono);font-size:.65rem;letter-spacing:.14em;text-transform:uppercase;color:var(--muted)}.pdf-mark{font-family:var(--display);font-size:.85rem;color:var(--ink)}.pdf-dot{color:var(--warm)}@page{size:${sz};margin:18mm 16mm}@media print{.print-bar{display:none!important}html,body{background:var(--paper)!important;-webkit-print-color-adjust:exact;print-color-adjust:exact}.pdf-page{max-width:none;margin:0;padding:0;background:transparent;border:0;border-radius:0;box-shadow:none;min-height:0;page-break-after:always;break-after:page}.pdf-page:last-child{page-break-after:auto;break-after:auto}.pdf-body{font-family:"Special Elite","Courier Prime",monospace;font-size:11pt;line-height:1.85}.pdf-foot{position:fixed;bottom:0;left:0;right:0;padding:0;margin:0;border-top:0}}`.trim();
  }

  /* ───────────────────────────────────────────────────────────────
     13. Studio & quick bar
     ─────────────────────────────────────────────────────────────── */

  const studio = {
    panel: $("studio"),
    backdrop: $("studio-backdrop"),
    toggleBtn: $("studio-toggle"),
    closeBtn: $("studio-close"),
    open() {
      if (!this.panel) return;
      this.panel.hidden = false;
      this.backdrop.hidden = false;
      document.body.classList.add("studio-open");
      this.toggleBtn.setAttribute("aria-expanded", "true");
      refreshStudio();
      this.closeBtn.focus();
    },
    close() {
      if (!this.panel) return;
      this.panel.hidden = true;
      this.backdrop.hidden = true;
      document.body.classList.remove("studio-open");
      this.toggleBtn.setAttribute("aria-expanded", "false");
      this.toggleBtn.focus();
      machine.schedule();
    },
    isOpen() { return this.panel && !this.panel.hidden; },
    scrollToId(id) {
      this.open();
      setTimeout(() => {
        const el = $(id);
        if (el && el.scrollIntoView) el.scrollIntoView({ behavior: prefersReducedMotion() ? "auto" : "smooth", block: "start" });
      }, 60);
    }
  };

  function segButtons(containerId, options, key) {
    const box = $(containerId);
    if (!box) return;
    box.innerHTML = "";
    for (const o of options) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = o.label;
      b.dataset.value = o.id;
      b.setAttribute("role", "radio");
      b.addEventListener("click", () => updateSetting(key, o.id));
      box.appendChild(b);
    }
  }
  function refreshSeg(containerId, value) {
    const box = $(containerId);
    if (!box) return;
    box.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === String(value))));
  }

  const SLIDERS = [
    { id: "set-typesize", key: "typeSize", out: "out-typesize", fmt: (v) => `${Math.round(v)}px` },
    { id: "set-darkness", key: "darkness", out: "out-darkness", fmt: (v) => `${Math.round(v)}%` },
    { id: "set-warmth", key: "lampWarmth", out: "out-warmth", fmt: (v) => `${Math.round(v)}%` },
    { id: "set-intensity", key: "lampIntensity", out: "out-intensity", fmt: (v) => `${Math.round(v)}%` },
    { id: "set-spread", key: "lampSpread", out: "out-spread", fmt: (v) => `${Math.round(v)}°` },
    { id: "set-reach", key: "lampReach", out: "out-reach", fmt: (v) => `${Math.round(v)}%` },
  ];

  function buildStudio() {
    /* shape grid with live mini capsules */
    const grid = $("set-shape");
    if (grid) {
      grid.innerHTML = "";
      for (const sh of CAPSULE_SHAPES) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "shape-option";
        b.dataset.value = sh.id;
        b.setAttribute("role", "radio");
        b.innerHTML = `<span class="capsule shape-${sh.id}" style="display:block"><span class="capsule-inner"><span class="hammer"><span class="hammer-head"></span></span><span class="capsule-body"><span class="ribbon-window"></span><span class="capsule-dots"><i></i><i></i><i></i></span></span></span></span><span>${escapeHTML(sh.name)}</span>`;
        b.addEventListener("click", () => updateSetting("capsuleShape", sh.id));
        grid.appendChild(b);
      }
    }
    /* capsule colours */
    const colours = $("set-colour");
    if (colours) {
      colours.innerHTML = "";
      for (const c of CAPSULE_COLOURS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch";
        b.dataset.value = c.id;
        b.title = c.name;
        b.setAttribute("aria-label", c.name);
        b.setAttribute("role", "radio");
        b.style.background = `linear-gradient(180deg, ${c.c1}, ${c.c2})`;
        b.addEventListener("click", () => updateSetting("capsuleColor", c.id));
        colours.appendChild(b);
      }
    }
    /* paper tints */
    const papers = $("set-paper");
    if (papers) {
      papers.innerHTML = "";
      for (const p of PAPER_TINTS) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "swatch";
        b.dataset.value = p.id;
        b.title = p.name;
        b.setAttribute("aria-label", p.name);
        b.setAttribute("role", "radio");
        b.style.background = p.hex;
        b.addEventListener("click", () => updateSetting("paper", p.id));
        papers.appendChild(b);
      }
    }
    /* pegboard charms */
    const peg = $("set-charms");
    if (peg) {
      peg.innerHTML = "";
      for (const ch of CHARMS) {
        const b = document.createElement("button");
        b.type = "button";
        b.dataset.value = ch.id;
        b.setAttribute("aria-pressed", "false");
        b.innerHTML = `${CHARM_SVGS[ch.id]}<span>${escapeHTML(ch.name)}</span>`;
        b.addEventListener("click", () => {
          const cur = [...settings.current.charms];
          const i = cur.indexOf(ch.id);
          if (i >= 0) cur.splice(i, 1);
          else {
            if (cur.length >= 3) { toast.show("three charms on the rail is plenty"); return; }
            cur.push(ch.id);
          }
          updateSetting("charms", cur);
        });
        peg.appendChild(b);
      }
    }

    segButtons("set-font", [{ id: "typewriter", label: "Typewriter" }, { id: "serif", label: "Serif" }], "font");
    segButtons("set-curve", [{ id: "flat", label: "Flat" }, { id: "curved", label: "Curved" }], "curve");
    segButtons("set-margin", [{ id: "narrow", label: "Narrow" }, { id: "normal", label: "Normal" }, { id: "wide", label: "Wide" }], "margin");
    segButtons("set-garden-style", [{ id: "meadow", label: "Meadow" }, { id: "autumn", label: "Autumn" }, { id: "night", label: "Night" }], "gardenStyle");
    segButtons("set-painted", [{ id: "none", label: "None" }, { id: "indigo", label: "Indigo" }, { id: "clay", label: "Clay" }, { id: "sage", label: "Sage" }, { id: "ochre", label: "Ochre" }], "painted");
    segButtons("set-mark", [{ id: "none", label: "None" }, { id: "emboss", label: "Embossed" }, { id: "stamp", label: "Postmark" }, { id: "flower", label: "Flower" }], "mark");
    segButtons("set-ink", [{ id: "fresh", label: "Fresh" }, { id: "seasoned", label: "Seasoned" }, { id: "worn", label: "Worn" }, { id: "clean", label: "Clean" }], "ink");
    segButtons("set-rail-finish", [{ id: "iron", label: "Iron" }, { id: "brass", label: "Brass" }, { id: "copper", label: "Copper" }], "railFinish");
    segButtons("set-rail-ends", [{ id: "ball", label: "Ball" }, { id: "acorn", label: "Acorn" }, { id: "flower", label: "Flower" }], "railEnds");
    segButtons("set-charm-link", [{ id: "chain", label: "Chain" }, { id: "cord", label: "Cord" }], "charmLink");
    segButtons("set-sound-style", [{ id: "classic", label: "Typebar" }, { id: "soft", label: "Soft" }, { id: "wooden", label: "Wooden" }], "soundVoice");
    segButtons("set-corrections", [{ id: "clean", label: "Clean erase" }, { id: "crossed", label: "Crossed out" }], "corrections");

    /* sound style has a second home in the Sound engine */
    const soundBox = $("set-sound-style");
    if (soundBox) {
      soundBox.addEventListener("click", () => {
        if (window.Sound) Sound.setVoice(settings.current.soundVoice);
      });
    }

    for (const s of SLIDERS) {
      const input = $(s.id);
      if (!input) continue;
      input.addEventListener("input", () => updateSetting(s.key, parseFloat(input.value)));
    }

    const gardenSwitch = $("set-garden");
    if (gardenSwitch) gardenSwitch.addEventListener("click", () => updateSetting("garden", !settings.current.garden));

    const search = $("studio-search");
    if (search) {
      search.addEventListener("input", () => {
        const q = search.value.trim().toLowerCase();
        document.querySelectorAll(".studio .studio-section").forEach((sec) => {
          sec.classList.toggle("settings-hidden", !!q && !sec.textContent.toLowerCase().includes(q));
        });
      });
    }

    const dayBtn = $("preview-day"), nightBtn = $("preview-night"), preview = $("studio-preview");
    if (dayBtn && nightBtn && preview) {
      const setPreview = (mode) => {
        preview.dataset.preview = mode;
        dayBtn.setAttribute("aria-pressed", String(mode === "day"));
        nightBtn.setAttribute("aria-pressed", String(mode === "night"));
      };
      dayBtn.addEventListener("click", () => setPreview("day"));
      nightBtn.addEventListener("click", () => setPreview("night"));
    }

    /* give the preview rail a charms container to mirror */
    const previewRail = document.querySelector(".studio-preview .rail");
    if (previewRail && !previewRail.querySelector(".rail-charms")) {
      const d = document.createElement("div");
      d.className = "rail-charms";
      previewRail.appendChild(d);
    }
  }

  function refreshStudio() {
    const s = settings.current;
    if (!s) return;
    refreshSeg("set-font", s.font);
    refreshSeg("set-curve", s.curve);
    refreshSeg("set-margin", s.margin);
    refreshSeg("set-garden-style", s.gardenStyle);
    refreshSeg("set-painted", s.painted);
    refreshSeg("set-mark", s.mark);
    refreshSeg("set-ink", s.ink);
    refreshSeg("set-rail-finish", s.railFinish);
    refreshSeg("set-rail-ends", s.railEnds);
    refreshSeg("set-charm-link", s.charmLink);
    refreshSeg("set-sound-style", s.soundVoice);
    refreshSeg("set-corrections", s.corrections);

    const grid = $("set-shape");
    if (grid) grid.querySelectorAll(".shape-option").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === s.capsuleShape)));
    const colours = $("set-colour");
    if (colours) {
      colours.querySelectorAll(".swatch").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === s.capsuleColor)));
      const found = CAPSULE_COLOURS.find((c) => c.id === s.capsuleColor);
      const nameEl = $("set-colour-name");
      if (nameEl && found) nameEl.textContent = found.name;
    }
    const papers = $("set-paper");
    if (papers) papers.querySelectorAll(".swatch").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === s.paper)));

    const peg = $("set-charms");
    if (peg) peg.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String((s.charms || []).includes(b.dataset.value))));

    const gardenSwitch = $("set-garden");
    if (gardenSwitch) gardenSwitch.setAttribute("aria-checked", String(!!s.garden));

    for (const sl of SLIDERS) {
      const input = $(sl.id), out = $(sl.out);
      if (input) input.value = String(s[sl.key]);
      if (out) out.textContent = sl.fmt(s[sl.key]);
    }
    const lstate = $("set-lamp-state");
    if (lstate) lstate.textContent = s.lamp ? "on" : "off";
    const lm = $("lamp-controls");
    if (lm) lm.classList.toggle("lamp-controls-off", !s.lamp);
  }

  function toggleSound() {
    if (!window.Sound) return;
    const on = Sound.toggle();
    document.documentElement.classList.toggle("sound-on", on);
    document.querySelectorAll("#sound-toggle, #quick-sound").forEach((b) => b.setAttribute("aria-pressed", String(on)));
    if (on) Sound.play("page");
  }

  /* ───────────────────────────────────────────────────────────────
     14. Events
     ─────────────────────────────────────────────────────────────── */

  editor.el.addEventListener("input", () => {
    editor.scheduleSave();
    updateCount();
    const rf = pendingReturnX;
    pendingReturnX = null;
    machine.update(rf != null ? { returnFrom: rf } : {});
  });

  editor.el.addEventListener("keydown", (e) => {
    if (editor.el.contentEditable === "false") return;
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (editor.charCount() >= CHAR_LIMIT) { limitToast(); return; }
      if (window.Sound) Sound.play("return");
      pendingReturnX = machine.x;
      try {
        document.execCommand("defaultParagraphSeparator", false, "p");
        document.execCommand("insertParagraph", false);
      } catch {
        document.execCommand("insertLineBreak");
      }
      return;
    }
    if (e.key === "Backspace" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (window.Sound) Sound.play("back");
      machine.strike(true);
      if (settings.current.corrections === "crossed" && crossOutPreviousChar()) {
        e.preventDefault();
        editor.scheduleSave();
        updateCount();
        machine.schedule();
        return;
      }
      return;
    }
    if (e.key === " ") {
      if (editor.charCount() >= CHAR_LIMIT) { e.preventDefault(); limitToast(); return; }
      if (window.Sound) Sound.play("space");
      machine.strike(false);
      return;
    }
    if (e.key && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (editor.charCount() >= CHAR_LIMIT) { e.preventDefault(); limitToast(); return; }
      if (window.Sound) Sound.play("key");
      machine.strike(false);
    }
  });

  editor.el.addEventListener("beforeinput", (e) => {
    if (editor.el.contentEditable === "false") return;
    if (e.inputType && e.inputType.indexOf("insert") === 0 && editor.charCount() >= CHAR_LIMIT) {
      e.preventDefault();
      limitToast();
    }
  });

  editor.el.addEventListener("paste", (e) => {
    e.preventDefault();
    let raw = (e.clipboardData.getData("text/plain") || "").replace(/\r\n/g, "\n");
    if (!raw) return;
    const room = Math.max(0, CHAR_LIMIT - editor.charCount());
    if (room === 0) { limitToast(); return; }
    if (raw.length > room) {
      raw = raw.slice(0, room);
      limitToast();
    }
    if (!raw.includes("\n")) {
      document.execCommand("insertText", false, raw);
      return;
    }
    const paragraphs = raw
      .split(/\n{2,}/)
      .map((p) => p.trim())
      .filter(Boolean);
    const html = paragraphs
      .map((p) => `<p>${escapeHTML(p).replace(/\n/g, "<br>")}</p>`)
      .join("");
    document.execCommand("insertHTML", false, html);
  });

  document.addEventListener("selectionchange", () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount) {
      const a = sel.getRangeAt(0).startContainer;
      if (a === editor.el || editor.el.contains(a)) machine.schedule();
    }
  });
  editor.el.addEventListener("focus", () => machine.schedule());
  window.addEventListener("resize", () => machine.schedule());

  /* long-press the capsule: lamplight, the Platen way */
  let lpTimer = null, lpAt = 0;
  if (machine.capsule) {
    machine.capsule.addEventListener("pointerdown", () => {
      clearTimeout(lpTimer);
      lpTimer = setTimeout(() => { lpAt = Date.now(); setLamp(!settings.current.lamp); }, 480);
    });
    ["pointerup", "pointerleave", "pointercancel"].forEach((ev) =>
      machine.capsule.addEventListener(ev, () => { clearTimeout(lpTimer); lpTimer = null; })
    );
    machine.capsule.addEventListener("click", () => {
      if (Date.now() - lpAt < 600) return;
      if (views.current === "today") editor.focusAtEnd();
    });
  }

  closeDay.el.addEventListener("click", () => closeDay.trigger());

  const discardBtn = $("discard-day");
  if (discardBtn) discardBtn.addEventListener("click", () => editor.discardToday());

  const todayDividerSel = $("today-divider");
  if (todayDividerSel) {
    todayDividerSel.addEventListener("change", () => {
      editor.dividerId = todayDividerSel.value || null;
      editor.saveNow();
      const d = editor.dividerId ? dividerById(editor.dividerId) : null;
      toast.show(d ? `filed in ${d.name}` : "out of the box, for now");
    });
  }

  editor.page.addEventListener("click", (e) => {
    if (views.current !== "today") return;
    if (editor.el.contains(e.target)) return;
    if (e.target.closest && e.target.closest("#lamp-toggle")) return;
    if (editor.hasSelection()) return;
    editor.focusAtEnd();
  });

  views.navToggle.addEventListener("click", () => {
    if (views.current === "today") views.go("history");
    else if (views.current === "history") views.go("today");
    else views.go("history");
  });

  theme.btn.addEventListener("click", () => theme.toggle());

  const soundToggle = $("sound-toggle");
  if (soundToggle) soundToggle.addEventListener("click", toggleSound);

  views.exportBtn.addEventListener("click", exportMarkdown);
  views.pdfBtn.addEventListener("click", exportPDF);

  const backupBtn = $("backup-btn");
  if (backupBtn) backupBtn.addEventListener("click", exportBackup);
  const restoreBtn = $("restore-btn"), restoreFile = $("restore-file");
  if (restoreBtn && restoreFile) {
    restoreBtn.addEventListener("click", () => restoreFile.click());
    restoreFile.addEventListener("change", () => {
      const f = restoreFile.files && restoreFile.files[0];
      restoreBackup(f);
      restoreFile.value = "";
    });
  }

  const historySearch = $("history-search");
  if (historySearch) {
    historySearch.addEventListener("input", () => {
      historyQuery = historySearch.value.trim().toLowerCase();
      views.renderHistoryList();
    });
  }

  const lampBtn = $("lamp-toggle");
  if (lampBtn) lampBtn.addEventListener("click", () => setLamp(!settings.current.lamp));

  if (studio.toggleBtn) studio.toggleBtn.addEventListener("click", () => (studio.isOpen() ? studio.close() : studio.open()));
  if (studio.closeBtn) studio.closeBtn.addEventListener("click", () => studio.close());
  if (studio.backdrop) studio.backdrop.addEventListener("click", () => studio.close());
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && studio.isOpen()) studio.close();
  });

  const quickPaper = $("quick-paper"), quickRibbon = $("quick-ribbon"), quickLamp = $("quick-lamp"), quickSound = $("quick-sound");
  if (quickPaper) quickPaper.addEventListener("click", () => studio.scrollToId("studio-paper"));
  if (quickRibbon) quickRibbon.addEventListener("click", () => studio.scrollToId("studio-ink"));
  if (quickLamp) quickLamp.addEventListener("click", () => setLamp(!settings.current.lamp));
  if (quickSound) quickSound.addEventListener("click", toggleSound);

  if (window.visualViewport) {
    const vv = window.visualViewport;
    vv.addEventListener("resize", () => {
      document.body.classList.toggle("kb-open", window.innerHeight - vv.height > 160);
    });
  }

  window.addEventListener("beforeunload", () => {
    if (views.current === "today") editor.saveNow();
  });

  setInterval(() => {
    if (views.current === "today") greeting.refresh();
  }, 5 * 60 * 1000);

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("sw.js").catch(() => {});
    });
  }

  /* ───────────────────────────────────────────────────────────────
     15. Boot
     ─────────────────────────────────────────────────────────────── */

  buildStudio();

  if (window.Sound) {
    Sound.boot();
    if (Sound.getVoice) settings.current.soundVoice = Sound.getVoice();
    if (Sound.isEnabled()) {
      document.documentElement.classList.add("sound-on");
      document.querySelectorAll("#sound-toggle, #quick-sound").forEach((b) => b.setAttribute("aria-pressed", "true"));
    }
  }

  applySettings(settings.current);
  refreshStudio();

  views.go("today");

  if (!prefersReducedMotion()) {
    document.documentElement.classList.add("arriving");
    setTimeout(() => {
      document.documentElement.classList.remove("pre-arrival", "arriving");
      machine.update();
    }, 1000);
  } else {
    document.documentElement.classList.remove("pre-arrival");
  }
  setTimeout(() => machine.update(), 1400);
})();
