/* Blättern wie in einem Buch: Das Blatt dreht sich um den linken Rand und folgt dem Finger.
   renderPage(montag) liefert das Seiten-Element einer Woche. */
"use strict";

function createBook(stage, { renderPage, onMount, onChange }) {
  const TURN_AT = 0.22, FLICK = 0.45 /* px pro ms */, DURATION = 380;
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  let monday = null, page = null, busy = false, drag = null, swallowClick = false, timer = 0;

  /** progress 0 = flach aufgeschlagen, 1 = ganz umgeblättert */
  function pose(el, progress) {
    el.style.transform = progress ? `rotateY(${-92 * progress}deg)` : "";
    el.style.filter = progress ? `brightness(${1 - 0.3 * progress})` : "";
  }

  function show(next) {
    clearTimeout(timer);   // laufendes Blättern abbrechen, sonst käme danach der alte Stand zurück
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

  /** dir +1: aktuelles Blatt wegdrehen; −1: voriges Blatt zurückholen */
  function prepare(dir, target) {
    const other = renderPage(target);
    if (dir > 0) { other.classList.add("under"); stage.append(other); onMount(other); return { dir, target, other, turning: page }; }
    page.classList.add("under");
    stage.append(other);
    onMount(other);
    pose(other, 1);
    return { dir, target, other, turning: other };
  }

  function finish(turn, complete) {
    busy = true;
    turn.turning.classList.add("animate");
    void turn.turning.offsetWidth;   // Ausgangslage übernehmen, damit die Bewegung sichtbar ist
    pose(turn.turning, turn.dir > 0 ? Number(complete) : Number(!complete));
    if (complete) { monday = turn.target; onChange(monday); }   // gilt sofort
    const previous = page;
    page = complete ? turn.other : page;
    timer = setTimeout(() => {
      busy = false;
      const keep = complete ? turn.other : previous;
      keep.classList.remove("under", "animate");
      pose(keep, 0);
      stage.replaceChildren(keep);
    }, reduced.matches ? 0 : DURATION);
  }

  function turnTo(target) {
    if (busy || drag || target === monday) return;
    finish(prepare(target > monday ? 1 : -1, target), true);
  }
  const turn = (dir) => turnTo(addDays(monday, 7 * dir));

  stage.addEventListener("pointerdown", (e) => {
    swallowClick = false;
    if (busy || !e.isPrimary || e.button > 0 || e.target.closest("textarea, input")) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, time: e.timeStamp, turn: null, progress: 0 };
  });

  stage.addEventListener("pointermove", (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.turn) {
      if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }   // senkrecht: scrollen
      if (Math.abs(dx) < 12) return;
      const dir = dx < 0 ? 1 : -1;
      drag.turn = prepare(dir, addDays(monday, 7 * dir));
      stage.setPointerCapture(e.pointerId);
    }
    const travelled = Math.max(0, -dx * drag.turn.dir);
    drag.progress = Math.min(1, travelled / (stage.clientWidth * 0.8));
    pose(drag.turn.turning, drag.turn.dir > 0 ? drag.progress : 1 - drag.progress);
  });

  function release(e) {
    if (!drag || e.pointerId !== drag.id) return;
    const { turn: active, progress, x, time } = drag;
    drag = null;
    if (!active) return;
    swallowClick = true;
    const speed = (-(e.clientX - x) * active.dir) / Math.max(1, e.timeStamp - time);
    finish(active, e.type === "pointerup" && (progress > TURN_AT || (speed > FLICK && progress > 0.05)));
  }
  stage.addEventListener("pointerup", release);
  stage.addEventListener("pointercancel", release);
  // Nach dem Wischen darf kein Klick auf dem Blatt ausgelöst werden
  stage.addEventListener("click", (e) => { if (swallowClick) { e.stopPropagation(); e.preventDefault(); swallowClick = false; } }, true);

  // Drehen des Handys, Tastatur, nachgeladene Schrift: neu einpassen
  const refit = () => { for (const p of stage.children) onMount(p); };
  new ResizeObserver(refit).observe(stage);
  document.fonts.ready.then(refit);

  return {
    show, turn, turnTo,
    get monday() { return monday; },
    get busy() { return busy || !!(drag && drag.turn); },
  };
}
