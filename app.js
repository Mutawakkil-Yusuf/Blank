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
            stamp: parsed.stamp || null,
          };
        }
      } catch {}
      return { html: raw, createdAt: null, updatedAt: null, settings: null, dividerId: null, closedAt: null, stamp: null };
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
  function emptyEntry() { return { html: "", createdAt: null, updatedAt: null, settings: null, dividerId: null, closedAt: null, stamp: null }; }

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
    paper: "cream", font: "worn", margin: "normal",
    typeSize: 18, ink: "fresh", darkness: 92,
    finish: "bone", dusk: false,
    corrections: "clean", soundVoice: "classic",
    signatureName: "", signatureFont: "greatvibes", typeKeys: false,
  };
  /* ribbon metrics: size/leading scale per hand, so every ribbon
     keeps the mirror honest at the chosen type size */
  const FONT_METRICS = {
    worn: { scale: 1, leading: 1 },
    office: { scale: 0.96, leading: 1 },
    elegant: { scale: 1.04, leading: 0.97 },
    letterpress: { scale: 1.12, leading: 1 },
    hand: { scale: 1.45, leading: 1.08 },
  };
  const FONT_FAMILIES = {
    worn: '"Special Elite", "Courier Prime", monospace',
    office: '"Courier Prime", "Courier New", monospace',
    elegant: '"Cutive Mono", "Courier New", monospace',
    letterpress: '"IM Fell English", Georgia, serif',
    hand: '"Caveat", cursive',
  };

  /* Older pages carry Platen-era settings (shapes, colours, lamp…).
     Normalize everything into the current machine setup; unknown
     extras are dropped, the page itself is never touched. */
  function normalizeSettings(raw) {
    const s = { ...DEFAULT_SETTINGS };
    if (!raw || typeof raw !== "object") return s;
    if (PAPER_TINTS.some((p) => p.id === raw.paper)) s.paper = raw.paper;
    if (["worn", "office", "elegant", "letterpress", "hand"].includes(raw.font)) s.font = raw.font;
    else if (raw.font === "typewriter") s.font = "worn";
    else if (raw.font === "serif") s.font = "letterpress";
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
    if (typeof raw.signatureName === "string") s.signatureName = raw.signatureName.slice(0, 24);
    if (["greatvibes", "caveat", "imfell"].includes(raw.signatureFont)) s.signatureFont = raw.signatureFont;
    if (typeof raw.typeKeys === "boolean") s.typeKeys = raw.typeKeys;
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
    const fm = FONT_METRICS[s.font] || FONT_METRICS.worn;
    page.style.setProperty("--type-size", `${(s.typeSize * fm.scale) / 16}rem`);
    page.style.setProperty("--leading", `${Math.round(s.typeSize * 2.17 * fm.leading)}px`);
    page.dataset.sigfont = s.signatureFont;
    document.body.classList.toggle("typekeys-on", !!s.typeKeys);
    const tkBox = $("type-keys");
    if (tkBox) tkBox.hidden = !s.typeKeys;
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
      if (!kids.length) { mirror.appendChild(span); return this.spanPosition(span); }
      let start = 0;
      for (let i = 0; i < kids.length; i++) {
        const seg = kids[i];
        const len = (seg.textContent || "").length;
        if (abs <= start + len || i === kids.length - 1) {
          const local = Math.min(len, Math.max(0, abs - start));
          this.insertSpanInSegment(seg, local, span);
          return this.spanPosition(span);
        }
        start += len + 1;
      }
      return this.spanPosition(span);
    },
    /* Caret position in mirror content coordinates. At a soft-wrap
       boundary the zero-width span reports the END of the previous
       line, while the real caret (and the following character) sit
       at the START of the next — Home on a wrapped line stranded the
       capsule at the right margin. When the next character in the
       same block begins a lower line, its position is the caret's. */
    spanPosition(span) {
      const fallback = { x: span.offsetLeft, y: span.offsetTop };
      try {
        const mirror = this.mirror;
        const spanRect = span.getBoundingClientRect();
        const walker = document.createTreeWalker(mirror, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
        walker.currentNode = span;
        let n;
        while ((n = walker.nextNode())) {
          if (span.contains(n)) continue;
          if (n.nodeType === 1) {
            if (n.tagName === "BR") return fallback;
            if (n.parentNode === mirror) return fallback; /* next block begins */
            continue; /* inline element: walk into it */
          }
          const text = n.nodeValue || "";
          let idx = 0;
          while (idx < text.length && text[idx] === " ") idx++;
          if (idx >= text.length) continue;
          const range = document.createRange();
          range.setStart(n, idx);
          range.setEnd(n, idx + 1);
          const fr = range.getBoundingClientRect();
          if (fr.top > spanRect.top + 2 && fr.left < spanRect.left) {
            const mr = mirror.getBoundingClientRect();
            return { x: fr.left - mr.left, y: fr.top - mr.top };
          }
          return fallback;
        }
      } catch {}
      return fallback;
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
    updateCaret(withScroll = true, ringBell = false, opts = {}) {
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
      /* Motion follows the gesture, not one spring for everything:
         keystrokes track tightly (70ms, no overshoot), medium moves
         keep a hint of spring, carriage throws (Enter / soft wrap)
         travel fast with no bounce past the margin, and pointer
         jumps snap (the eye is already there). */
      const dist = this._lastTx == null ? 0 : Math.abs(tx - this._lastTx);
      const wrapReturn = this._lastY != null && (y - this._lastY) >= this.leading() * 0.8 && tx < (this._lastTx || 0) - 100;
      const snap = !this.capWarm || (this._pointerJump && dist > 90 && !this._returnGlide);
      if (snap) {
        capsule.style.transition = "none";
        capsule.style.transform = `translate3d(${Math.round(tx)}px, -14px, 0)`;
        void capsule.offsetWidth;
        capsule.style.transition = "";
      } else {
        let spec;
        if (wrapReturn || this._returnGlide) spec = "transform 150ms cubic-bezier(.22,.9,.3,1)";
        else if (dist <= 30) spec = "transform 70ms cubic-bezier(.2,.8,.3,1)";
        else if (dist <= 180) spec = "transform 120ms cubic-bezier(.3,1.18,.45,1)";
        else spec = "transform 160ms cubic-bezier(.22,.9,.3,1)";
        capsule.style.transition = spec;
        capsule.style.transform = `translate3d(${Math.round(tx)}px, -14px, 0)`;
        const tok = (this._transTok = (this._transTok || 0) + 1);
        setTimeout(() => { if (this._transTok === tok) capsule.style.transition = ""; }, 240);
      }
      this.capWarm = true;
      this._lastTx = tx;
      this._lastY = y;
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
      if (withScroll) this.scrollToCaret(y, !!opts.force);
      return { x, y, abs };
    },
    /* keep the caret line parked just above the fixed rail */
    scrollToCaret(y, force = false) {
      const scrollEl = this.scrollEl, wrap = this.railWrap;
      if (!scrollEl || !wrap) return;
      /* the paper stops where you left it: never yank the scroll when
         the prompt is open, when you scrolled by hand, or when the
         editor isn't the focused element (navigation, panel clicks) */
      if (this._stampPromptOpen) return;
      if (this._manualScroll && !force) return;
      if (!force && document.activeElement && document.activeElement !== editor.el && document.activeElement !== document.body) return;
      const lh = this.leading();
      const want = wrap.offsetTop - lh - 26;
      const target = Math.max(0, y - want);
      if (Math.abs(scrollEl.scrollTop - target) <= 2) return;
      if (!force && Date.now() - this.lastUserScroll < 2000) return;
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
      if (this._dragging) return;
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
      if (!readonly && settings.current.typeKeys && window.innerWidth <= 860) this.el.contentEditable = "false";
      if (machine.scrollEl) machine.scrollEl.scrollTop = 0;
      machine._manualScroll = false;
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
      requestAnimationFrame(() => machine.updateCaret(true, false, { force: true }));
    },
    isEmpty() { return this.el.textContent.trim().length === 0; },
    charCount() {
      const t = this.el.innerText !== undefined ? this.el.innerText : this.el.textContent;
      return (t || "").replace(/\n+$/, "").length;
    },
    refreshEmptyState() { this.page.classList.toggle("has-content", !this.isEmpty()); },
    refreshChrome() {
      const empty = this.isEmpty();
      const discard = $("discard-day"), wrap = $("today-divider-wrap"), img = $("image-btn");
      const editable = this.el.contentEditable !== "false" || settings.current.typeKeys;
      if (discard) discard.hidden = empty || !editable;
      if (img) img.hidden = discard ? discard.hidden : empty;
      if (wrap) wrap.classList.toggle("visible", !empty && editable);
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
      if (this.el.contentEditable === "false" && !settings.current.typeKeys) return;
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
        stamp: this._stampForSave !== undefined ? this._stampForSave : (existing.stamp || null),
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
    hasSelection() { const sel = window.getSelection(); return sel && sel.toString().length > 0; },
    /* Resolve a segmented caret index to a DOM position. */
    resolveSegmented(abs) {
      const kids = this.el.childNodes;
      let start = 0;
      for (let i = 0; i < kids.length; i++) {
        const seg = kids[i];
        const len = (seg.textContent || "").length;
        if (abs <= start + len || i === kids.length - 1) {
          const local = Math.min(len, Math.max(0, abs - start));
          if (seg.nodeType === 3) return { node: seg, offset: local };
          const walker = document.createTreeWalker(seg, NodeFilter.SHOW_TEXT);
          let acc = 0, n;
          while ((n = walker.nextNode())) {
            if (local <= acc + n.nodeValue.length) return { node: n, offset: local - acc };
            acc += n.nodeValue.length;
          }
          return { node: seg, offset: 0, empty: true };
        }
        start += len + 1;
      }
      return { node: this.el, offset: 0, empty: true };
    },
    setCaretAbs(abs) {
      const pos = this.resolveSegmented(abs);
      const range = document.createRange();
      range.setStart(pos.node, pos.offset);
      range.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges();
      sel.addRange(range);
      return pos;
    },
    /* Programmatic typing (typewriter keys, carriage lever): same
       engine path as physical typing — insert, then the input event
       drives hammer, sound, ghost and saves. */
    insertTextAtCaret(text) {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount || !this.el.contains(sel.getRangeAt(0).startContainer)) this.focusAtEnd();
      const range0 = window.getSelection().getRangeAt(0);
      if (!range0.collapsed) range0.deleteContents();
      const abs = machine.caretAbs();
      const pos = this.resolveSegmented(abs);
      const range = document.createRange();
      range.setStart(pos.node, pos.offset);
      range.collapse(true);
      const tn = document.createTextNode(text);
      range.insertNode(tn);
      const after = document.createRange();
      after.setStart(tn, tn.length);
      after.collapse(true);
      const sel2 = window.getSelection();
      sel2.removeAllRanges(); sel2.addRange(after);
      if (text === "\n") machine._returnGlide = true;
      this.el.dispatchEvent(new InputEvent("input", {
        bubbles: true,
        inputType: text === "\n" ? "insertParagraph" : "insertText",
        data: text === "\n" ? null : text,
      }));
    },
    backspaceAtCaret() {
      const sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      const range = sel.getRangeAt(0);
      if (!this.el.contains(range.startContainer)) return;
      if (!range.collapsed) {
        range.deleteContents();
        this.el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
        return;
      }
      const seg = machine.caretSegment();
      if (!seg || seg.abs <= 0) return;
      if (settings.current.corrections === "crossed" && seg.local > 0 && crossOutPreviousChar()) {
        machine.prevLen = machine.editorTextLength();
        this.scheduleSave();
        updateCount();
        machine.schedule();
        return;
      }
      const a1 = this.resolveSegmented(seg.abs - 1);
      const a2 = this.resolveSegmented(seg.abs);
      const del = document.createRange();
      try { del.setStart(a1.node, a1.offset); del.setEnd(a2.node, a2.offset); } catch { return; }
      del.deleteContents();
      const caret = document.createRange();
      caret.setStart(a1.node, a1.offset);
      caret.collapse(true);
      sel.removeAllRanges(); sel.addRange(caret);
      this.el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "deleteContentBackward" }));
    },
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
  const STAMP_INKS = { inkblue: "#31415f", cardinal: "#8e2f26", sepia: "#6b4a2b" };

  function stampTexts(key) {
    const d = parseKey(key);
    return {
      day: String(d.getDate()),
      mon: `${d.toLocaleDateString("en-US", { month: "short" })} ${d.getFullYear()}`.toUpperCase(),
      full: d.toLocaleDateString("en-US", { day: "numeric", month: "short", year: "numeric" }),
    };
  }

  function stampKindFor(entry, key) {
    if (!entry || !entry.html || !entry.html.trim()) return "none";
    const closed = !!entry.closedAt || key !== dates.todayKey();
    if (!closed) return "none";
    const style = entry.stamp && entry.stamp.style;
    if (style === "none") return "none";
    if (["seal", "filed", "signed"].includes(style)) return style;
    return "seal"; /* legacy closed pages keep their seal */
  }

  function applyStampInk(el, stamp) {
    if (el) el.style.color = STAMP_INKS[(stamp && stamp.ink) || "inkblue"] || STAMP_INKS.inkblue;
  }

  function refreshDateStamp(key, entry) {
    const stampEl = $("date-stamp"), filedEl = $("filed-stamp");
    if (!stampEl) return;
    const kind = stampKindFor(entry, key);
    const stamp = (entry && entry.stamp) || {};
    const { day, mon } = stampTexts(key);

    stampEl.hidden = kind !== "seal";
    if (kind === "seal") {
      applyStampInk(stampEl, stamp);
      const dayEl = $("stamp-day"), monEl = $("stamp-mon");
      if (dayEl) dayEl.textContent = day;
      if (monEl) monEl.textContent = mon;
      const arc = document.querySelector(".stamp-arc-text textPath");
      if (arc) {
        const label = (stamp.text || "BLANK").toUpperCase();
        arc.textContent = `${label} · PAGE CLOSED · ${label} · PAGE CLOSED · `;
      }
    }
    if (filedEl) {
      filedEl.hidden = kind !== "filed";
      if (kind === "filed") {
        applyStampInk(filedEl, stamp);
        const ft = $("filed-text"), fd = $("filed-date");
        if (ft) ft.textContent = (stamp.text || "FILED").toUpperCase();
        if (fd) fd.textContent = stampTexts(key).full.toUpperCase();
      }
    }
    refreshSignature(key, entry);
  }

  function refreshSignature(key, entry, active) {
    const wrap = $("signature"), nameEl = $("signature-name");
    if (!wrap || !nameEl) return;
    const s = active || settings.current;
    const stamp = entry && entry.stamp;
    let name = (entry && entry.settings && typeof entry.settings.signatureName === "string" && entry.settings.signatureName)
      ? entry.settings.signatureName
      : s.signatureName;
    if (stamp && stamp.style === "signed" && stamp.text) name = stamp.text;
    const kind = stampKindFor(entry, key);
    const show = !!name && kind !== "none";
    wrap.hidden = !show;
    if (show) nameEl.textContent = name;
    wrap.classList.toggle("stamp-signed-big", kind === "signed");
  }

  function pressDateStamp(key, stamp) {
    const kind = (stamp && stamp.style) || "seal";
    const { day, mon } = stampTexts(key);
    const sealEl = $("date-stamp"), filedEl = $("filed-stamp"), sigEl = $("signature");
    if (kind === "seal") {
      applyStampInk(sealEl, stamp);
      const dayEl = $("stamp-day"), monEl = $("stamp-mon");
      if (dayEl) dayEl.textContent = day;
      if (monEl) monEl.textContent = mon;
      const arc = document.querySelector(".stamp-arc-text textPath");
      if (arc) arc.textContent = `${((stamp && stamp.text) || "BLANK").toUpperCase()} · PAGE CLOSED · ${((stamp && stamp.text) || "BLANK").toUpperCase()} · PAGE CLOSED · `;
      sealEl.hidden = false;
      sealEl.classList.remove("stamping"); void sealEl.offsetWidth; sealEl.classList.add("stamping");
    } else if (kind === "filed") {
      applyStampInk(filedEl, stamp);
      const ft = $("filed-text"), fd = $("filed-date");
      if (ft) ft.textContent = ((stamp && stamp.text) || "FILED").toUpperCase();
      if (fd) fd.textContent = stampTexts(key).full.toUpperCase();
      filedEl.hidden = false;
      filedEl.classList.remove("stamping"); void filedEl.offsetWidth; filedEl.classList.add("stamping");
    }
    if (sigEl) {
      const name = (kind === "signed" && stamp && stamp.text) || settings.current.signatureName;
      if (name) {
        const nameEl = $("signature-name");
        if (nameEl) nameEl.textContent = name;
        sigEl.hidden = false;
        sigEl.classList.toggle("stamp-signed-big", kind === "signed");
        sigEl.classList.remove("stamping"); void sigEl.offsetWidth; sigEl.classList.add("stamping");
      }
    }
  }

  /* ── Stamp prompt: shown when the writing is done ── */
  let stampChoice = { style: "seal", ink: "inkblue", text: "" };
  let stampScrollFrozen = 0;

  function syncStampSegs() {
    document.querySelectorAll("#stamp-style-seg button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.stampStyle === stampChoice.style)));
    document.querySelectorAll("#stamp-ink-seg button").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.stampInk === stampChoice.ink)));
  }

  function renderStampPreview() {
    const box = $("stamp-preview");
    if (!box) return;
    const ink = STAMP_INKS[stampChoice.ink] || STAMP_INKS.inkblue;
    const { day, mon } = stampTexts(dates.todayKey());
    const text = (stampChoice.text || "").trim();
    if (stampChoice.style === "filed") {
      box.innerHTML = `<div class="filed-stamp" style="position:relative;left:auto;bottom:auto;color:${ink}"><span class="filed-text">${escapeHTML((text || "FILED").toUpperCase())}</span><span class="filed-date">${escapeHTML(stampTexts(dates.todayKey()).full.toUpperCase())}</span></div>`;
    } else if (stampChoice.style === "signed") {
      box.innerHTML = `<div class="stamp-signed" style="color:${ink}">${escapeHTML(text || "Your signature")}</div>`;
    } else {
      const label = (text || "BLANK").toUpperCase();
      box.innerHTML = `<div class="date-stamp" style="position:relative;left:auto;bottom:auto;color:${ink}">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <defs><path id="stamp-arc-pv" d="M60,60 m-43,0 a43,43 0 1,1 86,0 a43,43 0 1,1 -86,0"/>
          <filter id="ink-distress-pv" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.1" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
          <g filter="url(#ink-distress-pv)">
            <circle class="stamp-ring-outer" cx="60" cy="60" r="54"/><circle class="stamp-ring-inner" cx="60" cy="60" r="40"/>
            <text class="stamp-arc-text"><textPath href="#stamp-arc-pv" startOffset="1%">${escapeHTML(label)} &#183; PAGE CLOSED &#183; ${escapeHTML(label)} &#183; PAGE CLOSED &#183;</textPath></text>
            <text class="stamp-day" x="60" y="66">${escapeHTML(day)}</text>
            <text class="stamp-mon" x="60" y="83">${escapeHTML(mon)}</text>
          </g>
        </svg></div>`;
    }
  }

  function openStampPrompt() {
    const backdrop = $("stamp-backdrop"), prompt = $("stamp-prompt");
    if (!backdrop || !prompt) return;
    stampScrollFrozen = machine.scrollEl ? machine.scrollEl.scrollTop : 0;
    machine._stampPromptOpen = true;
    const divider = editor.dividerId ? dividerById(editor.dividerId) : null;
    const defaultText = (divider && divider.name) || settings.current.signatureName || "BLANK";
    stampChoice = { style: "seal", ink: "inkblue", text: defaultText };
    const input = $("stamp-text");
    if (input) input.value = defaultText;
    syncStampSegs();
    renderStampPreview();
    backdrop.hidden = false;
    prompt.hidden = false;
    const apply = $("stamp-apply");
    if (apply) apply.focus();
  }

  function closeStampPrompt() {
    const backdrop = $("stamp-backdrop"), prompt = $("stamp-prompt");
    if (backdrop) backdrop.hidden = true;
    if (prompt) prompt.hidden = true;
    machine._stampPromptOpen = false;
  }

  function wireStampPrompt() {
    const styleSeg = $("stamp-style-seg"), inkSeg = $("stamp-ink-seg"), input = $("stamp-text");
    if (styleSeg) styleSeg.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-stamp-style]");
      if (!b) return;
      stampChoice.style = b.dataset.stampStyle;
      syncStampSegs(); renderStampPreview();
    });
    if (inkSeg) inkSeg.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-stamp-ink]");
      if (!b) return;
      stampChoice.ink = b.dataset.stampInk;
      syncStampSegs(); renderStampPreview();
    });
    if (input) input.addEventListener("input", () => { stampChoice.text = input.value; renderStampPreview(); });

    const cancel = $("stamp-cancel"), skip = $("stamp-skip"), apply = $("stamp-apply"), backdrop = $("stamp-backdrop");
    if (cancel) cancel.addEventListener("click", () => {
      closeStampPrompt();
      requestAnimationFrame(() => {
        if (machine.scrollEl) machine.scrollEl.scrollTop = stampScrollFrozen;
        try { editor.el.focus({ preventScroll: true }); } catch { editor.el.focus(); }
        if (machine.scrollEl) machine.scrollEl.scrollTop = stampScrollFrozen;
        machine.schedule();
      });
    });
    if (skip) skip.addEventListener("click", () => {
      closeStampPrompt();
      editor._stampForSave = { style: "none" };
      editor.closedAt = new Date().toISOString();
      editor.saveNow();
      if (window.Sound) Sound.play("page");
      toast.show("page closed");
      setTimeout(() => views.go("history"), prefersReducedMotion() ? 60 : 250);
    });
    if (apply) apply.addEventListener("click", () => {
      const stamp = { style: stampChoice.style, ink: stampChoice.ink, text: stampChoice.text.trim() };
      closeStampPrompt();
      editor._stampForSave = stamp;
      editor.closedAt = new Date().toISOString();
      editor.saveNow();
      if (window.Sound) Sound.play("close");
      pressDateStamp(dates.todayKey(), stamp);
      toast.show("page stamped");
      setTimeout(() => views.go("history"), prefersReducedMotion() ? 60 : 600);
    });
    if (backdrop) backdrop.addEventListener("click", () => {
      closeStampPrompt();
      if (machine.scrollEl) machine.scrollEl.scrollTop = stampScrollFrozen;
    });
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
      editor.saveNow();
      openStampPrompt();
    }
  };

  /* ───────────────────────────────────────────────────────────────
     11. Views — today · reading · history (Box, months, trash)
     ─────────────────────────────────────────────────────────────── */

  let historyQuery = "";
  let dividerFilter = null;

  function populateTodayDivider() {
    const btn = $("today-divider-btn"), menu = $("today-divider-menu"), label = $("today-divider-label");
    if (!btn || !menu || !label) return;
    const list = loadDividers();
    const current = editor.dividerId ? dividerById(editor.dividerId) : null;
    label.textContent = current ? current.name : "no divider";
    menu.innerHTML = "";
    const makeOpt = (id, name, color) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "menu-opt";
      b.dataset.dividerId = id || "";
      b.setAttribute("role", "option");
      b.setAttribute("aria-checked", String((editor.dividerId || "") === (id || "")));
      b.innerHTML = `<span class="flower-dot" style="--chip:${escapeHTML(color || "transparent")}"></span>${escapeHTML(name)}`;
      menu.appendChild(b);
      return b;
    };
    makeOpt("", "no divider", "#00000000");
    for (const d of list) makeOpt(d.id, d.name, d.color || DIVIDER_COLOURS[0]);
  }
  function closeDividerMenu() {
    const menu = $("today-divider-menu"), btn = $("today-divider-btn");
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute("aria-expanded", "false");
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
        <button type="button" class="link-btn" id="reading-image">image</button>
        <button type="button" class="link-btn" id="reading-back">← back</button>
      `;
      editor.page.parentNode.insertBefore(banner, editor.page);
      const imgBtn = banner.querySelector("#reading-image");
      if (imgBtn) imgBtn.addEventListener("click", () => exportPageImage(key));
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

  let printSize = "A4";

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

  /* Custom confirm (no native dialogs). */
  let confirmResolve = null;
  function confirmCustom(message, okLabel) {
    return new Promise((resolve) => {
      confirmResolve = resolve;
      const msg = $("confirm-message"), ok = $("confirm-ok");
      if (msg) msg.textContent = message;
      if (ok) ok.textContent = okLabel || "restore";
      $("confirm-backdrop").hidden = false;
      $("confirm-dialog").hidden = false;
      const cancel = $("confirm-cancel");
      if (cancel) cancel.focus();
    });
  }
  function settleConfirm(value) {
    const bd = $("confirm-backdrop"), dlg = $("confirm-dialog");
    if (bd) bd.hidden = true;
    if (dlg) dlg.hidden = true;
    if (confirmResolve) { confirmResolve(value); confirmResolve = null; }
  }

  function restoreBackup(file) {
    if (!file) return;
    file.text().then(async (text) => {
      let data;
      try { data = JSON.parse(text); } catch { toast.show("that file is not a Blank backup"); return; }
      if (!data || typeof data !== "object" || !data.entries || typeof data.entries !== "object") {
        toast.show("that file is not a Blank backup");
        return;
      }
      if (!(await confirmCustom("Restore this backup? Pages currently on this device will be replaced.", "restore"))) return;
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
    const size = printSize || "A4";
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
     Page image: the sheet, drawn in its own ink and ribbon.
     Canvas at 2x, per-glyph jitter seeded by the date so the same
     page always prints the same uneven impressions.
     ─────────────────────────────────────────────────────────────── */

  function seededRandom(seedStr) {
    let h = 2166136261;
    for (let i = 0; i < seedStr.length; i++) { h ^= seedStr.charCodeAt(i); h = Math.imul(h, 16777619); }
    return function () {
      h |= 0; h = (h + 0x6D2B79F5) | 0;
      let t = Math.imul(h ^ (h >>> 15), 1 | h);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const SIG_FONTS = {
    greatvibes: '"Great Vibes", cursive',
    caveat: '"Caveat", cursive',
    imfell: 'italic 1em "IM Fell English", serif',
  };

  async function exportPageImage(key) {
    const entryKey = key || dates.todayKey();
    const entry = storage.read(KEY_PREFIX + entryKey);
    if (!entry.html || !entry.html.trim()) { toast.show("nothing to print yet — write a line first"); return; }
    const s = normalizeSettings(entry.settings || settings.current);
    const fm = FONT_METRICS[s.font] || FONT_METRICS.worn;
    const family = FONT_FAMILIES[s.font] || FONT_FAMILIES.worn;
    const fontPx = s.typeSize * fm.scale;
    const leading = s.typeSize * 2.17 * fm.leading;
    const stamp = entry.stamp || null;
    const closed = !!(entry.closedAt) || entryKey !== dates.todayKey();
    const stampKind = !closed ? "none" : (stamp && stamp.style && stamp.style !== "none" ? stamp.style : "seal");
    const stampInkHex = STAMP_INKS[(stamp && stamp.ink) || "inkblue"] || STAMP_INKS.inkblue;

    try {
      await document.fonts.load(`${fontPx}px ${family.split(",")[0]}`);
      await document.fonts.load(`italic 600 30px "Fraunces"`);
      await document.fonts.load(`30px "Great Vibes"`);
      await document.fonts.load(`600 30px "Caveat"`);
    } catch {}

    const W = 620, SCALE = 2;
    const padX = s.margin === "narrow" ? 38 : (s.margin === "wide" ? 92 : 62);
    const night = s.paper === "nightdraft";
    const sheetCol = night ? "#262a33" : (s.paper === "ruled" ? "#fdfaf1" : "#faf5ec");
    const inkBase = night ? [232, 226, 204] : [43, 37, 29];
    const inkByPreset = { fresh: inkBase, clean: night ? inkBase : [58, 53, 44], seasoned: night ? [214, 186, 146] : [74, 52, 33], worn: night ? [190, 175, 150] : [90, 74, 58] };
    const inkRGB = inkByPreset[s.ink] || inkBase;
    const presetAlpha = { fresh: 0.96, clean: 0.9, seasoned: 0.92, worn: 0.74 }[s.ink] || 0.92;
    const inkAlpha = presetAlpha * (s.darkness / 100);
    const inkCol = (a) => `rgba(${inkRGB[0]},${inkRGB[1]},${inkRGB[2]},${a == null ? inkAlpha : a})`;

    /* measure first: the sheet is cropped to what was actually written */
    const measureCtx = document.createElement("canvas").getContext("2d");
    measureCtx.font = `${fontPx}px ${family}`;
    const doc = document.implementation.createHTMLDocument();
    doc.body.innerHTML = entry.html;
    const blocks = [];
    doc.body.childNodes.forEach((node) => {
      const t = (node.textContent || "").replace(/\s+/g, " ").trim();
      blocks.push(t);
    });
    while (blocks.length && !blocks[blocks.length - 1]) blocks.pop();
    if (!blocks.length) blocks.push(plainText(entry.html));
    const maxW = W - padX * 2;
    const lines = [];
    for (const block of blocks) {
      if (!block) { lines.push(""); continue; }
      let line = "";
      for (const word of block.split(" ")) {
        const trial = line ? line + " " + word : word;
        if (measureCtx.measureText(trial).width > maxW && line) { lines.push(line); line = word; }
        else line = trial;
      }
      if (line) lines.push(line);
    }
    const topPad = 54;
    const footerH = stampKind === "none" && !s.signatureName ? 64 : 168;
    const H = Math.max(560, Math.ceil(topPad + lines.length * leading + footerH));

    const canvas = document.createElement("canvas");
    canvas.width = W * SCALE; canvas.height = H * SCALE;
    const ctx = canvas.getContext("2d");
    ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
    const rand = seededRandom(entryKey);

    ctx.fillStyle = sheetCol;
    ctx.fillRect(0, 0, W, H);

    /* grain */
    ctx.save();
    for (let i = 0; i < 2400; i++) {
      ctx.fillStyle = rand() > 0.5 ? "rgba(60,45,20,0.05)" : "rgba(255,255,255,0.06)";
      ctx.fillRect(rand() * W, rand() * H, 1.4, 1.4);
    }
    ctx.restore();

    /* ruled lines under every written line */
    if (s.paper === "ruled") {
      ctx.save();
      ctx.strokeStyle = inkCol(0.16);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = 0; i <= lines.length; i++) {
        const yLine = topPad + i * leading + leading * 0.82;
        ctx.moveTo(padX, yLine); ctx.lineTo(W - padX, yLine);
      }
      ctx.stroke();
      ctx.restore();
    }

    /* small date, top-right — where the sheet count lives in the app */
    ctx.save();
    ctx.font = `10px "JetBrains Mono", monospace`;
    try { ctx.letterSpacing = "2px"; } catch {}
    ctx.fillStyle = inkCol(0.5);
    ctx.textAlign = "right";
    ctx.fillText(dates.longLabel(entryKey).toUpperCase(), W - padX, 34);
    ctx.restore();

    /* body, per-glyph uneven impressions */
    ctx.save();
    ctx.font = `${fontPx}px ${family}`;
    ctx.textBaseline = "alphabetic";
    let y = topPad + fontPx * 0.9;
    for (const line of lines) {
      let x = padX;
      for (const ch of line) {
        const w = ctx.measureText(ch).width;
        ctx.save();
        ctx.translate(x + w / 2, y + (rand() - 0.5) * 1.6);
        ctx.rotate((rand() - 0.5) * 0.035);
        ctx.fillStyle = inkCol(inkAlpha * (0.88 + rand() * 0.2));
        ctx.fillText(ch, -w / 2, 0);
        ctx.restore();
        x += w;
      }
      y += leading;
    }
    ctx.restore();

    const footY = H - 26;

    /* signature */
    const sigName = (stamp && stamp.style === "signed" && stamp.text) || s.signatureName;
    if (sigName && closed) {
      ctx.save();
      const sigFont = s.signatureFont === "caveat" ? `600 34px "Caveat", cursive`
        : s.signatureFont === "imfell" ? `italic 27px "IM Fell English", serif`
        : `36px "Great Vibes", cursive`;
      ctx.font = sigFont;
      ctx.fillStyle = inkCol(0.88);
      ctx.translate(W - padX - 4, footY - 14);
      ctx.rotate(-0.045);
      ctx.textAlign = "right";
      ctx.fillText(sigName, 0, 0);
      ctx.restore();
    }

    /* the seal or filed stamp, distressed */
    if (stampKind === "seal" || stampKind === "filed") {
      const d = parseKey(entryKey);
      ctx.save();
      ctx.globalAlpha = 0.84;
      ctx.strokeStyle = stampInkHex;
      if (stampKind === "seal") {
        const cx = padX + 62, cy = footY - 58;
        ctx.translate(cx, cy);
        ctx.rotate(-0.14);
        ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.arc(0, 0, 54, 0, Math.PI * 2); ctx.stroke();
        ctx.lineWidth = 1.1;
        ctx.beginPath(); ctx.arc(0, 0, 40, 0, Math.PI * 2); ctx.stroke();
        const label = ((stamp && stamp.text) || "BLANK").toUpperCase();
        const arcText = `${label} \u00B7 PAGE CLOSED \u00B7 ${label} \u00B7 PAGE CLOSED \u00B7 `;
        ctx.fillStyle = stampInkHex;
        ctx.font = `700 10.5px "JetBrains Mono", monospace`;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        for (let i = 0; i < arcText.length; i++) {
          const a = -Math.PI / 2 + (i / arcText.length) * Math.PI * 2;
          ctx.save();
          ctx.rotate(a);
          ctx.translate(0, -47);
          ctx.fillText(arcText[i], 0, 0);
          ctx.restore();
        }
        ctx.font = `600 27px "Fraunces", serif`;
        ctx.fillText(String(d.getDate()), 0, -4);
        ctx.font = `9.5px "JetBrains Mono", monospace`;
        ctx.fillText(`${d.toLocaleDateString("en-US", { month: "short" })} ${d.getFullYear()}`.toUpperCase(), 0, 16);
        ctx.globalCompositeOperation = "destination-out";
        for (let i = 0; i < 260; i++) {
          const a = rand() * Math.PI * 2, r = rand() * 56;
          ctx.fillRect(Math.cos(a) * r, Math.sin(a) * r, 1 + rand() * 2.4, 1 + rand() * 1.6);
        }
      } else {
        const text = ((stamp && stamp.text) || "FILED").toUpperCase();
        ctx.translate(padX + 12, footY - 92);
        ctx.rotate(-0.07);
        ctx.lineWidth = 2.6;
        ctx.strokeRect(0, 0, 168, 62);
        ctx.lineWidth = 1.1;
        ctx.strokeRect(4, 4, 160, 54);
        ctx.fillStyle = stampInkHex;
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.font = `700 15px "JetBrains Mono", monospace`;
        ctx.fillText(text, 84, 27);
        ctx.font = `9.5px "JetBrains Mono", monospace`;
        ctx.fillText(dates.longLabel(entryKey).toUpperCase(), 84, 45);
        ctx.globalCompositeOperation = "destination-out";
        for (let i = 0; i < 200; i++) {
          ctx.fillRect(rand() * 168, rand() * 62, 1 + rand() * 2.4, 1 + rand() * 1.6);
        }
      }
      ctx.restore();
    }

    canvas.toBlob((blob) => {
      if (!blob) { toast.show("could not press that image"); return; }
      downloadBlob(blob, `blank-${entryKey}.png`);
      toast.show("page pressed as image");
    }, "image/png");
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

    segButtons("set-font", [
      { id: "worn", label: "Worn" },
      { id: "office", label: "Office" },
      { id: "elegant", label: "Elegant" },
      { id: "letterpress", label: "Letterpress" },
      { id: "hand", label: "Hand" },
    ], "font");
    segButtons("set-sig-font", [
      { id: "greatvibes", label: "Script" },
      { id: "caveat", label: "Hand" },
      { id: "imfell", label: "Classic" },
    ], "signatureFont");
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

    const sigInput = $("sig-name");
    if (sigInput) {
      sigInput.addEventListener("input", () => {
        settings.current.signatureName = sigInput.value.slice(0, 24);
        saveSettings();
        applySettings(settings.current);
        if (editor.currentKey) refreshSignature(editor.currentKey, storage.read(KEY_PREFIX + editor.currentKey), settings.current);
      });
    }
    const typeKeysSwitch = $("set-typekeys");
    if (typeKeysSwitch) {
      typeKeysSwitch.addEventListener("click", () => {
        updateSetting("typeKeys", !settings.current.typeKeys);
        if (views.current === "today") {
          editor.el.contentEditable = (settings.current.typeKeys && window.innerWidth <= 860) ? "false" : "true";
          machine.resetTracking();
          machine.schedule();
        }
      });
    }

    for (const s of SLIDERS) {
      const input = $(s.id);
      if (!input) continue;
      input.addEventListener("input", () => updateSetting(s.key, parseFloat(input.value)));
    }

    const duskSwitch = $("set-dusk");
    if (duskSwitch) duskSwitch.addEventListener("click", () => setDusk(!settings.current.dusk));
    buildTypeKeys();
  }

  /* On-screen typewriter keys (phones): the same engine path as
     physical typing — hammer, bell, crossings-out included — with
     the editor held read-only so the phone keyboard never appears. */
  let tkShift = 0, tkRepeat = null;
  function buildTypeKeys() {
    const box = $("type-keys");
    if (!box || box.childElementCount) return;
    const rows = [
      "1234567890".split(""),
      "qwertyuiop".split(""),
      "asdfghjkl".split(""),
    ];
    const mkBtn = (label, attrs, cls) => {
      const b = document.createElement("button");
      b.type = "button";
      if (cls) b.className = cls;
      b.innerHTML = label;
      for (const [k, v] of Object.entries(attrs || {})) b.dataset[k] = v;
      return b;
    };
    let shiftBtn = null;
    rows.forEach((row) => {
      const div = document.createElement("div");
      div.className = "tk-row";
      if (row === rows[1]) {
        shiftBtn = mkBtn("shift", { kind: "shift" }, "shift");
        shiftBtn.setAttribute("aria-label", "Shift");
        shiftBtn.setAttribute("aria-pressed", "false");
        div.appendChild(shiftBtn);
      }
      for (const ch of row) {
        const b = mkBtn(/^[a-z]$/.test(ch) ? ch.toUpperCase() : ch, { key: ch });
        b.setAttribute("aria-label", ch);
        div.appendChild(b);
      }
      box.appendChild(div);
    });
    const bottom = document.createElement("div");
    bottom.className = "tk-row";
    for (const ch of "zxcvbnm".split("")) {
      const b = mkBtn(ch.toUpperCase(), { key: ch });
      b.setAttribute("aria-label", ch);
      bottom.appendChild(b);
    }
    const back = mkBtn('<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21.5 6.5H9.2L3.8 12l5.4 5.5h12.3a.8.8 0 0 0 .8-.8V7.3a.8.8 0 0 0-.8-.8Z"/><path d="M12 9.5l5 5M17 9.5l-5 5"/></svg>', { kind: "back" }, "back");
    back.setAttribute("aria-label", "Backspace");
    bottom.appendChild(back);
    box.appendChild(bottom);
    const last = document.createElement("div");
    last.className = "tk-row";
    const comma = mkBtn(",", { key: "," }); comma.setAttribute("aria-label", "Comma");
    const space = mkBtn("space", { key: " " }, "space"); space.setAttribute("aria-label", "Space");
    const period = mkBtn(".", { key: "." }); period.setAttribute("aria-label", "Period");
    const ret = mkBtn('<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8.5 5L3.5 10l5 5"/><path d="M3.5 10H14a5 5 0 0 1 5 5v2.5"/></svg>', { kind: "return" }, "enter");
    ret.setAttribute("aria-label", "Carriage return");
    last.append(comma, space, period, ret);
    box.appendChild(last);

    const updateShift = () => {
      if (shiftBtn) { shiftBtn.classList.toggle("on", tkShift > 0); shiftBtn.setAttribute("aria-pressed", String(tkShift > 0)); }
    };
    const stopRepeat = () => {
      if (tkRepeat) { clearTimeout(tkRepeat.t); clearInterval(tkRepeat.i); tkRepeat = null; }
    };
    const pressBack = () => {
      editor.backspaceAtCaret();
      stopRepeat();
      tkRepeat = { t: setTimeout(() => { tkRepeat.i = setInterval(() => editor.backspaceAtCaret(), 75); }, 380), i: null };
    };
    box.addEventListener("pointerdown", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      e.preventDefault();
      if (b.dataset.kind === "shift") { tkShift = (tkShift + 1) % 3; updateShift(); return; }
      if (b.dataset.kind === "back") { pressBack(); return; }
      if (b.dataset.kind === "return") { editor.insertTextAtCaret("\n"); return; }
      const ch = b.dataset.key || "";
      const isLetter = /^[a-z]$/.test(ch);
      editor.insertTextAtCaret(isLetter && tkShift > 0 ? ch.toUpperCase() : ch);
      if (tkShift === 1 && isLetter) { tkShift = 0; updateShift(); }
    });
    window.addEventListener("pointerup", stopRepeat);
    window.addEventListener("pointercancel", stopRepeat);
  }

  function refreshStudio() {
    const s = settings.current;
    if (!s) return;
    refreshSeg("set-font", s.font);
    refreshSeg("set-ink", s.ink);
    refreshSeg("set-margin", s.margin);
    refreshSeg("set-sound-style", s.soundVoice);
    refreshSeg("set-corrections", s.corrections);
    refreshSeg("set-sig-font", s.signatureFont);
    const tkSwitch = $("set-typekeys");
    if (tkSwitch) tkSwitch.setAttribute("aria-checked", String(!!s.typeKeys));
    const sigInput = $("sig-name");
    if (sigInput && document.activeElement !== sigInput) sigInput.value = s.signatureName || "";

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
    if (e.inputType && e.inputType.indexOf("insert") === 0) machine._manualScroll = false;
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
  editor.el.addEventListener("pointerdown", (e) => {
    if (!settings.current.typeKeys) return;
    const pos = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
    if (pos && editor.el.contains(pos.startContainer)) {
      const r = document.createRange();
      r.setStart(pos.startContainer, pos.startOffset);
      r.collapse(true);
      const sel = window.getSelection();
      sel.removeAllRanges(); sel.addRange(r);
      machine._pointerJump = true;
      machine.schedule();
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
    machine.scrollEl.addEventListener("wheel", () => { machine.lastUserScroll = Date.now(); machine._manualScroll = true; }, { passive: true });
    machine.scrollEl.addEventListener("touchmove", () => { machine.lastUserScroll = Date.now(); machine._manualScroll = true; }, { passive: true });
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

  /* Capsule gestures: hold for dusk, drag to scrub the caret through
     the line, flick left at a line start for a carriage return. */
  let lpTimer = null, lpAt = 0, drag = null, dragMovedAt = 0;
  if (machine.capsule) {
    const startScrub = (clientX) => {
      const seg = machine.caretSegment();
      const rect = machine.scrollEl.getBoundingClientRect();
      const kids = editor.el.childNodes;
      const segLen = (kids[seg.index] && kids[seg.index].textContent || "").length;
      drag.startContentX = clientX - rect.left + machine.scrollEl.scrollLeft;
      drag.startAbs = seg.abs;
      drag.segStartAbs = seg.abs - seg.local;
      drag.segEndAbs = drag.segStartAbs + segLen;
      drag.startLocal = seg.local;
      drag.charW = null;
      const p0 = machine.updateCaret(false, false);
      if (p0) {
        const p1 = machine.mirrorMeasure(seg.abs + 1);
        drag.charW = Math.max(4, Math.abs(p1.x - p0.x) || 10);
      }
    };
    const scrubTo = (clientX) => {
      const rect = machine.scrollEl.getBoundingClientRect();
      const contentX = clientX - rect.left + machine.scrollEl.scrollLeft;
      if (!drag.charW) startScrub(clientX);
      const target = Math.min(drag.segEndAbs, Math.max(drag.segStartAbs,
        drag.startAbs + Math.round((contentX - drag.startContentX) / drag.charW)));
      if (target !== drag.lastAbs) {
        drag.lastAbs = target;
        editor.setCaretAbs(target);
        machine.hammerStrike();
        if (window.Sound) Sound.play("tick");
      }
    };
    const leverReturn = () => {
      if (settings.current.typeKeys) { editor.insertTextAtCaret("\n"); return; }
      editor.el.focus();
      try {
        document.execCommand("defaultParagraphSeparator", false, "p");
        document.execCommand("insertParagraph", false);
      } catch { document.execCommand("insertLineBreak"); }
    };
    machine.capsule.addEventListener("pointerdown", (e) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      try { machine.capsule.setPointerCapture(e.pointerId); } catch {}
      drag = { id: e.pointerId, startX: e.clientX, moved: false, returned: false, lastAbs: null, raf: 0, lastClientX: e.clientX };
      clearTimeout(lpTimer);
      lpTimer = setTimeout(() => {
        if (drag && !drag.moved) { lpAt = Date.now(); setDusk(!settings.current.dusk); drag = null; }
      }, 480);
    });
    machine.capsule.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.lastClientX = e.clientX;
      if (!drag.moved && Math.abs(e.clientX - drag.startX) > 8) {
        drag.moved = true;
        clearTimeout(lpTimer);
        machine.capsule.classList.add("dragging");
        machine._dragging = true;
        startScrub(e.clientX);
      }
      if (!drag.moved) return;
      if (drag.startLocal === 0 && drag.startX - e.clientX > 70 && !drag.returned) {
        drag.returned = true;
        leverReturn();
        return;
      }
      if (!drag.raf) {
        drag.raf = requestAnimationFrame(() => { drag.raf = 0; if (drag) scrubTo(drag.lastClientX); });
      }
    });
    const endDrag = (e) => {
      if (!drag || (e && e.pointerId !== drag.id)) return;
      clearTimeout(lpTimer); lpTimer = null;
      if (drag.moved) dragMovedAt = Date.now();
      drag = null;
      machine.capsule.classList.remove("dragging");
      machine._dragging = false;
      machine.schedule();
    };
    machine.capsule.addEventListener("pointerup", endDrag);
    machine.capsule.addEventListener("pointercancel", endDrag);
    machine.capsule.addEventListener("click", () => {
      if (Date.now() - lpAt < 600) return;
      if (Date.now() - dragMovedAt < 300) return;
      if (views.current === "today") editor.focusAtEnd();
    });
  }

  closeDay.el.addEventListener("click", () => closeDay.trigger());

  const discardBtn = $("discard-day");
  if (discardBtn) discardBtn.addEventListener("click", () => editor.discardToday());

  const todayDividerBtn = $("today-divider-btn"), todayDividerMenu = $("today-divider-menu");
  if (todayDividerBtn && todayDividerMenu) {
    todayDividerBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      const opening = todayDividerMenu.hidden;
      todayDividerMenu.hidden = !opening;
      todayDividerBtn.setAttribute("aria-expanded", String(opening));
    });
    todayDividerMenu.addEventListener("click", (e) => {
      const opt = e.target.closest(".menu-opt");
      if (!opt) return;
      editor.dividerId = opt.dataset.dividerId || null;
      populateTodayDivider();
      closeDividerMenu();
      editor.saveNow();
      const d = editor.dividerId ? dividerById(editor.dividerId) : null;
      toast.show(d ? `filed in ${d.name}` : "out of the box, for now");
    });
    document.addEventListener("pointerdown", (e) => {
      if (!todayDividerMenu.hidden && !e.target.closest("#today-divider-wrap")) closeDividerMenu();
    });
  }

  const imageBtn = $("image-btn");
  if (imageBtn) imageBtn.addEventListener("click", () => exportPageImage(dates.todayKey()));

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
  wireStampPrompt();
  document.querySelectorAll("#print-size-seg button").forEach((b) => {
    b.addEventListener("click", () => {
      printSize = b.dataset.size || "A4";
      document.querySelectorAll("#print-size-seg button").forEach((x) => x.setAttribute("aria-checked", String(x === b)));
    });
  });
  {
    const ok = $("confirm-ok"), cancel = $("confirm-cancel"), bd = $("confirm-backdrop");
    if (ok) ok.addEventListener("click", () => settleConfirm(true));
    if (cancel) cancel.addEventListener("click", () => settleConfirm(false));
    if (bd) bd.addEventListener("click", () => settleConfirm(false));
  }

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
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => machine.schedule()).catch(() => {});
  }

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
