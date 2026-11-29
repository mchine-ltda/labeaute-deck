/* La Beauté · the site's own moments, on top of the Machine Deck engine and kit.
   - the opening status, from the salon's published hours (Dublin time):
     a departure board on the Visit scene, a dot and a line in the bar
   - the week, drawn: opening hours as bars, a line for now
   - the gift card: an amount slider, the card's digits rolling to match,
     cycling through the amounts on its own until someone takes the slider
   - the gift card leaning towards a mouse, with its glare following */
(() => {
  "use strict";
  const doc = document.documentElement;
  const kit = window.MachineKit;

  /* ---------- opening hours: Mon–Fri 10:00–20:00, Sat 09:30–18:00, Sun closed ---------- */
  const HOURS = { 0: null, 1: [600, 1200], 2: [600, 1200], 3: [600, 1200], 4: [600, 1200], 5: [600, 1200], 6: [570, 1080] };
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const hm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

  function dublinNow() {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: "Europe/Dublin", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date());
    const get = (t) => parts.find((p) => p.type === t)?.value;
    return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday")), min: Number(get("hour")) * 60 + Number(get("minute")) };
  }

  function status() {
    const { day, min } = dublinNow();
    const today = HOURS[day];
    if (today && min >= today[0] && min < today[1]) {
      return { open: true, short: `Open · until ${hm(today[1])}`, long: `Open now, until ${hm(today[1])}`, board: `OPEN TILL ${hm(today[1])}` };
    }
    if (today && min < today[0]) {
      return { open: false, short: `Opens today ${hm(today[0])}`, long: `Closed now, opens today at ${hm(today[0])}`, board: `OPENS AT ${hm(today[0])}` };
    }
    for (let k = 1; k <= 7; k++) {
      const d = (day + k) % 7;
      if (!HOURS[d]) continue;
      const when = k === 1 ? "tomorrow" : DAYS[d];
      return {
        open: false,
        short: `Opens ${k === 1 ? "tomorrow" : DAYS[d].slice(0, 3)} ${hm(HOURS[d][0])}`,
        long: `Closed now, opens ${when} at ${hm(HOURS[d][0])}`,
        board: `OPENS ${DAYS[d].slice(0, 3)} ${hm(HOURS[d][0])}`,
      };
    }
    return { open: false, short: "Closed", long: "Closed", board: "CLOSED" };
  }

  /* ---------- the week, drawn ---------- */
  const FROM = 8 * 60;   // the chart runs from 08:00
  const SPAN = 13 * 60;  // to 21:00
  const week = document.querySelector("[data-week]");
  if (week) {
    const order = [1, 2, 3, 4, 5, 6, 0];
    week.innerHTML =
      order.map((d, r) => {
        const h = HOURS[d];
        const bar = h ? `<i class="wk-bar" style="--a:${((h[0] - FROM) / SPAN).toFixed(4)}; --b:${((h[1] - FROM) / SPAN).toFixed(4)}; --r:${r}"></i>` : "";
        return `<div class="wk-row" data-day="${d}"><span>${DAYS[d].slice(0, 3)}</span><span class="wk-track">${bar}</span><span class="wk-h">${h ? `${hm(h[0])}–${hm(h[1])}` : "Closed"}</span></div>`;
      }).join("") +
      `<div class="wk-axis"><span></span><span class="wk-ticks">${[9, 12, 15, 18, 21].map((t) => `<span style="--x:${((t * 60 - FROM) / SPAN).toFixed(4)}">${String(t).padStart(2, "0")}</span>`).join("")}</span><span></span></div>` +
      `<i class="wk-now"></i>`;
  }

  /* ---------- the departure board ---------- */
  const boardEl = document.querySelector("[data-flap]");
  const board = boardEl && kit ? kit.flap(boardEl) : null;
  let boardText = "";
  let boardReady = false;
  if (board) kit.onEnter(boardEl, () => { boardReady = true; board.set(boardText); });

  function paint() {
    const s = status();
    const { day, min } = dublinNow();
    document.querySelectorAll("[data-live]").forEach((el) => {
      el.classList.toggle("is-open", s.open);
      const text = el.querySelector("[data-live-text]");
      if (text) text.textContent = el.dataset.live === "long" ? s.long : s.short;
    });
    document.querySelectorAll("[data-hours-row]").forEach((row) => {
      const days = row.dataset.hoursRow.split(",").map(Number);
      if (days.includes(day)) row.setAttribute("aria-current", "date");
      else row.removeAttribute("aria-current");
    });
    if (week) {
      const t = (min - FROM) / SPAN;
      const inRange = t >= 0 && t <= 1;
      week.classList.toggle("has-now", inRange);
      week.style.setProperty("--t", Math.min(1, Math.max(0, t)).toFixed(4));
      week.querySelectorAll(".wk-row").forEach((row) => row.classList.toggle("is-today", Number(row.dataset.day) === day));
    }
    if (board && s.board !== boardText) {
      boardText = s.board;
      if (boardReady) board.set(boardText);
    }
  }
  paint();
  setInterval(paint, 30_000);

  /* ---------- the gift card ---------- */
  const AMOUNTS = [25, 50, 75, 100, 150, 200];
  const slider = document.querySelector("[data-gift-slider]");
  const odoEl = document.querySelector("[data-odo]");
  const odo = odoEl && kit ? kit.odometer(odoEl) : null;
  const ticks = [...document.querySelectorAll(".ticks span")];
  const setAmount = (i) => {
    const v = AMOUNTS[i];
    if (slider) {
      slider.value = String(i);
      slider.setAttribute("aria-valuetext", `€${v}`);
      slider.style.setProperty("--p", `${(i / (AMOUNTS.length - 1)) * 100}%`);
    }
    ticks.forEach((t, j) => t.classList.toggle("is-on", j === i));
    odo?.set(v);
  };
  if (slider) {
    setAmount(Number(slider.value));
    let auto = true;
    let timer = 0;
    slider.addEventListener("input", () => { auto = false; clearInterval(timer); setAmount(Number(slider.value)); });
    if (kit) {
      kit.register(slider, () => {
        if (!auto) return;
        timer = setInterval(() => setAmount((Number(slider.value) + 1) % AMOUNTS.length), 1900);
      }, () => clearInterval(timer));
      kit.sync();
    }
  }

  /* ---------- the gift card leans towards a mouse ---------- */
  const stage = document.querySelector("[data-tilt]");
  const gcard = stage?.querySelector(".gcard");
  if (stage && gcard && matchMedia("(hover: hover) and (pointer: fine)").matches) {
    stage.addEventListener("pointermove", (e) => {
      if (doc.classList.contains("motion-off")) return;
      const r = stage.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5;
      const y = (e.clientY - r.top) / r.height - 0.5;
      gcard.style.setProperty("--ry", `${(x * 22).toFixed(2)}deg`);
      gcard.style.setProperty("--rx", `${(-y * 18).toFixed(2)}deg`);
      gcard.style.setProperty("--gx", `${((x + 0.5) * 100).toFixed(1)}%`);
      gcard.style.setProperty("--gy", `${((y + 0.5) * 100).toFixed(1)}%`);
    });
    stage.addEventListener("pointerleave", () => {
      ["--ry", "--rx", "--gx", "--gy"].forEach((p) => gcard.style.removeProperty(p));
    });
  }
})();
