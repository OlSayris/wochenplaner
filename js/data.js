/* Datenmodell, Serien und Erinnerungsplanung (rein, ohne DOM).
   Alle Funktionen geben neue Objekte zurück und verändern ihre Eingaben nicht. */
"use strict";

if (typeof require !== "undefined") Object.assign(globalThis, require("./dates.js"));

const SCHEMA = 1;
const CATEGORY_COLORS = ["#2f6690", "#3a7d44", "#c0392b", "#96621a", "#7b4fa0"];
const DEFAULT_CATEGORIES = ["Allgemein", "Arbeit", "Wichtig", "Haushalt", "Freizeit"];
const REPEATS = { none: "Nie", daily: "Täglich", weekly: "Wöchentlich", monthly: "Monatlich", yearly: "Jährlich", weekdays: "Benutzerdefiniert" };
// Schlüssel = Minuten vor dem Termin
const REMINDERS = { 0: "Zur Uhrzeit", 10: "10 Minuten vorher", 30: "30 Minuten vorher", 60: "1 Stunde vorher", 1440: "1 Tag vorher", 10080: "1 Woche vorher" };
// Grundereignisse eines Tages: Vorlagen für Markierungen
const PRESETS = [{ text: "Urlaub", color: 1 }, { text: "Feiertag", color: 2 }, { text: "Krank", color: 3 },
  { text: "Frei", color: 0 }, { text: "Homeoffice", color: 4 },
  { text: "Geburtstag", color: 2 }, { text: "Arzt", color: 0 }, { text: "Schule", color: 3 }, { text: "Sport", color: 1 },
  { text: "Reise", color: 3 }, { text: "Einkauf", color: 1 }, { text: "Arbeit", color: 0 }, { text: "Familie", color: 2 },
  { text: "Haustier", color: 4 }, { text: "Auto", color: 2 }, { text: "Party", color: 4 }];
const PLAN_DAYS = 400, PLAN_MAX = 200;

const isTime = (s) => typeof s === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const trueKeys = (o) => Object.fromEntries(Object.entries(o && typeof o === "object" ? o : {}).filter(([k, v]) => isDayKey(k) && v === true));

/** Markierter Zeitraum im Kalender; vertauschte Grenzen werden gedreht */
function cleanMark(m) {
  if (!m || typeof m !== "object" || !m.id || !isDayKey(m.from) || !isDayKey(m.to)) return null;
  const [from, to] = [m.from, m.to].sort();
  const color = Number.isInteger(m.color) && m.color >= 0 && m.color < CATEGORY_COLORS.length ? m.color : 0;
  return { id: String(m.id), from, to, text: String(m.text || "").trim().slice(0, 80), color };
}

/** Beliebige Eingabe → gültiger Eintrag oder null (Titel und Datum sind Pflicht) */
function cleanEntry(e) {
  if (!e || typeof e !== "object" || !e.id || !isDayKey(e.date)) return null;
  const title = String(e.title || "").trim();
  if (!title) return null;
  const repeat = Object.hasOwn(REPEATS, e.repeat) ? e.repeat : "none";
  const reminder = e.reminder !== null && e.reminder !== "" && Object.hasOwn(REMINDERS, e.reminder) ? Number(e.reminder) : null;
  const color = Number.isInteger(e.color) && e.color >= 0 && e.color < CATEGORY_COLORS.length ? e.color : 0;
  // Benutzerdefiniert: Wochentage 0 = Montag; ohne gültige Auswahl zählt der Starttag
  const picked = [...new Set(Array.isArray(e.weekdays) ? e.weekdays : [])].filter((n) => Number.isInteger(n) && n >= 0 && n < 7).sort();
  const weekdays = repeat !== "weekdays" ? [] : picked.length ? picked : [weekdayIndex(e.date)];
  return {
    id: String(e.id), title: title.slice(0, 200), date: e.date, time: isTime(e.time) ? e.time : "",
    note: String(e.note || "").slice(0, 2000), color, repeat, weekdays, reminder,
    until: repeat !== "none" && isDayKey(e.until) && e.until >= e.date ? e.until : "",
    sticker: PRESETS.some((p) => p.text === e.sticker) ? e.sticker : "",
    done: trueKeys(e.done), skip: repeat === "none" ? {} : trueKeys(e.skip),
  };
}

/** Rohdaten (auch leer oder aus Import) → vollständiger Zustand */
function migrate(raw) {
  const d = raw && typeof raw === "object" ? raw : {};
  const names = Array.isArray(d.categories) ? d.categories : [];
  const notes = d.notes && typeof d.notes === "object" ? d.notes : {};
  return {
    entries: (Array.isArray(d.entries) ? d.entries : []).map(cleanEntry).filter(Boolean),
    marks: (Array.isArray(d.marks) ? d.marks : []).map(cleanMark).filter(Boolean),
    notes: Object.fromEntries(Object.entries(notes).filter(([k, v]) => /^\d{4}-W\d{2}$/.test(k) && typeof v === "string" && v)),
    categories: DEFAULT_CATEGORIES.map((n, i) => (typeof names[i] === "string" && names[i].trim() ? names[i].trim().slice(0, 24) : n)),
    allDayTime: isTime(d.allDayTime) ? d.allDayTime : "09:00",
    morningTime: isTime(d.morningTime) ? d.morningTime : "",   // leer = keine Morgenübersicht
    holidayState: /^DE-[A-Z]{2}$/.test(d.holidayState) ? d.holidayState : "",   // leer = nicht anzeigen
  };
}

/** Alle Termine eines Eintrags im Zeitraum [from, to] als Tagesschlüssel */
function occurrences(entry, from, to) {
  const end = entry.until && entry.until < to ? entry.until : to;
  if (entry.date > end) return [];
  const keep = (k) => k >= from && k <= end && !entry.skip[k];
  if (entry.repeat === "none") return keep(entry.date) ? [entry.date] : [];
  const out = [];
  if (entry.repeat === "daily" || entry.repeat === "weekly") {
    const step = entry.repeat === "daily" ? 1 : 7;
    const first = Math.max(0, Math.ceil(daysBetween(entry.date, from) / step));
    for (let k = addDays(entry.date, first * step); k <= end; k = addDays(k, step)) if (keep(k)) out.push(k);
    return out;
  }
  if (entry.repeat === "weekdays") {
    for (let k = entry.date > from ? entry.date : from; k <= end; k = addDays(k, 1)) {
      if (entry.weekdays.includes(weekdayIndex(k)) && keep(k)) out.push(k);
    }
    return out;
  }
  const step = entry.repeat === "monthly" ? 1 : 12;
  const months = (k) => Number(k.slice(0, 4)) * 12 + Number(k.slice(5, 7));
  for (let i = Math.max(0, Math.floor((months(from) - months(entry.date)) / step)); ; i++) {
    const k = addMonthsClamped(entry.date, i * step);   // immer vom Startdatum aus: 31. bleibt 31.
    if (k > end) return out;
    if (keep(k)) out.push(k);
  }
}

/** Sortierung: ganztägig zuerst, dann nach Uhrzeit, dann Titel */
const byTime = (a, b) => (a.time || "").localeCompare(b.time || "") || a.title.localeCompare(b.title, "de");

/** { "YYYY-MM-DD": [Eintrag, …] } für die 7 Tage ab Montag */
function weekAgenda(state, monday) {
  const days = weekDays(monday);
  const agenda = Object.fromEntries(days.map((d) => [d, []]));
  for (const e of state.entries) for (const d of occurrences(e, days[0], days[6])) agenda[d].push(e);
  for (const d of days) agenda[d].sort(byTime);
  return agenda;
}

/** Frühere zuerst, bei gleichem Beginn die längere */
const byRange = (a, b) => a.from.localeCompare(b.from) || b.to.localeCompare(a.to);

const marksOn = (state, day) => state.marks.filter((m) => m.from <= day && m.to >= day).sort(byRange);

/** Balken einer Woche: { mark, start 0–6, end 0–6, lane }, ohne Überlappung je Zeile */
function layoutMarks(marks, monday) {
  const sunday = addDays(monday, 6), lanes = [];
  return marks.filter((m) => m.from <= sunday && m.to >= monday).sort(byRange).map((mark) => {
    const start = Math.max(0, daysBetween(monday, mark.from)), end = Math.min(6, daysBetween(monday, mark.to));
    let lane = lanes.findIndex((busyUntil) => busyUntil < start);
    if (lane < 0) lane = lanes.length;
    lanes[lane] = end;
    return { mark, start, end, lane };
  });
}

function upsertMark(state, mark) {
  const clean = cleanMark(mark);
  if (!clean) return state;
  return { ...state, marks: [...state.marks.filter((m) => m.id !== clean.id), clean] };
}

const removeMark = (state, id) => ({ ...state, marks: state.marks.filter((m) => m.id !== id) });

/** Zeitpunkt der Erinnerung für einen Termin; ganze Tage rechnen kalendarisch (Sommerzeit) */
function reminderDate(entry, day, allDayTime) {
  const time = entry.time || allDayTime;
  const m = entry.reminder;
  if (m >= 1440 && m % 1440 === 0) return parseDay(addDays(day, -m / 1440), time);
  return new Date(parseDay(day, time).getTime() - m * 60000);
}

/** Stabile positive 31-Bit-ID aus Eintrag + Tag (Android verlangt int) */
function notificationId(entryId, day) {
  let h = 2166136261;
  for (const c of `${entryId}|${day}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return (h >>> 1) || 1;
}

/** Die nächsten fälligen Erinnerungen ab `now`, zeitlich sortiert und begrenzt */
function planReminders(state, now, { days = PLAN_DAYS, max = PLAN_MAX } = {}) {
  const from = dayKey(now), to = addDays(from, days);
  const out = [];
  for (const e of state.entries) {
    if (e.reminder === null) continue;
    for (const day of occurrences(e, from, addDays(to, Math.ceil(e.reminder / 1440)))) {
      if (e.done[day]) continue;
      const at = reminderDate(e, day, state.allDayTime);
      if (at <= now) continue;
      const when = `${WEEKDAYS_SHORT[weekdayIndex(day)]} ${day.slice(8)}.${day.slice(5, 7)}.`;
      out.push({
        id: notificationId(e.id, day), at, day, entryId: e.id, title: e.title,
        body: [when, e.time ? `${e.time} Uhr` : "ganztägig", e.note].filter(Boolean).join(", "),
      });
    }
  }
  return out.sort((a, b) => a.at - b.at).slice(0, max);
}

/* ---------- Änderungen (immer neuer Zustand) ---------- */
const updateEntry = (state, id, fn) => ({ ...state, entries: state.entries.map((e) => (e.id === id ? fn(e) : e)) });

function upsertEntry(state, entry) {
  const clean = cleanEntry(entry);
  if (!clean) return state;
  return state.entries.some((e) => e.id === clean.id)
    ? updateEntry(state, clean.id, () => clean)
    : { ...state, entries: [...state.entries, clean] };
}

const removeEntry = (state, id) => ({ ...state, entries: state.entries.filter((e) => e.id !== id) });
const skipOccurrence = (state, id, day) => updateEntry(state, id, (e) => ({ ...e, skip: { ...e.skip, [day]: true } }));

function toggleDone(state, id, day) {
  return updateEntry(state, id, (e) => {
    const { [day]: was, ...rest } = e.done;
    return { ...e, done: was ? rest : { ...rest, [day]: true } };
  });
}

function setWeekNote(state, week, text) {
  const { [week]: _old, ...rest } = state.notes;
  return { ...state, notes: text.trim() ? { ...rest, [week]: text } : rest };
}

/** Liegen gebliebene Aufgaben (ohne Uhrzeit, keine Serie, nicht abgehakt) vor `today`.
    Die laufende Woche sammelt bis zu 14 Tage rückwärts ein, eine vergangene Woche nur ihre eigenen. */
function openTasks(state, monday, today) {
  const sunday = addDays(monday, 6), oldest = addDays(today, -14);   // nicht die ganze Vergangenheit umschreiben
  if (monday > today) return [];
  return state.entries.filter((e) => e.repeat === "none" && !e.time && !e.done[e.date] && e.date < today
    && (sunday >= today ? e.date >= oldest : e.date >= monday && e.date <= sunday));
}

/** Offene Aufgaben auf heute verschieben; Termine mit Uhrzeit bleiben, wo sie waren */
function carryToToday(state, monday, today) {
  const ids = new Set(openTasks(state, monday, today).map((e) => e.id));
  return { ...state, entries: state.entries.map((e) => (ids.has(e.id) ? { ...e, date: today, done: {} } : e)) };
}

/** Treffer in Einträgen, Markierungen und Wochennotizen: Kommendes zuerst, dann Vergangenes rückwärts */
function searchPlanner(state, query, today, max = 50) {
  const q = query.trim().toLocaleLowerCase("de");
  if (!q) return [];
  const has = (...texts) => texts.some((x) => x.toLocaleLowerCase("de").includes(q));
  const hits = [];
  for (const e of state.entries) {
    if (!has(e.title, e.note)) continue;
    // Einzeltermin: sein Datum, egal wie weit weg. Serie: nächster Termin, sonst der letzte
    const from = e.date > today ? e.date : today;
    const day = e.repeat === "none" ? e.date : occurrences(e, from, addDays(from, 800))[0] || occurrences(e, e.date, today).pop();
    if (day) hits.push({ day, title: e.title, kind: "entry" });
  }
  for (const m of state.marks) {
    if (has(m.text)) hits.push({ day: m.from <= today && m.to >= today ? today : m.from, title: m.text, kind: "mark" });
  }
  for (const [week, text] of Object.entries(state.notes)) {
    if (!has(text)) continue;
    const monday = addDays(mondayOf(`${week.slice(0, 4)}-01-04`), 7 * (Number(week.slice(6)) - 1));
    hits.push({ day: monday, title: text, kind: "note" });
  }
  const upcoming = hits.filter((h) => h.day >= today).sort((a, b) => a.day.localeCompare(b.day));
  const past = hits.filter((h) => h.day < today).sort((a, b) => b.day.localeCompare(a.day));
  return [...upcoming, ...past].slice(0, max);
}

/** Eine Benachrichtigung am Morgen für jeden Tag, an dem etwas ansteht */
function planDigest(state, now, days = 30) {
  if (!state.morningTime) return [];
  const out = [];
  for (let i = 0; i < days; i++) {
    const day = addDays(dayKey(now), i), at = parseDay(day, state.morningTime);
    if (at <= now) continue;
    const open = state.entries.filter((e) => occurrences(e, day, day).length && !e.done[day]).sort(byTime);
    const marks = marksOn(state, day).map((m) => m.text).filter(Boolean);
    if (!open.length && !marks.length) continue;
    out.push({
      id: notificationId("morgen", day), at, day, entryId: "",
      title: open.length ? `Heute: ${open.length} ${open.length === 1 ? "Eintrag" : "Einträge"}` : `Heute: ${marks.join(", ")}`,
      body: [...marks, ...open.map((e) => (e.time ? `${e.time} ${e.title}` : e.title))].join(", "),
    });
  }
  return out;
}

/** „noch 12 Tage bis Urlaub“ für den nächsten Urlaub oder die nächste Reise; sonst leer */
function countdown(state, today) {
  const next = state.marks.filter((m) => (m.text === "Urlaub" || m.text === "Reise") && m.from > today).sort(byRange)[0];
  if (!next) return "";
  const n = daysBetween(today, next.from);
  return n === 1 ? `morgen beginnt: ${next.text}` : `noch ${n} Tage bis ${next.text}`;
}

/** An die Sicherung erinnern: 30 Tage nach dem letzten Export (oder dem ersten Start), höchstens täglich */
function backupDue(lastExport, baseline, lastNag, today) {
  const since = lastExport || baseline;
  return !!since && daysBetween(since, today) >= 30 && lastNag !== today;
}

/** Feiertage und Schulferien eines Bundeslands, die in den Zeitraum [from, to] fallen */
function holidaysIn(data, region, from, to = from) {
  if (!region) return { holidays: [], vacations: [] };
  return {
    holidays: data.public.filter(([day, , where]) => day >= from && day <= to && (where === "*" || where.split(",").includes(region)))
      .map(([day, name]) => ({ day, name })),
    vacations: (data.school[region] || []).filter(([start, end]) => start <= to && end >= from)
      .map(([start, end, name]) => ({ from: start, to: end, name })),
  };
}

if (typeof module !== "undefined") {
  module.exports = {
    holidaysIn,
    SCHEMA, PRESETS, CATEGORY_COLORS, DEFAULT_CATEGORIES, REPEATS, REMINDERS, PLAN_DAYS, PLAN_MAX, isTime, cleanEntry, migrate,
    occurrences, weekAgenda, reminderDate, notificationId, planReminders, upsertEntry, removeEntry, skipOccurrence,
    toggleDone, setWeekNote, openTasks, carryToToday, searchPlanner, planDigest, countdown, backupDue, cleanMark, marksOn, layoutMarks, upsertMark, removeMark,
  };
}
