/* ═════════════════════════════════════════════════════════════════
   Blank — app logic
   ─────────────────────────────────────────────────────────────────
   A quiet diary that learned to write on a typewriter.
   The diary bones are unchanged: one page a day, read-only once
   the day turns, everything in localStorage on this device.
   The machine on top — fixed rail, scrolling paper, mirror-tracked
   capsule — follows Snailmate's engine anatomy; the identity and
   feature set are Blank's own. See DESIGN_NOTES.md.

   Contents
     1. Storage        7.  Settings (paper · ink · capsule · lamp)
     2. Dates          8.  The machine (rail & capsule tracking)
     3. Markdown       9.  Editor (+ corrections, sheet limit)
     4. DOM helpers    10. Save status & close-day
     5. Toast          11. Views (today · reading · history · box)
     6. Theme          12. Export, backup & print    13. The machine panel
                       14. Events    15. Boot
   ═════════════════════════════════════════════════════════════════ */

(function () {
  "use strict";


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
            closedAt: parsed.closedAt || null,
          };
        }
      } catch {}
      return { html: raw, createdAt: null, updatedAt: null, settings: null, dividerId: null, closedAt: null };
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
  function emptyEntry() { return { html: "", createdAt: null, updatedAt: null, settings: null, dividerId: null, closedAt: null }; }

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
    { id: "cream", name: "Diary Cream", hex: "#faf5ec" },
    { id: "ruled", name: "Ruled", hex: "#fdfaf1" },
    { id: "nightdraft", name: "Night Draft", hex: "#262a33" },
  ];
  const FINISHES = [
    { id: "bone", name: "Bone" },
    { id: "ink", name: "Ink" },
    { id: "brass", name: "Brass" },
  ];

  const DEFAULT_SETTINGS = {
    paper: "cream", font: "typewriter", margin: "normal",
    typeSize: 18, ink: "fresh", darkness: 92,
    finish: "bone", dusk: false,
    corrections: "clean", soundVoice: "classic",
  };

  /* Older pages carry Platen-era settings (shapes, colours, lamp…).
     Normalize everything into the current machine setup; unknown
     extras are dropped, the page itself is never touched. */
  function normalizeSettings(raw) {
    const s = { ...DEFAULT_SETTINGS };
    if (!raw || typeof raw !== "object") return s;
    if (PAPER_TINTS.some((p) => p.id === raw.paper)) s.paper = raw.paper;
    if (["typewriter", "serif"].includes(raw.font)) s.font = raw.font;
    if (["narrow", "normal", "wide"].includes(raw.margin)) s.margin = raw.margin;
    if (typeof raw.typeSize === "number" && Number.isFinite(raw.typeSize)) s.typeSize = Math.min(22, Math.max(15, raw.typeSize));
    if (["fresh", "seasoned", "worn", "clean"].includes(raw.ink)) s.ink = raw.ink;
    if (typeof raw.darkness === "number" && Number.isFinite(raw.darkness)) s.darkness = Math.min(100, Math.max(50, raw.darkness));
    if (FINISHES.some((f) => f.id === raw.finish)) s.finish = raw.finish;
    else if (raw.capsuleColor === "charcoal" || raw.capsuleShape === "volcanic" || raw.capsuleShape === "meteor") s.finish = "ink";
    else if (raw.capsuleColor === "mustard" || raw.railFinish === "brass" || raw.railFinish === "copper") s.finish = "brass";
    if (typeof raw.dusk === "boolean") s.dusk = raw.dusk;
    else if (typeof raw.lamp === "boolean") s.dusk = raw.lamp;
    if (["clean", "crossed"].includes(raw.corrections)) s.corrections = raw.corrections;
    if (["classic", "soft", "wooden"].includes(raw.soundVoice)) s.soundVoice = raw.soundVoice;
    return s;
  }

  function loadSettings() {
    try {
      return normalizeSettings(JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}"));
    } catch { return { ...DEFAULT_SETTINGS }; }
  }
  function saveSettings() {
    try { localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings.current)); } catch {}
  }

  const settings = {
    current: loadSettings(),
    snapshot() { return { ...this.current }; },
  };

  const machinePage = $("page");

  function applySettings(raw) {
    const s = normalizeSettings(raw);
    const page = machinePage;
    if (!page) return;
    page.dataset.paper = s.paper;
    page.dataset.font = s.font;
    page.dataset.margin = s.margin;
    page.dataset.ink = s.ink;
    page.dataset.finish = s.finish;
    page.style.setProperty("--type-size", `${s.typeSize / 16}rem`);
    page.style.setProperty("--leading", `${Math.round(s.typeSize * 2.17)}px`);
    page.style.setProperty("--ink-alpha", String(Math.min(1, Math.max(0.4, s.darkness / 100))));
    page.classList.toggle("dusk-on", !!s.dusk);

    document.querySelectorAll("#capsule, #preview-capsule").forEach((cap) => {
      FINISHES.forEach((f) => cap.classList.toggle(`finish-${f.id}`, f.id === s.finish));
    });
    document.querySelectorAll(".rail").forEach((r) => {
      r.dataset.finish = s.finish === "brass" ? "brass" : "iron";
    });

    const lampBtn = $("lamp-toggle");
    if (lampBtn) lampBtn.setAttribute("aria-pressed", String(!!s.dusk));
    const duskSwitch = $("set-dusk");
    if (duskSwitch) duskSwitch.setAttribute("aria-checked", String(!!s.dusk));
    const dstate = $("set-dusk-state");
    if (dstate) dstate.textContent = s.dusk ? "on" : "off";
    return s;
  }

  function updateSetting(key, value) {
    settings.current[key] = value;
    saveSettings();
    applySettings(settings.current);
    refreshStudio();
    if (typeof machine !== "undefined") machine.schedule();
    if (typeof updateDuskFocus === "function") updateDuskFocus();
    if (views.current === "today" && !editor.isEmpty()) editor.saveNow();
  }

  function setDusk(on) {
    settings.current.dusk = !!on;
    saveSettings();
    applySettings(settings.current);
    refreshStudio();
    if (typeof updateDuskFocus === "function") updateDuskFocus();
  }

  /* Dusk: quieten every paragraph except the one holding the caret. */
  function updateDuskFocus() {
    const ed = $("editor");
    if (!ed) return;
    const on = settings.current.dusk && ed.contentEditable !== "false";
    let para = null;
    if (on) {
      const sel = window.getSelection();
      if (sel && sel.rangeCount) {
        const anchor = sel.getRangeAt(0).startContainer;
        /* caret outside the editor (nav buttons, panel): keep the last focus */
        if (anchor !== ed && !ed.contains(anchor)) return;
        let n = anchor;
        if (n && n.nodeType === 3) n = n.parentElement;
        while (n && n.parentElement !== ed) n = n.parentElement;
        if (n && n.parentElement === ed) para = n;
        if (!para) return;
      }
    }
    ed.querySelectorAll(":scope > p, :scope > div, :scope > ul, :scope > ol, :scope > blockquote, :scope > li, :scope > h1, :scope > h2, :scope > h3").forEach((el) => {
      el.classList.toggle("para-dim", !!on && el !== para);
    });
  }

  /* ───────────────────────────────────────────────────────────────
     8. The machine — fixed rail, scrolling paper, mirror metrics
     The hot path is direct DOM writes only (after Snailmate's
     engine): mirror measurement, transform capsule, animated
     paper scroll. No layout reads beyond the mirror span.
     ─────────────────────────────────────────────────────────────── */

  const machine = {
    capsule: $("capsule"),
    hammer: $("hammer"),
    guide: document.querySelector("#capsule .slug-guide"),
    mirror: $("mirror"),
    scrollEl: $("editor-scroll"),
    stage: $("stage"),
    railWrap: $("rail-wrap"),
    ghostLayer: $("ghost-layer"),
    prevLen: 0,
    bellY: -9999,
    lastUserScroll: 0,
    lastWindowScroll: 0,
    lastRailScroll: 0,
    scrollAnim: 0,
    raf: 0,
    capWarm: false,
    ghostPool: [],

    leading() {
      const v = parseFloat(getComputedStyle(machinePage).getPropertyValue("--leading"));
      return Number.isFinite(v) && v > 0 ? v : 39;
    },
    textNodes(root) {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const nodes = []; let n;
      while ((n = walker.nextNode())) nodes.push(n);
      return nodes;
    },
    editorTextLength() {
      return editorPlainText().length;
    },
    /* character index of the caret in concatenated text-node terms */
    /* Block-aware caret coordinates. The editor is a list of top-level
       blocks (a bare text node, then <p>s). Concatenated text indices
       cannot tell "end of previous line" from "start of the next empty
       line" — which stranded the capsule after Enter. Segmented
       coordinates (block text + one separator) are unambiguous, the
       same way Snailmate's textarea '\n' indices are. */
    topChildOf(node) {
      let n = node;
      while (n && n.parentElement !== editor.el) n = n.parentElement;
      return n;
    },
    segStart(index) {
      let abs = 0;
      const kids = editor.el.childNodes;
      for (let i = 0; i < index && i < kids.length; i++) abs += (kids[i].textContent || "").length + 1;
      return abs;
    },
    localOffsetWithin(child, anchor, offset) {
      if (child.nodeType === 3) return anchor === child ? offset : 0;
      const walker = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
      let acc = 0, n;
      while ((n = walker.nextNode())) {
        if (n === anchor) return acc + offset;
        acc += n.nodeValue.length;
      }
      if (anchor === child) {
        // caret between the child's inline elements: probe within the block
        try {
          const probe = document.createRange();
          probe.setStart(child, 0);
          probe.setEnd(anchor, offset);
          return probe.toString().length;
        } catch { return 0; }
      }
      return (child.textContent || "").length;
    },
    caretSegment() {
      const sel = window.getSelection();
      const total = editor.el.textContent.length;
      if (!sel || !sel.rangeCount) return { index: editor.el.childNodes.length - 1, local: total, abs: total + Math.max(0, editor.el.childNodes.length - 1) };
      const range = sel.getRangeAt(0);
      const c = range.startContainer;
      if (c === editor.el) {
        const index = Math.min(range.startOffset, editor.el.childNodes.length);
        return { index, local: 0, abs: this.segStart(index) };
      }
      if (!editor.el.contains(c)) {
        const last = editor.el.childNodes.length - 1;
        return { index: last, local: (editor.el.childNodes[last]?.textContent || "").length, abs: this.segStart(last) + (editor.el.childNodes[last]?.textContent || "").length };
      }
      const child = this.topChildOf(c);
      const index = Array.prototype.indexOf.call(editor.el.childNodes, child);
      const local = this.localOffsetWithin(child, c, range.startOffset);
      return { index, local, abs: this.segStart(index) + local };
    },
    caretAbs() {
      return this.caretSegment().abs;
    },
    charBeforeCaret(abs) {
      const kids = editor.el.childNodes;
      let start = 0;
      for (let i = 0; i < kids.length; i++) {
        const text = kids[i].textContent || "";
        if (abs - 1 >= start && abs - 1 < start + text.length) return text[abs - 1 - start] || "";
        if (abs - 1 === start + text.length && i < kids.length - 1) return "\n";
        start += text.length + 1;
      }
      return "";
    },
    /* insert a zero-width span at a segmented position in the mirror */
    mirrorMeasure(abs) {
      const mirror = this.mirror;
      const span = document.createElement("span");
      span.className = "mirror-caret";
      span.textContent = "\u200b";
      const kids = mirror.childNodes;
      if (!kids.length) { mirror.appendChild(span); return { x: span.offsetLeft, y: span.offsetTop }; }
      let start = 0;
      for (let i = 0; i < kids.length; i++) {
        const seg = kids[i];
        const len = (seg.textContent || "").length;
        if (abs <= start + len || i === kids.length - 1) {
          const local = Math.min(len, Math.max(0, abs - start));
          this.insertSpanInSegment(seg, local, span);
          return { x: span.offsetLeft, y: span.offsetTop };
        }
        start += len + 1;
      }
      return { x: span.offsetLeft, y: span.offsetTop };
    },
    insertSpanInSegment(seg, local, span) {
      if (seg.nodeType === 3) {
        if (local <= 0) seg.parentNode.insertBefore(span, seg);
        else if (local >= seg.nodeValue.length) seg.parentNode.insertBefore(span, seg.nextSibling);
        else { const right = seg.splitText(local); seg.parentNode.insertBefore(span, right); }
        return;
      }
      const walker = document.createTreeWalker(seg, NodeFilter.SHOW_TEXT);
      let acc = 0, n;
      while ((n = walker.nextNode())) {
        const len = n.nodeValue.length;
        if (local <= acc + len) {
          const off = local - acc;
          if (off <= 0) n.parentNode.insertBefore(span, n);
          else if (off >= len) n.parentNode.insertBefore(span, n.nextSibling);
          else { const right = n.splitText(off); n.parentNode.insertBefore(span, right); }
          return;
        }
        acc += len;
      }
      seg.appendChild(span); /* empty block: the span itself gives it a line */
    },
    schedule() {
      if (this.raf) return;
      this.raf = requestAnimationFrame(() => { this.raf = 0; this.updateCaret(true, false); });
    },
    updateCaret(withScroll = true, ringBell = false) {
      const scrollEl = this.scrollEl, stage = this.stage, wrap = this.railWrap, capsule = this.capsule;
      if (!scrollEl || !stage || !wrap || !capsule || !this.mirror) return null;
      if (!stage.clientWidth) return null; /* hidden view */
      const mirror = this.mirror;
      mirror.innerHTML = editor.el.innerHTML;
      mirror.style.width = `${editor.el.clientWidth}px`;
      mirror.style.direction = getComputedStyle(editor.el).direction;
      const abs = this.caretAbs();
      if (abs !== this._lastAbs) { this._lastAbs = abs; this._caretMovedAt = Date.now(); }
      const { x, y } = this.mirrorMeasure(abs);
      const capW = capsule.offsetWidth || 92;
      const dx = -wrap.offsetLeft;
      const maxX = Math.max(6, wrap.clientWidth - capW - 6);
      const tx = Math.min(maxX, Math.max(6, x + dx - capW / 2));
      this.aimHammer(x + dx, tx + capW / 2);
      /* pointer jumps snap (the eye is already there); typing and the
         carriage return glide on the spring */
      const dist = this._lastTx == null ? 0 : Math.abs(tx - this._lastTx);
      const snap = !this.capWarm || (this._pointerJump && dist > 90 && !this._returnGlide);
      if (snap) capsule.style.transition = "none";
      capsule.style.transform = `translate3d(${Math.round(tx)}px, -14px, 0)`;
      if (snap) { void capsule.offsetWidth; capsule.style.transition = ""; }
      this.capWarm = true;
      this._lastTx = tx;
      this._pointerJump = false;
      this._returnGlide = false;
      document.body.classList.add("machine-live");
      /* margin bell: once per line, near the right edge (Snailmate);
         the middle lamp glows in the zone and flashes as it rings */
      const inMargin = x >= editor.el.clientWidth - 110;
      capsule.classList.toggle("in-margin", inMargin);
      if (ringBell && inMargin && this.bellY !== y) {
        this.bellY = y;
        if (window.Sound) Sound.play("bell");
        this.flashMargin();
      }
      if (withScroll) this.scrollToCaret(y);
      return { x, y, abs };
    },
    /* keep the caret line parked just above the fixed rail */
    scrollToCaret(y) {
      const scrollEl = this.scrollEl, wrap = this.railWrap;
      if (!scrollEl || !wrap) return;
      const lh = this.leading();
      const want = wrap.offsetTop - lh - 26;
      const target = Math.max(0, y - want);
      if (Math.abs(scrollEl.scrollTop - target) <= 2) return;
      if (Date.now() - this.lastUserScroll < 2000) return;
      this.animateScrollTo(target);
    },
    animateScrollTo(target) {
      const el = this.scrollEl;
      if (!el) return;
      cancelAnimationFrame(this.scrollAnim);
      const from = el.scrollTop;
      if (prefersReducedMotion()) { el.scrollTop = target; return; }
      const t0 = performance.now(), dur = 210;
      let lastTick = Math.floor(el.scrollTop / this.leading());
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur);
        const e = 1 - Math.pow(1 - p, 3);
        el.scrollTop = from + (target - from) * e;
        /* paper-feed ratchet: a soft tick as each line rolls through */
        const line = Math.floor(el.scrollTop / this.leading());
        if (line !== lastTick) {
          lastTick = line;
          if (window.Sound && Sound.isEnabled()) Sound.play("tick");
        }
        if (p < 1) this.scrollAnim = requestAnimationFrame(step);
      };
      this.scrollAnim = requestAnimationFrame(step);
    },
    hammerStrike() {
      const h = this.hammer;
      if (!h) return;
      h.classList.remove("hit", "windup");
      void h.offsetWidth;
      h.classList.add("hit");
      /* the ribbon inches along with every strike */
      this._ribbonStep = (this._ribbonStep || 0) + 1;
      const ribbon = this.capsule && this.capsule.querySelector(".ribbon-window");
      if (ribbon) ribbon.style.transform = `translateX(${((this._ribbonStep % 5) - 2) * 1.6}px)`;
      /* slug guide steadies while the machine is working */
      this.capsule.classList.add("typing");
      clearTimeout(this._typingTimer);
      this._typingTimer = setTimeout(() => this.capsule.classList.remove("typing"), 900);
    },
    /* keydown anticipation: the typebar swings back before it lands */
    hammerWindup() {
      const h = this.hammer;
      if (!h || prefersReducedMotion()) return;
      h.classList.remove("windup", "hit");
      void h.offsetWidth;
      h.classList.add("windup");
    },
    /* keep the slug stem exactly on the caret column even when the
       capsule body clamps at the rail ends */
    aimHammer(desiredCx, actualCx) {
      const shift = Math.min(24, Math.max(-24, desiredCx - actualCx));
      if (this.hammer) this.hammer.style.marginLeft = `${-2.5 + shift}px`;
      if (this.guide) this.guide.style.marginLeft = `${shift}px`;
    },
    /* pointer hover: the carriage leans toward where you'd click next,
       then settles back to the caret. Mouse only, only while focused,
       never while typing or dragging. */
    hoverTo(contentX) {
      const wrap = this.railWrap, capsule = this.capsule;
      if (!wrap || !capsule) return;
      if (document.activeElement !== editor.el) return;
      if (Date.now() - (this._caretMovedAt || 0) < 900) return;
      const capW = capsule.offsetWidth || 92;
      const dx = -wrap.offsetLeft;
      const maxX = Math.max(6, wrap.clientWidth - capW - 6);
      const tx = Math.min(maxX, Math.max(6, contentX + dx - capW / 2));
      this.aimHammer(contentX + dx, tx + capW / 2);
      capsule.style.transform = `translate3d(${Math.round(tx)}px, -14px, 0)`;
    },
    /* indicator lamps: dot 1 save state, dot 2 margin, dot 3 sound */
    setSaveLight(state) {
      const c = this.capsule;
      if (!c) return;
      c.classList.toggle("is-saved", state === "saved");
      c.classList.toggle("is-dirty", state === "dirty");
      c.classList.toggle("is-error", state === "error");
    },
    setSoundLight(on) {
      if (this.capsule) this.capsule.classList.toggle("sound-live", !!on);
    },
    flashMargin() {
      const c = this.capsule;
      if (!c) return;
      c.classList.remove("margin-flash");
      void c.offsetWidth;
      c.classList.add("margin-flash");
      clearTimeout(this._marginTimer);
      this._marginTimer = setTimeout(() => c.classList.remove("margin-flash"), 360);
    },
    /* a brief ink bloom where the letter landed */
    ghost(ch, x, y) {
      if (prefersReducedMotion() || !this.ghostLayer || !ch || ch === " ") return;
      let g = this.ghostPool.pop();
      if (!g) {
        if (this.ghostLayer.childElementCount > 8) return;
        g = document.createElement("span");
        g.className = "ghost";
      }
      const cs = getComputedStyle(editor.el);
      const fs = parseFloat(cs.fontSize) || 18;
      const w = Math.max(6, Math.round(fs * 0.62));
      g.textContent = ch;
      g.style.left = `${Math.max(0, x - w)}px`;
      g.style.top = `${y}px`;
      g.style.width = `${w + 8}px`;
      g.style.fontFamily = cs.fontFamily;
      g.style.fontSize = `${fs}px`;
      g.style.lineHeight = `${this.leading()}px`;
      g.style.setProperty("--gr", `${(Math.random() * 4 - 2).toFixed(1)}deg`);
      this.ghostLayer.appendChild(g);
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        g.onanimationend = null;
        g.remove();
        this.ghostPool.push(g);
      };
      g.onanimationend = finish;
      setTimeout(finish, 240);
    },
    resetTracking() {
      this.prevLen = this.editorTextLength();
      this.bellY = -9999;
    },
    /* phones: bring the fixed rail back above the keyboard, guarded
       so focus/resize triggers can't fight the user's own scrolling */
    railIntoView() {
      if (window.innerWidth > 860) return;
      const now = Date.now();
      if (now - this.lastRailScroll < 1800) return;
      if (now - this.lastWindowScroll < 2000) return;
      const stage = this.stage, wrap = this.railWrap, scrollEl = this.scrollEl;
      if (!stage || !wrap || !scrollEl || !stage.clientWidth) return;
      const pos = this.updateCaret(false, false);
      if (!pos) return;
      const stageRect = stage.getBoundingClientRect();
      const railScreenY = stageRect.top + wrap.offsetTop;
      const vh = window.visualViewport ? window.visualViewport.height : window.innerHeight;
      const caretScreenY = stageRect.top + pos.y - scrollEl.scrollTop;
      const safeBottom = vh - 170;
      const needsDown = caretScreenY > safeBottom || railScreenY > safeBottom;
      const needsUp = railScreenY < 80;
      if (!needsDown && !needsUp) return;
      const diff = railScreenY - vh * 0.52;
      if (Math.abs(diff) > 8) {
        this.lastRailScroll = now;
        window.scrollBy(0, diff);
      }
    },
  };
  /* a bare update() shim for older call sites */
  machine.update = function () { return this.updateCaret(true, false); };

  /* ───────────────────────────────────────────────────────────────
     9. Editor
     ─────────────────────────────────────────────────────────────── */

  const editor = {
    el: $("editor"), page: $("page"), saveTimer: null, currentKey: null, dividerId: null,
    load(key, { readonly = false } = {}) {
      this.currentKey = key;
      this.closedAt = null;
      const entry = storage.read(KEY_PREFIX + key);
      this.el.innerHTML = entry.html;
      this.el.contentEditable = readonly ? "false" : "true";
      this.page.classList.toggle("reading", readonly);
      this.dividerId = entry.dividerId || null;
      this.closedAt = entry.closedAt || null;
      /* past pages keep the setup they were written with; today uses the live setup */
      if (readonly && entry.settings) applySettings(entry.settings);
      else applySettings(settings.current);
      if (machine.scrollEl) machine.scrollEl.scrollTop = 0;
      /* park the caret at the end, ready to continue (Snailmate does the same) */
      try {
        const atEnd = document.createRange();
        atEnd.selectNodeContents(this.el);
        atEnd.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(atEnd);
      } catch {}
      this.refreshEmptyState();
      this.refreshChrome();
      updateCount();
      refreshDateStamp(key, entry);
      updateDuskFocus();
      machine.resetTracking();
      requestAnimationFrame(() => machine.updateCaret(true, false));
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
      machine.setSaveLight(this.isEmpty() ? "idle" : "dirty");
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
        closedAt: this.closedAt || existing.closedAt || null,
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
      this.closedAt = null;
      this.refreshEmptyState();
      this.refreshChrome();
      updateCount();
      refreshDateStamp(this.currentKey, null);
      saveStatus.hide(); closeDay.hide();
      machine.resetTracking();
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

  /* Plain text with block boundaries preserved: innerText merges a
     bare first line into the following paragraph, which miscounts
     words between the writing and reading views. */
  function editorPlainText() {
    const parts = [];
    editor.el.childNodes.forEach((node) => {
      const t = node.textContent || "";
      if (node.nodeType === 1) parts.push(t.replace(/\n+$/, ""));
      else parts.push(t);
    });
    return parts.join("\n");
  }

  function updateCount() {
    const el = $("sheet-count");
    if (!el) return;
    const text = editorPlainText();
    const trimmed = text.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    const chars = text.replace(/\n+$/, "").length;
    el.textContent = `${words} ${words === 1 ? "word" : "words"} · ${formatCount(chars)} chars`;
  }

  /* The closing seal: a past page, or a today page you have closed,
     carries its date stamped at the foot of the sheet. */
  function refreshDateStamp(key, entry) {
    const stamp = $("date-stamp"), label = $("date-stamp-date");
    if (!stamp || !label) return;
    const has = !!(entry && entry.html && entry.html.trim());
    const closed = !!(entry && entry.closedAt) || key !== dates.todayKey();
    const show = has && closed;
    stamp.hidden = !show;
    if (show) {
      label.textContent = parseKey(key).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
    }
  }
  function pressDateStamp(key) {
    const stamp = $("date-stamp"), label = $("date-stamp-date");
    if (!stamp || !label) return;
    label.textContent = parseKey(key).toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" });
    stamp.hidden = false;
    stamp.classList.remove("stamping");
    void stamp.offsetWidth;
    stamp.classList.add("stamping");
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

    /* never strike across a paragraph boundary: at a block start the
       backspace falls through to the normal edit (merges the line).
       Blocks are top-level block elements; bare inline content directly
       under the editor forms one implicit block. */
    const segList = [];
    {
      let total = 0, inlineSeg = null;
      const kids = editor.el.childNodes;
      for (let i = 0; i < kids.length; i++) {
        const child = kids[i];
        const isBlock = child.nodeType === 1 && /^(P|DIV|LI|UL|OL|H[1-6]|BLOCKQUOTE|PRE)$/.test(child.tagName);
        const len = (child.textContent || "").length;
        if (isBlock) { segList.push({ start: total, len, first: i, last: i }); inlineSeg = null; }
        else {
          if (!inlineSeg) { inlineSeg = { start: total, len: 0, first: i, last: i }; segList.push(inlineSeg); }
          inlineSeg.len += len; inlineSeg.last = i;
        }
        total += len;
      }
    }
    let anchorChild = range.startContainer === editor.el
      ? Math.min(range.startOffset, editor.el.childNodes.length - 1)
      : Array.prototype.indexOf.call(editor.el.childNodes, machine.topChildOf(range.startContainer));
    if (anchorChild < 0) anchorChild = editor.el.childNodes.length - 1;
    const segInfo = segList.find((sg) => anchorChild >= sg.first && anchorChild <= sg.last) || segList[segList.length - 1];
    if (!segInfo || caretAbs - segInfo.start <= 0) return false;
    const segStartConcat = segInfo.start;

    const chars = [];
    for (const node of nodes) {
      const corrected = !!(node.parentElement && node.parentElement.closest && node.parentElement.closest("s.correction"));
      for (let i = 0; i < node.nodeValue.length; i++) chars.push({ node, offset: i, corrected });
    }
    let target = caretAbs - 1;
    while (target >= segStartConcat && chars[target] && chars[target].corrected) target--;
    if (target < segStartConcat || target < 0 || !chars[target]) return false;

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
      machine.setSaveLight("saved");
      this.pulseDot();
    },
    showError() {
      this.el.classList.add("error");
      this.text.textContent = "not saved";
      this.el.classList.add("visible");
      machine.setSaveLight("error");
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
    trigger() {
      editor.closedAt = new Date().toISOString();
      editor.saveNow();
      if (window.Sound) Sound.play("close");
      pressDateStamp(dates.todayKey());
      toast.show("page closed");
      const wait = prefersReducedMotion() ? 60 : 560;
      setTimeout(() => views.go("history"), wait);
    }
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
     13. The machine panel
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
  ];

  function capsuleMiniHTML(finishId) {
    return `<span class="capsule finish-${finishId}" style="display:block"><span class="capsule-inner"><span class="hammer"><span class="hammer-head"></span></span><span class="capsule-body"><span class="ribbon-window"></span><span class="capsule-dots"><i></i><i></i><i></i></span></span></span></span>`;
  }

  function buildStudio() {
    const finishes = $("set-finish");
    if (finishes) {
      finishes.innerHTML = "";
      for (const f of FINISHES) {
        const b = document.createElement("button");
        b.type = "button";
        b.className = "finish-option";
        b.dataset.value = f.id;
        b.setAttribute("role", "radio");
        b.innerHTML = `${capsuleMiniHTML(f.id)}<span>${escapeHTML(f.name)}</span>`;
        b.addEventListener("click", () => updateSetting("finish", f.id));
        finishes.appendChild(b);
      }
    }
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

    segButtons("set-font", [{ id: "typewriter", label: "Typewriter" }, { id: "serif", label: "Serif" }], "font");
    segButtons("set-ink", [{ id: "fresh", label: "Fresh" }, { id: "seasoned", label: "Seasoned" }, { id: "worn", label: "Worn" }, { id: "clean", label: "Clean" }], "ink");
    segButtons("set-margin", [{ id: "narrow", label: "Narrow" }, { id: "normal", label: "Normal" }, { id: "wide", label: "Wide" }], "margin");
    segButtons("set-sound-style", [{ id: "classic", label: "Typebar" }, { id: "soft", label: "Soft" }, { id: "wooden", label: "Wooden" }], "soundVoice");
    segButtons("set-corrections", [{ id: "clean", label: "Clean erase" }, { id: "crossed", label: "Crossed out" }], "corrections");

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

    const duskSwitch = $("set-dusk");
    if (duskSwitch) duskSwitch.addEventListener("click", () => setDusk(!settings.current.dusk));
  }

  function refreshStudio() {
    const s = settings.current;
    if (!s) return;
    refreshSeg("set-font", s.font);
    refreshSeg("set-ink", s.ink);
    refreshSeg("set-margin", s.margin);
    refreshSeg("set-sound-style", s.soundVoice);
    refreshSeg("set-corrections", s.corrections);

    const finishes = $("set-finish");
    if (finishes) finishes.querySelectorAll(".finish-option").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === s.finish)));
    const papers = $("set-paper");
    if (papers) papers.querySelectorAll(".swatch").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.value === s.paper)));

    const duskSwitch = $("set-dusk");
    if (duskSwitch) duskSwitch.setAttribute("aria-checked", String(!!s.dusk));
    const dstate = $("set-dusk-state");
    if (dstate) dstate.textContent = s.dusk ? "on" : "off";

    for (const sl of SLIDERS) {
      const input = $(sl.id), out = $(sl.out);
      if (input) input.value = String(s[sl.key]);
      if (out) out.textContent = sl.fmt(s[sl.key]);
    }
  }

  function toggleSound() {
    if (!window.Sound) return;
    const on = Sound.toggle();
    machine.setSoundLight(on);
    document.documentElement.classList.toggle("sound-on", on);
    document.querySelectorAll("#sound-toggle").forEach((b) => b.setAttribute("aria-pressed", String(on)));
    if (on) Sound.play("page");
  }

  /* ───────────────────────────────────────────────────────────────
     14. Events
     ─────────────────────────────────────────────────────────────── */

  /* The hot path: strikes fire from the real input delta, after the
     character lands — never from keydown guesses. */
  editor.el.addEventListener("input", (e) => {
    const len = machine.editorTextLength();
    const delta = len - machine.prevLen;
    machine.prevLen = len;
    let struck = "";
    if (delta === 1) {
      if (e.inputType === "insertParagraph" || e.inputType === "insertLineBreak") {
        machine._returnGlide = true; /* the carriage throw keeps its spring */
        if (window.Sound) Sound.play("carriage");
      } else {
        const abs = machine.caretAbs();
        const ch = machine.charBeforeCaret(abs);
        if (ch === " ") {
          if (window.Sound) Sound.play("space");
          machine.hammerStrike();
        } else if (ch) {
          if (window.Sound) Sound.play("key");
          machine.hammerStrike();
          struck = ch;
        }
      }
    } else if (delta > 1) {
      if (window.Sound) Sound.play("key");
      machine.hammerStrike();
    } else if (delta < 0) {
      if (window.Sound) Sound.play("back");
    }
    editor.scheduleSave();
    updateCount();
    updateDuskFocus();
    const pos = machine.updateCaret(true, true);
    if (struck && pos) machine.ghost(struck, pos.x, pos.y);
  });

  editor.el.addEventListener("keydown", (e) => {
    if (editor.el.contentEditable === "false") return;
    /* anticipation: the typebar swings back a beat before the letter lands */
    if ((e.key === " " || (e.key && e.key.length === 1)) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      machine.hammerWindup();
    }
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      try {
        document.execCommand("defaultParagraphSeparator", false, "p");
        document.execCommand("insertParagraph", false);
      } catch {
        document.execCommand("insertLineBreak");
      }
      return;
    }
    if (e.key === "Backspace" && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (settings.current.corrections === "crossed" && crossOutPreviousChar()) {
        e.preventDefault();
        if (window.Sound) Sound.play("back");
        machine.prevLen = machine.editorTextLength();
        editor.scheduleSave();
        updateCount();
        updateDuskFocus();
        machine.schedule();
        return;
      }
    }
  });

  editor.el.addEventListener("paste", (e) => {
    e.preventDefault();
    const raw = (e.clipboardData.getData("text/plain") || "").replace(/\r\n/g, "\n");
    if (!raw) return;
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
      if (a === editor.el || editor.el.contains(a)) {
        machine.schedule();
        updateDuskFocus();
      }
    }
  });
  editor.el.addEventListener("focus", () => {
    machine.schedule();
    setTimeout(() => machine.railIntoView(), 750);
  });
  if (machine.scrollEl) {
    machine.scrollEl.addEventListener("pointerdown", () => { machine._pointerJump = true; });
    machine.scrollEl.addEventListener("pointermove", (e) => {
      if (e.pointerType !== "mouse" || e.buttons > 0) return;
      const rect = machine.scrollEl.getBoundingClientRect();
      machine.hoverTo(e.clientX - rect.left + machine.scrollEl.scrollLeft);
    });
    machine.scrollEl.addEventListener("pointerleave", () => machine.schedule());
  }
  if (machine.scrollEl) {
    machine.scrollEl.addEventListener("wheel", () => { machine.lastUserScroll = Date.now(); }, { passive: true });
    machine.scrollEl.addEventListener("touchmove", () => { machine.lastUserScroll = Date.now(); }, { passive: true });
  }
  window.addEventListener("scroll", () => { machine.lastWindowScroll = Date.now(); }, { passive: true });
  window.addEventListener("resize", () => machine.schedule());

  if (window.visualViewport) {
    const vv = window.visualViewport;
    vv.addEventListener("resize", () => {
      const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop);
      document.body.classList.toggle("kb-open", kb > 160);
      if (kb > 120 && document.activeElement === editor.el) {
        setTimeout(() => machine.railIntoView(), 60);
      }
    });
  }

  /* long-press the capsule: dusk */
  let lpTimer = null, lpAt = 0;
  if (machine.capsule) {
    machine.capsule.addEventListener("pointerdown", () => {
      clearTimeout(lpTimer);
      lpTimer = setTimeout(() => { lpAt = Date.now(); setDusk(!settings.current.dusk); }, 480);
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
  if (lampBtn) lampBtn.addEventListener("click", () => setDusk(!settings.current.dusk));

  if (studio.toggleBtn) studio.toggleBtn.addEventListener("click", () => (studio.isOpen() ? studio.close() : studio.open()));
  if (studio.closeBtn) studio.closeBtn.addEventListener("click", () => studio.close());
  if (studio.backdrop) studio.backdrop.addEventListener("click", () => studio.close());
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && studio.isOpen()) studio.close();
  });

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
      machine.setSoundLight(true);
      document.documentElement.classList.add("sound-on");
      document.querySelectorAll("#sound-toggle").forEach((b) => b.setAttribute("aria-pressed", "true"));
    }
  }

  applySettings(settings.current);
  refreshStudio();

  views.go("today");

  if (!prefersReducedMotion()) {
    document.documentElement.classList.add("arriving");
    setTimeout(() => {
      document.documentElement.classList.remove("pre-arrival", "arriving");
      machine.schedule();
    }, 1000);
  } else {
    document.documentElement.classList.remove("pre-arrival");
  }
  setTimeout(() => machine.update(), 1400);
})();
