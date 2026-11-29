/* ==========================================================================
   Machine Deck · engine (prototype 0.1, 29 Nov 2026)

   Native scroll does the moving; this file only keeps score:
   - which card is active, which are covered, which is coming (data-state),
     and how deep each covered card sits (--depth), from scrollY alone;
   - entrances play once a card is reached (data-in), ambient motion only
     while its card is active, and a visitor can switch motion off;
   - a card whose content can't fit its scene grows and sticks by its
     bottom edge, so nothing is ever out of reach (zoom, large text);
   - focus never hides under another card: focusing inside a covered card
     brings that card back to the top;
   - the URL follows the active card (#nails), sheets are real history
     entries (#menu-nails), so links, sharing and Back all work;
   - the bar's index, the dock's action and the sheets' photo transition.
   It reads layout only on resize; scrolling only does arithmetic.
   ========================================================================== */
(() => {
  "use strict";

  const doc = document.documentElement;
  const deck = document.querySelector("[data-deck]");
  if (!deck) return;

  const cards = [...deck.querySelectorAll(":scope > .card")];
  const n = cards.length;
  if (!n) return;

  const reduceMQ = matchMedia("(prefers-reduced-motion: reduce)");
  const store = {
    get(k) { try { return localStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  const emit = (type, detail) => document.dispatchEvent(new CustomEvent(type, { detail }));
  const pad = (v) => String(v).padStart(2, "0");

  // a zero-height mark before each card holds its natural place in the page
  const marks = cards.map((card, i) => {
    card.style.setProperty("--i", i);
    const mark = document.createElement("i");
    mark.className = "deck-mark";
    mark.setAttribute("aria-hidden", "true");
    card.before(mark);
    return mark;
  });
  doc.style.setProperty("--n", n);

  let sticky = true;
  let enter = new Array(n).fill(0);   // scrollY at which each card reaches its place
  let active = -1;
  let raf = 0;
  let urlReady = false;
  let openSheetId = null;
  const lastDepth = new Array(n).fill(-1);

  /* ---------- motion preference ---------- */
  const readMotion = () => {
    const saved = store.get("deck-motion");
    return saved ? saved === "on" : !reduceMQ.matches;
  };
  let motionOn = readMotion();
  function applyMotion() {
    doc.classList.toggle("motion-off", !motionOn);
    if (!motionOn) cards.forEach((c) => c.setAttribute("data-in", ""));
    document.querySelectorAll("[data-motion-toggle]").forEach((b) => {
      b.setAttribute("aria-pressed", String(motionOn));
      const label = b.querySelector("[data-motion-label]");
      if (label) label.textContent = motionOn ? "On" : "Off";
    });
    playMedia();
    emit("deck:motion", { on: motionOn });
  }
  document.querySelectorAll("[data-motion-toggle]").forEach((b) =>
    b.addEventListener("click", () => {
      motionOn = !motionOn;
      store.set("deck-motion", motionOn ? "on" : "off");
      applyMotion();
    }),
  );
  reduceMQ.addEventListener?.("change", () => {
    if (!store.get("deck-motion")) { motionOn = !reduceMQ.matches; applyMotion(); }
  });

  /* ---------- measuring (on load, resize and font swaps only) ---------- */
  function dockSpace() {
    const dock = document.querySelector(".dock");
    if (!dock || getComputedStyle(dock).display === "none") return 18;
    return innerHeight - dock.getBoundingClientRect().top + 10;
  }

  function measure() {
    sticky = getComputedStyle(cards[0]).position === "sticky";
    const vh = innerHeight;
    const bottom = dockSpace();
    cards.forEach((card) => {
      card.classList.remove("is-flow");
      card.style.removeProperty("top");
      if (!sticky) return;
      const scene = card.querySelector(".scene");
      if (scene && scene.offsetHeight > card.clientHeight + 2) {
        const base = parseFloat(getComputedStyle(card).top) || 0;
        card.classList.add("is-flow");
        // tall card: scroll through all of it, then stick by its bottom edge
        card.style.top = Math.min(base, vh - bottom - card.offsetHeight) + "px";
      }
    });
    const y = scrollY;
    enter = cards.map((card, i) => {
      const natural = marks[i].getBoundingClientRect().top + y;
      const top = sticky ? parseFloat(getComputedStyle(card).top) || 0 : 0;
      return Math.max(0, natural - top);
    });
    update(true);
  }

  /* ---------- scroll: arithmetic only ---------- */
  function position(y) {
    if (y <= enter[0]) return 0;
    let k = 0;
    while (k < n - 1 && y >= enter[k + 1]) k++;
    if (k >= n - 1) return n - 1;
    return k + Math.min(1, (y - enter[k]) / Math.max(1, enter[k + 1] - enter[k]));
  }

  function update(force = false) {
    raf = 0;
    const f = position(scrollY);
    for (let i = 0; i < n; i++) {
      const d = Math.round(Math.max(0, Math.min(4, f - i)) * 1000) / 1000;
      if (d !== lastDepth[i]) {
        lastDepth[i] = d;
        cards[i].style.setProperty("--depth", d);
      }
    }
    // a card's entrance starts as it slides in, not once it has landed
    const reached = Math.min(n - 1, Math.floor(f + 0.8));
    for (let i = 0; i <= reached; i++) if (!cards[i].hasAttribute("data-in")) cards[i].setAttribute("data-in", "");
    const a = Math.min(n - 1, Math.floor(f + 0.45));
    if (a !== active || force) setActive(a);
  }

  addEventListener("scroll", () => { if (!raf) raf = requestAnimationFrame(() => update()); }, { passive: true });

  let resizeTimer = 0;
  addEventListener("resize", () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(measure, 120);
  });
  document.fonts?.ready.then(measure);

  /* ---------- the active card ---------- */
  const idxN = document.querySelector("[data-idx-n]");
  const idxL = document.querySelector("[data-idx-l]");
  const idxSw = document.querySelector("[data-idx-sw]");
  const dockMain = document.querySelector("[data-dock-main]");
  const dockLabel = document.querySelector("[data-dock-label]");
  const defaultCta = dockMain ? { label: dockLabel?.textContent ?? "", href: dockMain.getAttribute("href") } : null;

  /* ---------- video: one decoder at a time ----------
     A scene's video is a layer over its photograph, which is the poster and
     the fallback. Only the active card plays; the next one fetches its first
     frames; the one just covered keeps its file (scrolling back is instant);
     every other card gives its file back, so a phone decodes one video and
     holds at most three. No video at all with motion off or on Save-Data / 2G;
     paused while a panel is open or the tab is hidden. data-src-sm / data-src-lg pick the
     file (and so the crop) for narrow and wide screens. */
  const wideMQ = matchMedia("(min-width: 900px)");
  const conn = navigator.connection;
  const lowData = () => !!(conn && (conn.saveData || /(^|-)2g$/.test(conn.effectiveType || "")));
  const videos = cards.map((card) => [...card.querySelectorAll("video[data-src-sm], video[data-src-lg]")]);
  videos.flat().forEach((v) => {
    v.muted = true;
    v.loop = true;
    v.playsInline = true;
    v.preload = "none";
    v.disablePictureInPicture = true;
    v.setAttribute("aria-hidden", "true");
    v.setAttribute("tabindex", "-1");
    v.addEventListener("playing", () => v.classList.add("is-playing"));
    v.addEventListener("error", () => { v.classList.remove("is-playing"); v.dataset.failed = "1"; });
  });
  // each data-src-* lists files best first ("x.av1.webm x.mp4"): the first this browser can decode wins
  const TYPES = [
    [/\.av1\.webm$/i, 'video/webm; codecs="av01.0.08M.08"'],
    [/\.vp9\.webm$/i, 'video/webm; codecs="vp9"'],
    [/\.webm$/i, "video/webm"],
    [/\.mp4$/i, 'video/mp4; codecs="avc1.640028"'],
  ];
  const tester = document.createElement("video");
  const decodable = (url) => {
    const type = TYPES.find(([re]) => re.test(url));
    return !type || tester.canPlayType(type[1]) !== "";
  };
  const pick = (list) => (list || "").split(/\s+/).filter(Boolean).find(decodable);
  const fileFor = (v) => pick(wideMQ.matches ? v.dataset.srcLg : v.dataset.srcSm) || pick(v.dataset.srcLg) || pick(v.dataset.srcSm);
  function load(v, preload) {
    const src = fileFor(v);
    if (!src || v.dataset.failed) return false;
    if (v.getAttribute("src") !== src) { v.classList.remove("is-playing"); v.src = src; }
    v.preload = preload;
    return true;
  }
  function unload(v) {
    if (!v.getAttribute("src")) return;
    v.pause();
    v.classList.remove("is-playing");
    v.removeAttribute("src");
    v.load();
  }
  function playMedia() {
    const wanted = motionOn && !lowData();   // no: nothing is kept at all
    const allowed = wanted && !document.hidden && !doc.classList.contains("panel-open");  // no: pause, keep the file
    videos.forEach((list, i) =>
      list.forEach((v) => {
        const d = i - active;
        if (!wanted) unload(v);
        else if (allowed && d === 0) { if (load(v, "auto")) v.play().catch(() => {}); }
        else if (allowed && d === 1) { v.pause(); load(v, "metadata"); }
        else if (d === 0 || d === -1 || (d === 1 && v.getAttribute("src"))) v.pause();
        else unload(v);
      }),
    );
  }
  document.addEventListener("visibilitychange", playMedia);
  wideMQ.addEventListener?.("change", playMedia);
  new MutationObserver(playMedia).observe(doc, { attributes: true, attributeFilter: ["class"] });

  function setActive(a) {
    const changed = a !== active;
    active = a;
    cards.forEach((card, i) => {
      card.dataset.state = i === a ? "active" : i < a ? (a - i > 2 ? "buried" : "covered") : "upcoming";
    });
    const card = cards[a];
    if (idxN) idxN.textContent = `${pad(a + 1)}/${pad(n)}`;
    if (idxL) idxL.textContent = card.dataset.label || "";
    if (idxSw) idxSw.style.setProperty("--sw", getComputedStyle(card).getPropertyValue("--c-bg").trim());
    if (dockMain && defaultCta) {
      const label = card.dataset.cta || defaultCta.label;
      const href = card.dataset.ctaHref || defaultCta.href;
      if (dockLabel && dockLabel.textContent !== label) {
        dockMain.classList.remove("is-swapping");
        void dockMain.offsetWidth;
        dockMain.classList.add("is-swapping");
        dockLabel.textContent = label;
      }
      dockMain.setAttribute("href", href);
    }
    document.querySelectorAll("[data-goto]").forEach((link) => {
      if (link.dataset.goto === card.id) link.setAttribute("aria-current", "true");
      else link.removeAttribute("aria-current");
    });
    playMedia();
    if (urlReady && !openSheetId && changed) {
      const want = a === 0 ? "" : "#" + card.id;
      if (location.hash !== want) history.replaceState(history.state, "", want || location.pathname + location.search);
    }
    if (changed) emit("deck:change", { index: a, id: card.id, card });
  }

  function scrollToCard(i, smooth) {
    const top = i <= 0 ? 0 : Math.ceil(enter[i]) + 1;
    window.scrollTo({ top, behavior: smooth && motionOn ? "smooth" : "auto" });
  }

  /* ---------- focus never hides under a card ---------- */
  deck.addEventListener("focusin", (e) => {
    const card = e.target.closest(".card");
    if (!card || card.classList.contains("is-flow")) return;
    const i = cards.indexOf(card);
    if (i > -1 && i < active) scrollToCard(i, false);
  });

  /* ---------- the index ---------- */
  const index = document.getElementById("index");
  function closePanel(dlg, after) {
    if (!dlg?.open) return;
    if (!motionOn) { dlg.close(); after?.(); return; }
    dlg.classList.add("is-closing");
    setTimeout(() => {
      dlg.classList.remove("is-closing");
      dlg.close();
      after?.();
    }, 300);
  }
  if (index) {
    document.querySelectorAll("[data-index-open]").forEach((b) =>
      b.addEventListener("click", (e) => {
        e.preventDefault();
        index.showModal();
        doc.classList.add("panel-open");
        b.setAttribute("aria-expanded", "true");
      }),
    );
    index.addEventListener("close", () => {
      doc.classList.remove("panel-open");
      document.querySelectorAll("[data-index-open]").forEach((b) => b.setAttribute("aria-expanded", "false"));
    });
    index.addEventListener("cancel", (e) => { e.preventDefault(); closePanel(index); });
    index.addEventListener("click", (e) => { if (e.target === index) closePanel(index); });
    index.querySelectorAll("[data-panel-close]").forEach((b) => b.addEventListener("click", () => closePanel(index)));
    index.querySelectorAll("[data-goto]").forEach((link) =>
      link.addEventListener("click", (e) => {
        e.preventDefault();
        const i = cards.findIndex((c) => c.id === link.dataset.goto);
        if (i < 0) return;
        index.close();
        history.pushState(null, "", i === 0 ? location.pathname + location.search : "#" + cards[i].id);
        scrollToCard(i, true);
        requestAnimationFrame(() => cards[i].querySelector("h1, h2")?.focus({ preventScroll: true }));
      }),
    );
  }

  /* ---------- sheets: a card opens into its full menu ---------- */
  const sheets = new Map([...document.querySelectorAll("dialog.sheet")].map((d) => [d.dataset.sheetId, d]));
  const cardForSheet = (id) => cards.find((c) => c.querySelector(`[data-sheet="${id}"]`));

  function morph(from, to, change) {
    if (!document.startViewTransition || !motionOn || !from || !to) { change(); return; }
    from.style.viewTransitionName = "deck-photo";
    let t;
    try {
      t = document.startViewTransition(() => {
        from.style.viewTransitionName = "";
        to.style.viewTransitionName = "deck-photo";
        change();
      });
    } catch {
      from.style.viewTransitionName = "";
      change();
      return;
    }
    // a transition can be skipped (hidden tab, a second click): the change still happens
    t.ready.catch(() => {});
    t.finished.catch(() => {}).finally(() => { to.style.viewTransitionName = ""; });
  }

  let opener = null;
  function openSheet(id, { push = true, target = "", from: source = null } = {}) {
    const dlg = sheets.get(id);
    if (!dlg || dlg.open) return;
    if (push) history.pushState({ sheet: id }, "", "#menu-" + id);
    openSheetId = id;
    opener = source;
    const card = cardForSheet(id);
    const from = card?.querySelector("[data-vt]");
    const to = dlg.querySelector("[data-vt-target]");
    // the sheet's photo is the one already on screen, so nothing loads mid-transition
    const shown = from?.querySelector("img")?.currentSrc;
    const sheetImg = to?.querySelector("img");
    if (sheetImg && !sheetImg.getAttribute("src")) sheetImg.src = shown || sheetImg.dataset.src || "";
    morph(from, to, () => {
      dlg.showModal();
      doc.classList.add("panel-open");
      const inner = dlg.querySelector(".panel-inner");
      inner?.scrollTo(0, 0);
      // opened from one item of a list (a row of the nail menu): land on that part of the sheet
      const part = target && dlg.querySelector(target);
      if (inner && part) inner.scrollTop = part.getBoundingClientRect().top - inner.getBoundingClientRect().top - 64;
    });
  }

  function closeSheet() {
    if (!openSheetId) return;
    const id = openSheetId;
    const dlg = sheets.get(id);
    const card = cardForSheet(id);
    openSheetId = null;
    const back = opener?.isConnected ? opener : card?.querySelector(`[data-sheet="${id}"]`);
    opener = null;
    const done = () => { doc.classList.remove("panel-open"); back?.focus({ preventScroll: true }); };
    if (document.startViewTransition && motionOn) {
      morph(dlg.querySelector("[data-vt-target]"), card?.querySelector("[data-vt]"), () => { dlg.close(); done(); });
    } else closePanel(dlg, done);
  }

  // the close button and Escape go Back, so the history stays honest
  const requestClose = () => {
    if (history.state?.sheet) history.back();
    else {
      const card = cardForSheet(openSheetId);
      closeSheet();
      history.replaceState(null, "", card ? "#" + card.id : location.pathname);
    }
  };
  sheets.forEach((dlg) => {
    dlg.addEventListener("cancel", (e) => { e.preventDefault(); requestClose(); });
    dlg.addEventListener("click", (e) => { if (e.target === dlg) requestClose(); });
    dlg.querySelectorAll("[data-panel-close]").forEach((b) => b.addEventListener("click", requestClose));
    dlg.querySelectorAll("a[href^='#']").forEach((a) =>
      a.addEventListener("click", (e) => {
        const target = dlg.querySelector(a.getAttribute("href"));
        if (!target) return;
        e.preventDefault();
        target.scrollIntoView({ behavior: motionOn ? "smooth" : "auto", block: "start" });
      }),
    );
  });
  document.querySelectorAll("[data-sheet]").forEach((b) =>
    b.addEventListener("click", (e) => {
      e.preventDefault();
      openSheet(b.dataset.sheet, { target: b.dataset.sheetTarget || "", from: b });
    }),
  );

  addEventListener("popstate", () => {
    const h = decodeURIComponent(location.hash.slice(1));
    if (h.startsWith("menu-")) {
      const id = h.slice(5);
      if (openSheetId !== id) openSheet(id, { push: false });
      return;
    }
    if (openSheetId) { closeSheet(); return; }
    const i = h ? cards.findIndex((c) => c.id === h) : 0;
    if (i > -1 && i !== active) scrollToCard(i, true);
  });

  /* ---------- start ---------- */
  const startHash = decodeURIComponent(location.hash.slice(1));
  doc.classList.add("deck-ready");
  applyMotion();
  measure();
  if (startHash.startsWith("menu-")) {
    const id = startHash.slice(5);
    const card = cardForSheet(id);
    history.replaceState(null, "", card ? "#" + card.id : location.pathname);
    if (card) scrollToCard(cards.indexOf(card), false);
    history.pushState({ sheet: id }, "", "#menu-" + id);
    openSheet(id, { push: false });
  } else if (startHash) {
    const i = cards.findIndex((c) => c.id === startHash);
    if (i > 0) scrollToCard(i, false);
  }
  requestAnimationFrame(() => { update(true); urlReady = true; });

  window.MachineDeck = { cards, get active() { return active; }, scrollToCard, openSheet, measure };
})();
