/* App-Zustand, Blätterbuch und Eintrags-Dialog. */
"use strict";

const $ = (sel) => document.querySelector(sel);
let state = migrate({});
let editing = null;   // { id, day } beim Bearbeiten
let chosenDays = new Set();   // Wochentage für „Benutzerdefiniert“, 0 = Montag

/** Der zuletzt geöffnete Dialog liegt später im Dokument (Reihenfolge in index.html) */
const topDialog = () => [...document.querySelectorAll("dialog[open]")].pop();

let toastTimer;
function toast(text, action) {
  const t = $("#toast");
  // Offene Dialoge liegen über allem: Meldung dort hinein hängen
  (topDialog() || document.body).append(t);
  t.replaceChildren(el("span", { text }));
  if (action) {
    const b = el("button", { type: "button", text: action.label });
    b.addEventListener("click", () => { t.hidden = true; action.run(); });
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, action ? 7000 : 4500);
}

/** Sofort ausführen und zurücknehmen lassen, statt vorher zu fragen */
function undoable(next, message) {
  const previous = state;
  commit(next);
  const after = state;
  toast(message, { label: "Rückgängig", run: () => { if (state === after) commit(previous); } });
}

// Die Meldung samt „Rückgängig“ zieht mit, wenn ein Fenster auf- oder zugeht
new MutationObserver(() => {
  const t = $("#toast");
  if (!t.hidden) (topDialog() || document.body).append(t);
}).observe(document.body, { subtree: true, attributeFilter: ["open"] });

const reportNotify = (err) => { console.warn(err); toast("Erinnerungen konnten nicht geplant werden"); };

/** Einziger Weg, den Zustand zu ändern: speichern, Erinnerungen neu planen, neu zeichnen */
function commit(next, { redraw = true } = {}) {
  state = next;
  if ($("#toast button")) $("#toast").hidden = true;   // neuere Änderung: altes „Rückgängig“ verfällt
  Store.save(state).then((ok) => { if (!ok) toast("Nicht gespeichert! Bitte Daten exportieren und App neu starten."); });
  scheduleSync();
  if (redraw) {
    book.show(book.monday);
    Calendar.render();
    if ($("#dayDlg").open) openDay(shownDay);   // auch nach „Rückgängig“ aktuell
  }
}

let syncTimer;
function scheduleSync() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(syncNow, 600);
}

/** Bei unlesbaren Daten nichts anfassen: sonst wären alle geplanten Erinnerungen weg */
function syncNow() {
  clearTimeout(syncTimer);
  if (!Store.isBroken()) Notify.sync(state).catch(reportNotify);
}

const actions = {
  add: (day) => openEntry(null, day),
  edit: (id, day) => openEntry(id, day),
  toggle: (id, day) => commit(toggleDone(state, id, day)),
  day: (day) => openDay(day),
  mark: (id) => { const m = state.marks.find((x) => x.id === id); if (m) Calendar.openMark(m, id); },
  openNote: (week) => openNote(week),
  carry: (monday) => {
    undoable(carryToToday(state, monday, dayKey(new Date())), "Auf heute verschoben");
  },
};

const book = createBook($("#stage"), {
  renderPage: (monday) => buildPage(state, monday, actions),
  onMount: (page) => fitDays(page, actions),
  onChange: (monday) => {
    $("#title").textContent = weekTitle(monday);
    const here = monday === mondayOf(dayKey(new Date()));
    $("#ribbon").classList.toggle("here", here);
    $("#ribbon").disabled = here;
  },
});

/* ---------- Tag und Wochennotiz ---------- */
function dayPresets(day) {
  return PRESETS.map((p) => {
    const existing = marksOn(state, day).find((m) => m.text === p.text);
    const b = el("button", { type: "button", class: "preset", "aria-pressed": !!existing }, sticker(p.text), el("span", { text: p.text }));
    b.style.setProperty("--c", CATEGORY_COLORS[p.color]);
    b.addEventListener("click", () => {
      if (!existing) commit(upsertMark(state, { id: crypto.randomUUID(), from: day, to: day, ...p }));
      else if (existing.from === existing.to) commit(removeMark(state, existing.id));   // zweites Antippen nimmt es zurück
      else { $("#dayDlg").close(); actions.mark(existing.id); return; }                  // Zeitraum: bearbeiten
    });
    return b;
  });
}

let shownDay = "";
function openDay(day) {
  shownDay = day;
  const info = Calendar.dayInfo(day);
  $("#dayInfo").textContent = [info.holiday, info.vacation].filter(Boolean).join(" · ");
  $("#dayInfo").hidden = !$("#dayInfo").textContent;
  $("#dayHead").textContent = `${WEEKDAYS_LONG[weekdayIndex(day)]}, ${shortDate(day)}`;
  const dialogActions = {
    toggle: (id, d) => actions.toggle(id, d),
    // Bei Serien nur diesen Termin; die ganze Serie löscht man im Eintrag
    remove: (entry, d) => undoable(entry.repeat === "none" ? removeEntry(state, entry.id) : skipOccurrence(state, entry.id, d),
      entry.repeat === "none" ? "Eintrag gelöscht" : "Termin gelöscht"),
    removeMark: (id) => undoable(removeMark(state, id), "Markierung gelöscht"),
    edit: (id, d) => { $("#dayDlg").close(); actions.edit(id, d); },
    mark: (id) => { $("#dayDlg").close(); actions.mark(id); },
  };
  const entries = weekAgenda(state, mondayOf(day))[day];
  $("#dayWeek").hidden = !$("#calDlg").open;
  $("#dayWeek").onclick = () => { $("#dayDlg").close(); $("#calDlg").close(); book.turnTo(mondayOf(day)); };
  $("#dayList").replaceChildren(...marksOn(state, day).map((m) => markRow(m, dialogActions)), ...entries.map((e) => itemRow(e, day, dialogActions)));
  $("#dayPresets").replaceChildren(...dayPresets(day));
  $("#dayRange").onclick = () => { $("#dayDlg").close(); Calendar.openMark({ from: day, to: day }); };
  $("#dayAdd").onclick = () => { $("#dayDlg").close(); actions.add(day); };
  if (!$("#dayDlg").open) $("#dayDlg").showModal();
}

let noteWeek = "";
function openNote(week) {
  noteWeek = week;
  $("#noteText").value = state.notes[week] || "";
  $("#noteDlg").showModal();
}

/* ---------- Eintrags-Dialog ---------- */
function fillSelects() {
  $("#fReminder").replaceChildren(el("option", { value: "", text: "Keine" }),
    ...Object.entries(REMINDERS).map(([v, text]) => el("option", { value: v, text })));
  $("#fRepeat").replaceChildren(...Object.entries(REPEATS).map(([v, text]) => el("option", { value: v, text })));
}

function colorChips(box, group, selected) {
  box.replaceChildren(...state.categories.map((name, i) => {
    const input = el("input", { type: "radio", name: group, value: i });
    input.checked = i === selected;
    const chip = el("label", {}, input, el("span", { class: "dot" }), el("span", { text: name }));
    chip.style.setProperty("--c", CATEGORY_COLORS[i]);
    return chip;
  }));
}

/** Schnellwahl: die sieben Tage der Woche, in der das Datum liegt */
function renderDayPicker() {
  const value = $("#fDate").value;
  const monday = mondayOf(isDayKey(value) ? value : book.monday);
  $("#fDays").replaceChildren(...weekDays(monday).map((day, i) => {
    const b = el("button", { type: "button", "aria-pressed": day === value, "aria-label": `${WEEKDAYS_LONG[i]}, ${shortDate(day)}` },
      el("small", { text: WEEKDAYS_SHORT[i] }), el("b", { text: String(Number(day.slice(8))) }));
    b.addEventListener("click", () => { $("#fDate").value = day; renderDayPicker(); });
    return b;
  }));
}

function renderWeekdays() {
  $("#fWeekdays").replaceChildren(...WEEKDAYS_SHORT.map((short, i) => {
    const b = el("button", { type: "button", "aria-pressed": chosenDays.has(i), "aria-label": WEEKDAYS_LONG[i] }, el("b", { text: short }));
    b.addEventListener("click", () => {
      const on = !chosenDays.has(i);
      if (on) chosenDays.add(i); else chosenDays.delete(i);
      b.setAttribute("aria-pressed", on);
    });
    return b;
  }));
}

let chosenSticker = "";
/** Eine Zeile zum Wischen: kein Sticker oder einer der Vorlagen */
function renderStickers() {
  const options = [{ text: "" }, ...PRESETS];
  $("#fSticker").replaceChildren(...options.map(({ text }) => {
    const b = el("button", { type: "button", "aria-pressed": chosenSticker === text, "aria-label": text || "Kein Sticker", title: text || "Kein Sticker" },
      sticker(text) || el("span", { text: "Kein" }));
    b.addEventListener("click", () => {
      chosenSticker = text;
      for (const other of $("#fSticker").children) other.setAttribute("aria-pressed", other === b);
    });
    return b;
  }));
}

function updateRepeatFields() {
  const repeats = $("#fRepeat").value !== "none";
  $("#untilWrap").hidden = !repeats;
  $("#dateLabel").textContent = repeats ? "Erster Termin" : "Datum";
  const custom = $("#fRepeat").value === "weekdays", date = $("#fDate").value;
  if (custom && !chosenDays.size && isDayKey(date)) chosenDays.add(weekdayIndex(date));
  $("#fWeekdays").hidden = !custom;
  renderWeekdays();
}

function openEntry(id, day) {
  const e = id ? state.entries.find((x) => x.id === id) : null;
  if (id && !e) return;
  editing = e ? { id, day } : null;
  $("#entryHead").textContent = e ? "Eintrag bearbeiten" : "Neuer Eintrag";
  $("#fTitle").value = e ? e.title : "";
  $("#fDate").value = e ? e.date : day;
  $("#fTime").value = e ? e.time : "";
  $("#fReminder").value = e && e.reminder !== null ? String(e.reminder) : "";
  $("#fRepeat").value = e ? e.repeat : "none";
  chosenDays = new Set(e ? e.weekdays : []);
  $("#fUntil").value = e ? e.until : "";
  $("#fNote").value = e ? e.note : "";
  colorChips($("#fColors"), "color", e ? e.color : 0);
  chosenSticker = e ? e.sticker : "";
  renderStickers();
  $("#more").open = true;
  renderDayPicker();
  updateRepeatFields();
  const series = !!e && e.repeat !== "none";
  $("#fDays").hidden = series;   // sonst verschiebt ein Tipp unbemerkt den Start der Serie
  $("#seriesHint").hidden = !series;
  $("#btnDeleteOne").hidden = !series;
  $("#btnDelete").hidden = !e;
  $("#btnDelete").textContent = series ? "Ganze Serie löschen" : "Löschen";
  $("#formError").hidden = true;
  $("#entryDlg").showModal();
  if (!e) $("#fTitle").focus();
}

function formError(text) {
  $("#formError").textContent = text;
  $("#formError").hidden = false;
}

async function saveEntry(event) {
  event.preventDefault();
  const old = editing && state.entries.find((x) => x.id === editing.id);
  const raw = {
    id: old ? old.id : crypto.randomUUID(), title: $("#fTitle").value, date: $("#fDate").value, time: $("#fTime").value,
    reminder: $("#fReminder").value, repeat: $("#fRepeat").value, until: $("#fUntil").value, note: $("#fNote").value,
    color: Number((document.querySelector("#fColors input:checked") || {}).value || 0),
    sticker: chosenSticker, weekdays: [...chosenDays], done: old ? old.done : {}, skip: old ? old.skip : {},
  };
  if (!raw.title.trim()) return formError("Bitte gib einen Titel ein.");
  if (!isDayKey(raw.date)) return formError("Bitte wähle ein Datum.");
  if (raw.repeat === "weekdays" && !raw.weekdays.length) { $("#more").open = true; return formError("Bitte wähle mindestens einen Wochentag."); }
  if (raw.repeat !== "none" && raw.until && raw.until < raw.date) { $("#more").open = true; return formError("„Wiederholen bis“ liegt vor dem ersten Termin."); }
  const entry = cleanEntry(raw);
  $("#entryDlg").close();
  commit(upsertEntry(state, entry));
  const moved = !old || old.date !== entry.date;   // Tippfehler in einer alten Serie soll nicht zurückblättern
  if (moved && (entry.date < book.monday || entry.date > addDays(book.monday, 6))) book.turnTo(mondayOf(entry.date));
  if (entry.reminder !== null) await confirmReminder(entry);
}

/** Beim ersten Eintrag mit Erinnerung um Erlaubnis fragen und klar sagen, wenn nichts kommen wird */
async function confirmReminder(entry) {
  if (!Notify.supported) return toast("Benachrichtigungen gibt es nur in der Android-App");
  try {
    if (!(await Notify.request())) return toast("Benachrichtigungen sind nicht erlaubt. Du kannst sie in den Android-Einstellungen einschalten.");
    if (!Store.isBroken()) await Notify.sync(state);
    if (!planReminders({ ...state, entries: [entry] }, new Date(), { max: 1 }).length) toast("Die Erinnerungszeit liegt in der Vergangenheit");
  } catch (err) { reportNotify(err); }
}

function initEntryDialog() {
  fillSelects();
  $("#entryForm").addEventListener("submit", saveEntry);
  $("#fRepeat").addEventListener("change", updateRepeatFields);
  $("#fDate").addEventListener("change", renderDayPicker);
  $("#btnDelete").addEventListener("click", () => {
    const series = !$("#btnDeleteOne").hidden;
    $("#entryDlg").close();
    undoable(removeEntry(state, editing.id), series ? "Serie gelöscht" : "Eintrag gelöscht");
  });
  $("#btnDeleteOne").addEventListener("click", () => {
    $("#entryDlg").close();
    undoable(skipOccurrence(state, editing.id, editing.day), "Termin gelöscht");
  });
  $("#noteText").addEventListener("input", (e) => commit(setWeekNote(state, noteWeek, e.target.value), { redraw: false }));
  $("#noteDlg").addEventListener("close", () => book.show(book.monday));
  for (const b of document.querySelectorAll("[data-close]")) b.addEventListener("click", () => b.closest("dialog").close());
}

function initNavigation() {
  const todayMonday = () => mondayOf(dayKey(new Date()));
  $("#btnPrev").addEventListener("click", () => book.turn(-1));
  $("#btnNext").addEventListener("click", () => book.turn(1));
  $("#ribbon").addEventListener("click", () => book.turnTo(todayMonday()));
  $("#btnCal").addEventListener("click", () => Calendar.open(book.monday === todayMonday() ? dayKey(new Date()) : addDays(book.monday, 3)));
  Calendar.init({ onOpenWeek: (monday) => book.turnTo(monday), onOpenDay: openDay });
  $("#btnAdd").addEventListener("click", () => {
    const today = dayKey(new Date());
    openEntry(null, mondayOf(today) === book.monday ? today : book.monday);
  });
  document.addEventListener("keydown", (e) => {
    if (topDialog() || /INPUT|SELECT/.test(e.target.tagName)) return;
    if (e.key === "ArrowLeft") book.turn(-1);
    if (e.key === "ArrowRight") book.turn(1);
  });
}
