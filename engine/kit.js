/* ==========================================================================
   Machine Deck · kit (prototype 0.2, 29 Nov 2026)

   Behaviour for the components in engine/kit.css. Every part that moves on
   its own registers with the lifecycle below: it starts when its card
   becomes the active one and stops when it is covered, when the tab is
   hidden or when the visitor switches motion off. Entrances run once, the
   first time their card is reached. Everything here also works, still,
   without motion: the content is the same, nothing waits for an animation.
   Exposed as window.MachineKit for the site's own code.
   ========================================================================== */
(() => {
  "use strict";

  const doc = document.documentElement;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const motionOn = () => !doc.classList.contains("motion-off");
  const cardOf = (el) => el.closest(".card");
  const live = (el) => {
    const card = cardOf(el);
    return (!card || card.dataset.state === "active") && motionOn() && !document.hidden;
  };

  /* ---------- lifecycle ---------- */
  const parts = [];
  function register(el, start, stop) {
    const part = { el, start, stop, on: false };
    parts.push(part);
    return part;
  }
  function sync() {
    parts.forEach((p) => {
      const want = live(p.el);
      if (want && !p.on) { p.on = true; p.start(); }
      else if (!want && p.on) { p.on = false; p.stop(); }
    });
  }
  document.addEventListener("deck:change", sync);
  document.addEventListener("deck:motion", sync);
  document.addEventListener("visibilitychange", sync);

  function onEnter(el, fn) {
    const card = cardOf(el);
    if (!card || card.hasAttribute("data-in")) { fn(); return; }
    new MutationObserver((_, mo) => {
      if (card.hasAttribute("data-in")) { mo.disconnect(); fn(); }
    }).observe(card, { attributes: true, attributeFilter: ["data-in"] });
  }

  const textNodes = (root) => {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const out = [];
    while (walker.nextNode()) if (!walker.currentNode.parentElement.closest(".sr-only")) out.push(walker.currentNode);
    return out;
  };

  /* ---------- masked heading: each word in its own little window ---------- */
  document.querySelectorAll("[data-mask]").forEach((root) => {
    let w = 0;
    textNodes(root).forEach((node) => {
      const frag = document.createDocumentFragment();
      node.textContent.split(/(\s+)/).forEach((tok) => {
        if (!tok) return;
        if (/^\s+$/.test(tok)) { frag.append(tok); return; }
        const outer = document.createElement("span");
        outer.className = "mw";
        const inner = document.createElement("span");
        inner.className = "mw-i";
        inner.style.setProperty("--w", w++);
        inner.textContent = tok;
        outer.append(inner);
        frag.append(outer);
      });
      node.replaceWith(frag);
    });
    root.classList.add("is-split");
  });

  /* ---------- roll buttons ---------- */
  document.querySelectorAll("[data-roll] .roll-t").forEach((label) => {
    const text = label.textContent.trim();
    label.textContent = "";
    label.setAttribute("aria-hidden", "true");
    [...text].forEach((ch, i) => {
      const s = document.createElement("span");
      s.textContent = ch;
      s.style.setProperty("--i", i);
      label.append(s);
    });
    const sr = document.createElement("span");
    sr.className = "sr-only";
    sr.textContent = text;
    label.after(sr);
  });

  /* ---------- magnet (mouse only) ---------- */
  if (fine) {
    document.querySelectorAll("[data-magnet]").forEach((el) => {
      el.addEventListener("pointermove", (e) => {
        if (!motionOn()) return;
        const r = el.getBoundingClientRect();
        el.style.setProperty("--mx", `${((e.clientX - r.left) / r.width - 0.5) * 12}px`);
        el.style.setProperty("--my", `${((e.clientY - r.top) / r.height - 0.5) * 10}px`);
      });
      el.addEventListener("pointerleave", () => {
        el.style.removeProperty("--mx");
        el.style.removeProperty("--my");
      });
    });
  }

  /* ---------- rotating word ---------- */
  document.querySelectorAll("[data-rotate]").forEach((el) => {
    const words = el.dataset.rotate.split("|");
    let k = 0;
    let timer = 0;
    el.classList.add("rot");
    el.textContent = "";
    const box = document.createElement("span");
    box.className = "rot-box";
    el.append(box);
    const word = (text, entering) => {
      const w = document.createElement("span");
      w.className = "rot-w" + (entering ? " is-in" : "");
      [...text].forEach((ch, i) => {
        const s = document.createElement("span");
        s.textContent = ch;
        s.style.setProperty("--i", i);
        w.append(s);
      });
      return w;
    };
    let current = word(words[0], false);
    box.append(current);
    const fit = () => { el.style.width = `${current.offsetWidth}px`; };
    requestAnimationFrame(fit);
    document.fonts?.ready.then(fit);
    addEventListener("resize", fit);
    const step = () => {
      k = (k + 1) % words.length;
      const next = word(words[k], true);
      const old = current;
      old.classList.add("is-out");
      box.append(next);
      current = next;
      fit();
      setTimeout(() => old.remove(), 900);
    };
    register(el, () => { timer = setInterval(step, 2400); }, () => clearInterval(timer));
  });

  /* ---------- marquees, which speed up with the scroll ---------- */
  const tracks = [];
  document.querySelectorAll("[data-marquee]").forEach((el) => {
    const track = el.querySelector(".mq-track");
    if (!track) return;
    const unit = track.innerHTML;
    let guard = 0;
    while (track.scrollWidth < el.clientWidth * 1.2 && guard++ < 12) track.insertAdjacentHTML("beforeend", unit);
    track.innerHTML += track.innerHTML;
    tracks.push(track);
    register(el, () => { track.style.animationPlayState = "running"; }, () => { track.style.animationPlayState = "paused"; });
  });
  let lastY = scrollY;
  let lastT = performance.now();
  let boost = 0;
  let boostRaf = 0;
  const decay = () => {
    boostRaf = 0;
    boost *= 0.9;
    tracks.forEach((t) => t.getAnimations().forEach((a) => { a.playbackRate = 1 + boost; }));
    if (boost > 0.02) boostRaf = requestAnimationFrame(decay);
  };
  addEventListener("scroll", () => {
    const t = performance.now();
    const v = Math.abs(scrollY - lastY) / Math.max(1, t - lastT);
    lastY = scrollY;
    lastT = t;
    if (!motionOn()) return;
    boost = Math.min(5, Math.max(boost, v * 2.5));
    if (!boostRaf) boostRaf = requestAnimationFrame(decay);
  }, { passive: true });

  /* ---------- flowing menu ---------- */
  document.querySelectorAll("[data-flow]").forEach((list) => {
    const rows = [...list.querySelectorAll(".flow-row")];
    const every = Number(list.dataset.interval) || 3200;
    let k = 0;
    let timer = 0;
    let manual = false;
    list.style.setProperty("--every", `${every}ms`);
    rows.forEach((row) => {
      const t = row.querySelector(".flow-track");
      if (t) t.innerHTML += t.innerHTML;
    });
    const set = (i) => {
      k = i;
      rows.forEach((r, j) => r.classList.toggle("is-on", j === i));
    };
    const stop = () => { clearInterval(timer); timer = 0; list.classList.remove("is-auto"); };
    const start = () => {
      if (manual) return;
      stop();
      list.classList.add("is-auto");
      set(k);
      timer = setInterval(() => set((k + 1) % rows.length), every);
    };
    const take = (i) => { manual = true; stop(); set(i); };
    rows.forEach((row, i) => {
      if (fine) row.addEventListener("pointerenter", () => take(i));
      row.addEventListener("focus", () => take(i));
    });
    set(0);
    register(list, start, stop);
  });

  /* ---------- pill nav (tabs) ---------- */
  document.querySelectorAll("[data-seg]").forEach((seg) => {
    const tabs = [...seg.querySelectorAll('[role="tab"]')];
    const panels = tabs.map((t) => document.getElementById(t.getAttribute("aria-controls")));
    const pill = seg.querySelector(".seg-pill");
    const every = Number(seg.dataset.interval) || 3600;
    let k = 0;
    let timer = 0;
    let manual = false;
    const place = () => {
      const t = tabs[k];
      if (!pill || !t.offsetWidth) return;
      pill.style.width = `${t.offsetWidth}px`;
      pill.style.transform = `translateX(${t.offsetLeft}px)`;
    };
    const set = (i, focus = false) => {
      k = i;
      tabs.forEach((t, j) => {
        const on = j === i;
        t.setAttribute("aria-selected", String(on));
        t.tabIndex = on ? 0 : -1;
        panels[j]?.classList.toggle("is-on", on);
      });
      place();
      if (focus) tabs[i].focus();
    };
    const stop = () => clearInterval(timer);
    const start = () => { if (!manual) { stop(); timer = setInterval(() => set((k + 1) % tabs.length), every); } };
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => { manual = true; stop(); set(i); });
      t.addEventListener("keydown", (e) => {
        const d = { ArrowRight: 1, ArrowLeft: -1, Home: -k, End: tabs.length - 1 - k }[e.key];
        if (d === undefined) return;
        e.preventDefault();
        manual = true;
        stop();
        set((k + d + tabs.length) % tabs.length, true);
      });
    });
    set(0);
    addEventListener("resize", place);
    document.fonts?.ready.then(place);
    new ResizeObserver(place).observe(seg);
    register(seg, start, stop);
  });

  /* ---------- curved loop along an arch ---------- */
  const SVG = "http://www.w3.org/2000/svg";
  document.querySelectorAll("[data-curve]").forEach((wrap) => {
    const fig = wrap.querySelector("figure");
    const svg = wrap.querySelector("svg.curve");
    const path = svg?.querySelector("path");
    const tp = svg?.querySelector("textPath");
    if (!fig || !svg || !path || !tp) return;
    const phrase = wrap.dataset.curve;
    const gap = 15;
    let anim = null;
    const build = () => {
      const w = fig.offsetWidth;
      const h = fig.offsetHeight;
      if (!w || !h) return;
      const r = w / 2 + gap;
      const top = Math.min(w / 2, h);
      svg.setAttribute("viewBox", `${-gap} ${-gap} ${w + gap * 2} ${h + gap}`);
      Object.assign(svg.style, { left: `${fig.offsetLeft - gap}px`, top: `${fig.offsetTop - gap}px`, width: `${w + gap * 2}px`, height: `${h + gap}px` });
      path.setAttribute("d", `M ${-gap} ${h} L ${-gap} ${top} A ${r} ${r} 0 0 1 ${w + gap} ${top} L ${w + gap} ${h}`);
      let unit = phrase;
      tp.textContent = unit;
      const length = path.getTotalLength();
      let guard = 0;
      while (tp.getComputedTextLength() < length && guard++ < 40) { unit += phrase; tp.textContent = unit; }
      const u = tp.getComputedTextLength();
      tp.textContent = unit + unit;
      anim?.remove();
      anim = document.createElementNS(SVG, "animate");
      anim.setAttribute("attributeName", "startOffset");
      anim.setAttribute("from", "0");
      anim.setAttribute("to", String(-u));
      anim.setAttribute("dur", `${(u / 24).toFixed(1)}s`);
      anim.setAttribute("repeatCount", "indefinite");
      tp.append(anim);
      if (!live(wrap)) svg.pauseAnimations();
    };
    build();
    document.fonts?.ready.then(build);
    new ResizeObserver(build).observe(fig);
    svg.pauseAnimations();
    register(wrap, () => svg.unpauseAnimations(), () => svg.pauseAnimations());
  });

  /* ---------- rotations that only turn on the active card (seals) ---------- */
  document.querySelectorAll("[data-spin]").forEach((el) => {
    register(el, () => { el.style.animationPlayState = "running"; }, () => { el.style.animationPlayState = "paused"; });
    el.style.animationPlayState = "paused";
  });

  /* ---------- count up, once, when the card is reached ---------- */
  document.querySelectorAll("[data-count]").forEach((el) => {
    const to = parseFloat(el.dataset.count);
    const dec = Number(el.dataset.decimals || 0);
    const card = cardOf(el);
    if (card && !card.hasAttribute("data-in") && motionOn()) el.textContent = (0).toFixed(dec);
    onEnter(el, () => {
      if (!motionOn()) { el.textContent = to.toFixed(dec); return; }
      const t0 = performance.now();
      const dur = 1600;
      const frame = (t) => {
        const p = Math.min(1, (t - t0) / dur);
        el.textContent = (to * (1 - Math.pow(1 - p, 4))).toFixed(dec);
        if (p < 1) requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  });

  /* ---------- decrypted text, once, when the card is reached ---------- */
  document.querySelectorAll("[data-scramble]").forEach((el) => {
    onEnter(el, () => {
      if (!motionOn()) return;
      const nodes = textNodes(el);
      const finals = nodes.map((n) => n.textContent);
      const pool = "abcdefghijklmnopqrstuvwxyzéàç";
      const t0 = performance.now();
      const dur = 1200;
      const frame = (t) => {
        const p = (t - t0) / dur;
        nodes.forEach((n, j) => {
          const s = finals[j];
          let out = "";
          for (let i = 0; i < s.length; i++) {
            const settle = 0.25 + (i / Math.max(1, s.length)) * 0.7;
            out += p >= settle || /[\s.,]/.test(s[i]) ? s[i] : pool[(Math.random() * pool.length) | 0];
          }
          n.textContent = out;
        });
        if (p < 1) requestAnimationFrame(frame);
        else nodes.forEach((n, j) => { n.textContent = finals[j]; });
      };
      requestAnimationFrame(frame);
    });
  });

  /* ---------- odometer ---------- */
  function odometer(el) {
    el.classList.add("odo");
    el.setAttribute("aria-hidden", "true");
    const start = el.textContent.trim();
    el.textContent = "";
    const cols = [];
    const column = () => {
      const col = document.createElement("span");
      col.className = "odo-d";
      const strip = document.createElement("span");
      strip.className = "odo-s";
      for (let i = 0; i < 10; i++) {
        const d = document.createElement("span");
        d.textContent = String(i);
        strip.append(d);
      }
      col.append(strip);
      return col;
    };
    const set = (value) => {
      const s = String(value);
      while (cols.length < s.length) { const c = column(); el.prepend(c); cols.unshift(c); }
      while (cols.length > s.length) cols.shift().remove();
      [...s].forEach((ch, i) => { cols[i].firstChild.style.transform = `translateY(${-Number(ch) * 10}%)`; });
    };
    set(start || "0");
    return { set };
  }

  /* ---------- split-flap board ---------- */
  const FLAP = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789:";
  function flap(el) {
    el.classList.add("flap");
    el.setAttribute("aria-hidden", "true");
    el.textContent = "";
    const cells = [];
    const set = (text) => {
      const chars = [...text.toUpperCase()];
      while (cells.length < chars.length) {
        const c = document.createElement("span");
        c.className = "flap-c is-space";
        c.textContent = " ";
        el.append(c);
        cells.push(c);
      }
      while (cells.length > chars.length) cells.pop().remove();
      chars.forEach((ch, i) => {
        const c = cells[i];
        c.classList.toggle("is-space", ch === " ");
        if (c.textContent === ch) return;
        if (!motionOn() || ch === " ") { c.textContent = ch; return; }
        let steps = 3 + ((i * 7) % 5);
        const tick = () => {
          c.classList.remove("is-flip");
          void c.offsetWidth;
          c.classList.add("is-flip");
          if (--steps <= 0) { c.textContent = ch; return; }
          c.textContent = FLAP[(Math.random() * FLAP.length) | 0];
          setTimeout(tick, 75);
        };
        setTimeout(tick, i * 40);
      });
    };
    return { set };
  }

  /* ---------- copy to clipboard ---------- */
  document.querySelectorAll("[data-copy]").forEach((btn) => {
    const label = btn.querySelector("[data-copy-label]");
    const idle = label?.textContent;
    btn.addEventListener("click", async () => {
      try { await navigator.clipboard.writeText(btn.dataset.copy); } catch { return; }
      if (label) label.textContent = "Copied";
      btn.classList.add("is-done");
      setTimeout(() => { if (label) label.textContent = idle; btn.classList.remove("is-done"); }, 1800);
    });
  });

  sync();
  window.MachineKit = { register, sync, onEnter, odometer, flap, live, motionOn };
})();
