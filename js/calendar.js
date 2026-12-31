/* Gesamtkalender: Monat und Jahr mit Kalenderwochen. Tage antippen oder darüberziehen = markieren. */
"use strict";

const Calendar = (() => {
  const MAX_LANES = 2;
  let shown = null;          // Erster des angezeigten Monats
  let mode = "month";        // "month" | "year"
  let drag = null;           // { from, to, id }
  let editingMark = null;    // id der bearbeiteten Markierung
  let openWeek = () => {};
  let openDayView = () => {};

  const monthStart = (key) => `${key.slice(0, 7)}-01`;
  const sameMonth = (a, b) => a.slice(0, 7) === b.slice(0, 7);
  const color = (node, i) => { node.style.setProperty("--c", CATEGORY_COLORS[i]); return node; };
  const range = (a, b) => (a <= b ? { from: a, to: b } : { from: b, to: a });
  /** Feiertage und Ferien des gewählten Lands an einem Tag; leer, wenn ausgeschaltet */
  function dayInfo(day) {
    const { holidays, vacations } = holidaysIn(HOLIDAY_DATA, state.holidayState, day);
    return { holiday: holidays.map((h) => h.name).join(", "), vacation: vacations.map((v) => v.name).join(", ") };
  }
  const dayDate = (key) => `${Number(key.slice(8))}.${Number(key.slice(5, 7))}.`;

  /** Liste unter dem Monat: was ist wann */
  function renderInfo() {
    const list = $("#calInfo");
    list.hidden = mode !== "month" || !state.holidayState;
    if (list.hidden) return;
    const from = monthStart(shown), to = addDays(addMonthsClamped(from, 1), -1);
    const { holidays, vacations } = holidaysIn(HOLIDAY_DATA, state.holidayState, from, to);
    const rows = [
      ...holidays.map((h) => el("li", { class: "holiday", text: `${dayDate(h.day)} ${h.name}` })),
      ...vacations.map((v) => el("li", { class: "vacation", text: `${v.from === v.to ? dayDate(v.from) : `${dayDate(v.from)} bis ${dayDate(v.to)}`} ${v.name}` })),
    ];
    const year = Number(shown.slice(0, 4));
    if (year < HOLIDAY_DATA.from || year > HOLIDAY_DATA.to) rows.push(el("li", { text: `Daten liegen für ${HOLIDAY_DATA.from} bis ${HOLIDAY_DATA.to} vor` }));
    list.replaceChildren(...rows);
    list.hidden = !rows.length;
  }

  const rangeText = ({ from, to }) => (from === to ? `${shortDate(from)}${from.slice(0, 4)}` : `${shortDate(from)} bis ${shortDate(to)}${to.slice(0, 4)}`);

  function monthWeek(monday, agenda) {
    const today = dayKey(new Date()), days = weekDays(monday);
    const row = el("div", { class: "cal-week" });
    const kw = el("button", { type: "button", class: "kw", text: String(isoWeek(monday).week), "aria-label": `Woche ${isoWeek(monday).week} im Planer öffnen` });
    kw.addEventListener("click", () => openWeek(monday));
    row.append(kw);
    days.forEach((day, i) => {
      const cls = ["cal-day", !sameMonth(day, shown) && "other", day === today && "today", i > 4 && "weekend"];
      const info = dayInfo(day);
      cls.push(info.holiday && "holiday", info.vacation && "vacation");
      const cell = el("button", { type: "button", class: cls.filter(Boolean).join(" "), "data-day": day,
        "aria-label": [shortDate(day), info.holiday, info.vacation].filter(Boolean).join(", ") },
        el("span", { text: String(Number(day.slice(8))) }),
        agenda[day].length > 0 && el("i", { class: "has" }));
      cell.style.gridColumn = i + 2;
      row.append(cell);
    });
    const bars = layoutMarks(state.marks, monday);
    for (const { mark, start, end, lane } of bars.filter((b) => b.lane < MAX_LANES)) {
      const bar = color(el("div", { class: "bar-mark", text: mark.text || " " }), mark.color);
      bar.style.gridColumn = `${start + 2} / ${end + 3}`;
      bar.style.gridRow = lane + 2;
      row.append(bar);
    }
    const hidden = bars.filter((b) => b.lane >= MAX_LANES).length;
    if (hidden) row.append(el("div", { class: "bar-more", text: `+${hidden}` }));
    return row;
  }

  function monthView() {
    const first = mondayOf(shown);
    const head = el("div", { class: "cal-week cal-head" }, el("span", { class: "kw", text: "KW" }),
      ...WEEKDAYS_SHORT.map((d) => el("span", { text: d })));
    const weeks = Array.from({ length: 6 }, (_, i) => {
      const monday = addDays(first, 7 * i);
      return monthWeek(monday, weekAgenda(state, monday));
    });
    return el("div", { class: "cal-month" }, head, ...weeks);
  }

  /** Zwölf kleine Monate; Antippen öffnet den Monat */
  function yearView() {
    const year = Number(shown.slice(0, 4)), today = dayKey(new Date());
    const months = MONTHS.map((name, m) => {
      const start = `${year}-${pad2(m + 1)}-01`;
      const box = el("button", { type: "button", class: "mini", "aria-label": `${name} ${year} öffnen` }, el("b", { text: name }));
      const grid = el("span", { class: "mini-grid" });
      for (let monday = mondayOf(start); monday <= addDays(addMonthsClamped(start, 1), -1); monday = addDays(monday, 7)) {
        grid.append(el("span", { class: "kw", text: String(isoWeek(monday).week) }));
        for (const day of weekDays(monday)) {
          if (!sameMonth(day, start)) { grid.append(el("span")); continue; }
          const mark = marksOn(state, day)[0];
          const info = dayInfo(day);
          const cell = el("span", { class: [mark && "marked", day === today && "today", info.holiday && "holiday", info.vacation && "vacation"].filter(Boolean).join(" "), text: String(Number(day.slice(8))) });
          grid.append(mark ? color(cell, mark.color) : cell);
        }
      }
      box.append(grid);
      box.addEventListener("click", () => { shown = start; mode = "month"; render(); });
      return box;
    });
    return el("div", { class: "cal-year" }, ...months);
  }

  function render() {
    if (!shown || !$("#calDlg").open) return;
    const month = Number(shown.slice(5, 7)) - 1;
    $("#calTitle").textContent = mode === "month" ? `${MONTHS[month]} ${shown.slice(0, 4)}` : shown.slice(0, 4);
    $("#calHint").hidden = mode !== "month";
    $("#calBody").replaceChildren(mode === "month" ? monthView() : yearView());
    for (const t of document.querySelectorAll("[data-mode]")) t.setAttribute("aria-selected", t.dataset.mode === mode);
    $("#holidayState").value = state.holidayState;
    renderInfo();
  }

  function step(dir) {
    shown = addMonthsClamped(shown, mode === "month" ? dir : 12 * dir);
    render();
  }

  /* ---------- Markieren ---------- */
  const dayAt = (x, y) => {
    const hit = document.elementsFromPoint(x, y).find((n) => n.classList && n.classList.contains("cal-day"));
    return hit ? hit.dataset.day : null;
  };

  function paintSelection() {
    const sel = drag && range(drag.from, drag.to);
    for (const c of document.querySelectorAll(".cal-day")) {
      c.classList.toggle("selected", !!sel && c.dataset.day >= sel.from && c.dataset.day <= sel.to);
    }
  }

  function fillForm(mark, selection) {
    editingMark = mark ? mark.id : null;
    const value = mark || selection;
    $("#mFrom").value = value.from;
    $("#mTo").value = value.to;
    $("#mText").value = mark ? mark.text : "";
    colorChips($("#mColors"), "markColor", mark ? mark.color : PRESETS[0].color);
    $("#markHead").textContent = mark ? "Markierung bearbeiten" : "Neue Markierung";
    $("#btnMarkDelete").hidden = !mark;
    $("#mError").hidden = true;
  }

  /** Ein Tipp auf eine Vorlage trägt Text und Farbe ein */
  function applyPreset({ text, color: i }) {
    $("#mText").value = text;
    colorChips($("#mColors"), "markColor", i);
  }

  /** Dialog für eine Auswahl; vorhandene Markierungen darin stehen zum Antippen oben */
  function openMark(selection, id) {
    const found = state.marks.filter((m) => m.from <= selection.to && m.to >= selection.from);
    const only = found.length === 1 ? found[0] : null;
    const meant = only && (selection.from === selection.to || (only.from === selection.from && only.to === selection.to));
    const current = id ? state.marks.find((m) => m.id === id) : meant ? only : null;
    $("#markList").replaceChildren(...found.map((m) => {
      const b = color(el("button", { type: "button", class: "markpick" }, el("span", { class: "dot" }), el("span", { text: m.text || rangeText(m) })), m.color);
      b.addEventListener("click", () => fillForm(m, selection));
      return b;
    }));
    if (found.length) {
      const fresh = el("button", { type: "button", class: "markpick", text: "Neu" });
      fresh.addEventListener("click", () => fillForm(null, selection));
      $("#markList").append(fresh);
    }
    fillForm(current, selection);
    if (!$("#markDlg").open) $("#markDlg").showModal();
  }

  function saveMark(event) {
    event.preventDefault();
    const mark = cleanMark({
      id: editingMark || crypto.randomUUID(), from: $("#mFrom").value, to: $("#mTo").value, text: $("#mText").value,
      color: Number((document.querySelector("#mColors input:checked") || {}).value || 0),
    });
    if (!mark) { $("#mError").hidden = false; return; }
    $("#markDlg").close();
    commit(upsertMark(state, mark));
  }

  function open(day) {
    shown = monthStart(day);
    mode = "month";
    $("#calDlg").showModal();
    render();
  }

  /** Ein Tag: ansehen. Mehrere Tage: markieren */
  const pick = (selection) => (selection.from === selection.to ? openDayView(selection.from) : openMark(selection));

  function init({ onOpenWeek, onOpenDay }) {
    openDayView = onOpenDay;
    openWeek = (monday) => { $("#calDlg").close(); onOpenWeek(monday); };
    const body = $("#calBody");
    body.addEventListener("pointerdown", (e) => {
      const cell = e.target.closest(".cal-day");
      if (!cell || !e.isPrimary || e.button > 0) return;
      drag = { from: cell.dataset.day, to: cell.dataset.day, id: e.pointerId };
      body.setPointerCapture(e.pointerId);
      paintSelection();
    });
    body.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const day = dayAt(e.clientX, e.clientY);
      if (day && day !== drag.to) { drag.to = day; paintSelection(); }
    });
    body.addEventListener("pointerup", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const selection = range(drag.from, drag.to);
      drag = null;
      paintSelection();
      pick(selection);
    });
    // Touch: sonst löst der nachfolgende Klick im eben geöffneten Dialog etwas aus
    body.addEventListener("touchend", (e) => { if (e.target.closest(".cal-day")) e.preventDefault(); }, { passive: false });
    body.addEventListener("pointercancel", () => { drag = null; paintSelection(); });
    body.addEventListener("click", (e) => {   // Tastatur: Enter/Leertaste auf einem Tag (ohne Zeiger)
      const cell = e.target.closest(".cal-day");
      if (cell && e.detail === 0) pick(range(cell.dataset.day, cell.dataset.day));
    });

    const select = $("#holidayState");
    select.append(...Object.entries(HOLIDAY_DATA.states).sort((a, b) => a[1].localeCompare(b[1], "de"))
      .map(([code, name]) => el("option", { value: code, text: name })));
    select.addEventListener("change", () => commit({ ...state, holidayState: select.value }));
    $("#calPrev").addEventListener("click", () => step(-1));
    $("#calNext").addEventListener("click", () => step(1));
    // Erst zum aktuellen Monat springen; steht er schon da, den heutigen Tag öffnen – nie wirkungslos
    $("#calToday").addEventListener("click", () => {
      const today = dayKey(new Date());
      if (mode === "month" && sameMonth(shown, today)) return openDayView(today);
      shown = monthStart(today);
      mode = "month";
      render();
    });
    for (const t of document.querySelectorAll("[data-mode]")) t.addEventListener("click", () => { mode = t.dataset.mode; render(); });
    $("#markPresets").replaceChildren(...PRESETS.map((p) => {
      const b = color(el("button", { type: "button", class: "preset" }, sticker(p.text), el("span", { text: p.text })), p.color);
      b.addEventListener("click", () => applyPreset(p));
      return b;
    }));
    $("#markForm").addEventListener("submit", saveMark);
    $("#btnMarkDelete").addEventListener("click", () => {
      $("#markDlg").close();
      undoable(removeMark(state, editingMark), "Markierung gelöscht");
    });
  }

  return { init, open, render, openMark, dayInfo };
})();
