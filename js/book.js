/* Blättern wie in einem Buch: Das Blatt wird umgeschlagen. Eine schräge Falzkante folgt dem Finger,
   die Papierrückseite klappt darüber, auf dem Blatt darunter liegt ein weicher Schatten.
   renderPage(montag) liefert das Seiten-Element einer Woche. */
"use strict";

function createBook(stage, { renderPage, onMount, onChange }) {
  const TILT = 46 /* px Schräge der Falz */, TURN_AT = 0.2, FLICK = 0.4 /* px pro ms */, SVG = "http://www.w3.org/2000/svg";
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let monday = null, page = null, busy = false, drag = null, swallowClick = false, frame = 0;

  const svg = (tag, attrs = {}) => {
    const node = document.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    return node;
  };
  const points = (list) => list.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

  /** Fläche mit Farbverlauf quer zur Falz; die Farben der Stufen stehen in app.css */
  function sheet(name, stops) {
    const root = svg("svg", { class: name, "aria-hidden": "true" }), id = `g-${name}`;
    const gradient = svg("linearGradient", { id, gradientUnits: "userSpaceOnUse" });
    gradient.append(...stops.map(([offset, cls]) => svg("stop", { offset, class: cls })));
    const shape = svg("polygon", { fill: `url(#${id})` });
    root.append(gradient, shape);
    return { root, gradient, shape };
  }

  function lay({ gradient }, from, to) {
    for (const [k, v] of Object.entries({ x1: from[0], y1: from[1], x2: to[0], y2: to[1] })) gradient.setAttribute(k, v.toFixed(1));
  }

  /** progress 0 = flach aufgeschlagen, 1 = ganz umgeschlagen */
  function pose(turn, progress) {
    turn.progress = progress;
    const { width: w, height: h, leaf, flap, shadow } = turn;
    const wave = Math.sin(Math.PI * progress), slant = TILT * wave * turn.side;
    const x = w * (1 - progress);
    // Falzkante von T (oben) nach B (unten)
    const T = [x + slant * (1 - progress * 0.4), 0], B = [x - slant * (1 - progress * 0.4), h];
    const len = Math.hypot(B[0] - T[0], B[1] - T[1]), d = [(B[0] - T[0]) / len, (B[1] - T[1]) / len];
    const normal = [d[1], -d[0]];   // zeigt nach rechts, weg vom liegenden Teil
    const mirror = ([px, py]) => {
      const rx = px - T[0], ry = py - T[1], along = rx * d[0] + ry * d[1];
      return [T[0] + 2 * along * d[0] - rx, T[1] + 2 * along * d[1] - ry];
    };
    leaf.style.clipPath = progress ? `polygon(-20px 0, ${T[0]}px 0, ${B[0]}px ${h}px, -20px ${h}px)` : "";

    const mid = [(T[0] + B[0]) / 2, h / 2], wide = Math.max(1, w - x);
    const at = (dist) => [mid[0] + normal[0] * dist, mid[1] + normal[1] * dist];
    flap.shape.setAttribute("points", progress ? points([T, mirror([w, 0]), mirror([w, h]), B]) : "");
    lay(flap, mid, at(-wide));
    const spread = Math.min(70, 14 + wide * 0.45);
    shadow.shape.setAttribute("points", progress ? points([T, [T[0] + spread, T[1]], [B[0] + spread, B[1]], B]) : "");
    lay(shadow, mid, at(spread));
    shadow.root.style.opacity = Math.min(1, wave * 1.6).toFixed(3);
  }

  function show(next) {
    cancelAnimationFrame(frame);   // laufendes Blättern abbrechen, sonst käme danach der alte Stand zurück
    busy = false;
    drag = null;
    monday = next;
    const scroll = page && page.dataset.week === next ? page.scrollTop : 0;
    page = renderPage(next);
    stage.replaceChildren(page);
    onMount(page);
    page.scrollTop = scroll;
    onChange(next);
  }

  /** dir +1: aktuelles Blatt wegblättern; −1: voriges Blatt zurückholen. side: welche Ecke zuerst */
  function prepare(dir, target, side = 1) {
    const current = page, other = renderPage(target);
    other.classList.add("under");
    stage.append(other);
    onMount(other);
    const leaf = dir > 0 ? current : other;   // das Blatt, das sich bewegt
    const under = dir > 0 ? other : current;
    leaf.classList.remove("under");
    under.classList.add("under");
    const flap = sheet("flap", [[0, "crease"], [0.12, "light"], [0.55, "paper"], [1, "rim"]]);
    const shadow = sheet("cast", [[0, "near"], [1, "far"]]);
    const turn = { dir, target, current, other, leaf, flap, shadow, side, width: leaf.offsetWidth, height: leaf.offsetHeight };
    stage.append(shadow.root, flap.root);
    pose(turn, dir > 0 ? 0 : 1);
    return turn;
  }

  /** Lässt das Blatt auslaufen. byHand: schon in Bewegung, also nur noch bremsen */
  function finish(turn, complete, byHand) {
    busy = true;
    const end = turn.dir > 0 ? Number(complete) : Number(!complete);
    const start = turn.progress, keep = complete ? turn.other : turn.current;
    if (complete) { monday = turn.target; onChange(monday); }   // gilt sofort
    page = keep;
    const distance = Math.abs(end - start);
    const duration = reduced.matches ? 0 : byHand ? 180 + 420 * distance : 720;
    const ease = byHand ? (t) => 1 - (1 - t) ** 3 : (t) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
    let began = 0;
    const step = (now) => {
      began = began || now;
      const t = duration ? Math.min(1, (now - began) / duration) : 1;
      pose(turn, start + (end - start) * ease(t));
      if (t < 1) { frame = requestAnimationFrame(step); return; }
      busy = false;
      keep.classList.remove("under");
      keep.style.clipPath = "";
      stage.replaceChildren(keep);
    };
    frame = requestAnimationFrame(step);
  }

  function turnTo(target) {
    if (busy || drag || target === monday) return;
    finish(prepare(target > monday ? 1 : -1, target), true, false);
  }
  const turn = (dir) => turnTo(addDays(monday, 7 * dir));

  stage.addEventListener("pointerdown", (e) => {
    swallowClick = false;
    if (busy || !e.isPrimary || e.button > 0 || e.target.closest("textarea, input")) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, last: e.clientX, lastTime: e.timeStamp, speed: 0, turn: null, progress: 0 };
  });

  stage.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.turn) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }   // senkrecht: scrollen
      if (Math.abs(dx) < 12) return;
      const dir = dx < 0 ? 1 : -1;
      const box = stage.getBoundingClientRect();   // oben gegriffen: obere Ecke zuerst
      drag.turn = prepare(dir, addDays(monday, 7 * dir), drag.y < box.top + box.height / 2 ? -1 : 1);
      try { stage.setPointerCapture(e.pointerId); } catch { /* Zeiger schon weg */ }
    }
    const { dir } = drag.turn;
    // Schwung am Ende zählt, nicht der Durchschnitt der ganzen Geste
    drag.speed = (-(e.clientX - drag.last) * dir) / Math.max(1, e.timeStamp - drag.lastTime);
    drag.last = e.clientX;
    drag.lastTime = e.timeStamp;
    drag.progress = Math.min(1, Math.max(0, -dx * dir) / (stage.clientWidth * 1.4));
    pose(drag.turn, dir > 0 ? drag.progress : 1 - drag.progress);
  });

  function release(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { turn: active, progress, speed, lastTime } = drag;
    drag = null;
    if (!active) return;
    swallowClick = true;
    const fresh = e.timeStamp - lastTime < 90;
    const flicked = fresh && speed > FLICK && progress > 0.03, takenBack = fresh && speed < -FLICK;
    finish(active, e.type === "pointerup" && !takenBack && (progress > TURN_AT || flicked), true);
  }
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);
  // Nach dem Wischen darf kein Klick auf dem Blatt ausgelöst werden
  stage.addEventListener("click", (e) => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); swallowClick = false; } }, true);

  // Drehen des Handys, Tastatur, nachgeladene Schrift: neu einpassen
  const refit = () => { for (const p of stage.querySelectorAll(":scope > .page")) onMount(p); };
  new ResizeObserver(refit).observe(stage);
  document.fonts.ready.then(refit);

  return {
    show, turn, turnTo,
    get monday() { return monday; },
    get busy() { return busy || !!(drag && drag.turn); },
  };
}
