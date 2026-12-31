/* Datumsfunktionen (rein, ohne DOM). Tage sind immer lokale Kalendertage "YYYY-MM-DD".
   Bewusst kein toISOString() und kein +7×24h: beides verschiebt Tage bei Zeitzone und Sommerzeit. */
"use strict";

const WEEKDAYS_SHORT = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
const WEEKDAYS_LONG = ["Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag", "Sonntag"];
const MONTHS = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];

const pad2 = (n) => String(n).padStart(2, "0");
const dayKey = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

/** "YYYY-MM-DD" (+ optional "HH:MM") → lokales Date. Mittags als Standard: sicher vor Zeitumstellungen. */
function parseDay(key, time) {
  const [y, m, d] = key.split("-").map(Number);
  const [h, min] = time ? time.split(":").map(Number) : [12, 0];
  return new Date(y, m - 1, d, h, min, 0, 0);
}

/** Gültiger Kalendertag im Format YYYY-MM-DD? (30.02. ist keiner) */
const isDayKey = (s) => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && dayKey(parseDay(s)) === s;

function addDays(key, n) {
  const d = parseDay(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** Ganze Kalendertage von a bis b (b − a) */
function daysBetween(a, b) {
  const utc = (k) => { const [y, m, d] = k.split("-").map(Number); return Date.UTC(y, m - 1, d); };
  return Math.round((utc(b) - utc(a)) / 86400000);
}

/** 0 = Montag … 6 = Sonntag */
const weekdayIndex = (key) => (parseDay(key).getDay() + 6) % 7;

/** Montag der Woche, in der der Tag liegt */
const mondayOf = (key) => addDays(key, -weekdayIndex(key));

const weekDays = (monday) => Array.from({ length: 7 }, (_, i) => addDays(monday, i));

/** ISO-8601-Kalenderwoche: die Woche gehört zu dem Jahr, in dem ihr Donnerstag liegt */
function isoWeek(key) {
  const thursday = addDays(mondayOf(key), 3);
  const year = Number(thursday.slice(0, 4));
  return { year, week: Math.floor(daysBetween(`${year}-01-01`, thursday) / 7) + 1 };
}

const weekId = (key) => { const { year, week } = isoWeek(key); return `${year}-W${pad2(week)}`; };

/** "Dezember 2026" bzw. "Dezember 2026 / Januar 2027" für die Kopfzeile */
function weekTitle(monday) {
  const a = parseDay(monday), b = parseDay(addDays(monday, 6));
  const first = `${MONTHS[a.getMonth()]}`, last = `${MONTHS[b.getMonth()]}`;
  const short = (m) => (m.length > 4 ? m.slice(0, 3) : m);   // zwei Monate: gekürzt, passt neben die Knöpfe
  if (a.getFullYear() !== b.getFullYear()) return `${short(first)} ${a.getFullYear()} / ${short(last)} ${b.getFullYear()}`;
  if (a.getMonth() !== b.getMonth()) return `${short(first)} / ${short(last)} ${b.getFullYear()}`;
  return `${first} ${a.getFullYear()}`;
}

/** Monate weiterzählen; fehlt der Tag im Zielmonat (31. / 29.02.), gilt der letzte Tag des Monats */
function addMonthsClamped(key, n) {
  const [y, m, d] = key.split("-").map(Number);
  const first = new Date(y, m - 1 + n, 1, 12);
  const last = new Date(first.getFullYear(), first.getMonth() + 1, 0, 12).getDate();
  return dayKey(new Date(first.getFullYear(), first.getMonth(), Math.min(d, last), 12));
}

if (typeof module !== "undefined") {
  module.exports = {
    WEEKDAYS_SHORT, WEEKDAYS_LONG, MONTHS, dayKey, parseDay, isDayKey, addDays, daysBetween, weekdayIndex,
    mondayOf, weekDays, isoWeek, weekId, weekTitle, addMonthsClamped,
  };
}
