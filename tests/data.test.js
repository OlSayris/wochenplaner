"use strict";
const test = require("node:test");
const assert = require("node:assert");
const D = require("../js/dates.js");
const M = require("../js/data.js");

const entry = (over = {}) => M.cleanEntry({ id: "a", title: "Test", date: "2026-12-30", ...over });
const stateWith = (...entries) => ({ ...M.migrate({}), entries });

test("Montag und ISO-Kalenderwoche am Jahreswechsel (KW 53)", () => {
  assert.strictEqual(D.mondayOf("2026-12-30"), "2026-12-28");
  assert.deepStrictEqual(D.isoWeek("2027-01-03"), { year: 2026, week: 53 });
  assert.deepStrictEqual(D.isoWeek("2027-01-04"), { year: 2027, week: 1 });
  assert.strictEqual(D.weekTitle("2026-12-28"), "Dezember 2026 / Januar 2027");
});

test("Tage zählen über die Zeitumstellung", () => {
  assert.strictEqual(D.addDays("2027-03-27", 1), "2027-03-28");
  assert.strictEqual(D.addDays("2027-03-28", 1), "2027-03-29");
  assert.strictEqual(D.daysBetween("2027-03-01", "2027-04-01"), 31);
});

test("ungültige Daten werden verworfen", () => {
  assert.strictEqual(D.isDayKey("2027-02-30"), false);
  assert.strictEqual(entry({ title: "  " }), null);
  assert.strictEqual(entry({ date: "heute" }), null);
  assert.strictEqual(entry({ reminder: "" }).reminder, null);
  assert.strictEqual(entry({ reminder: null }).reminder, null);
  assert.strictEqual(entry({ reminder: "0" }).reminder, 0);
  assert.strictEqual(M.migrate(null).entries.length, 0);
});

test("wöchentliche Serie mit Ende und ausgelassenem Termin", () => {
  const e = entry({ repeat: "weekly", until: "2027-01-20", skip: { "2027-01-06": true } });
  assert.deepStrictEqual(M.occurrences(e, "2027-01-01", "2027-12-31"), ["2027-01-13", "2027-01-20"]);
});

test("monatlich am 31. und jährlich am 29.02. nehmen den letzten Tag des Monats", () => {
  const monthly = entry({ date: "2027-01-31", repeat: "monthly" });
  assert.deepStrictEqual(M.occurrences(monthly, "2027-02-01", "2027-04-30"), ["2027-02-28", "2027-03-31", "2027-04-30"]);
  const yearly = entry({ date: "2028-02-29", repeat: "yearly" });
  assert.deepStrictEqual(M.occurrences(yearly, "2029-01-01", "2029-12-31"), ["2029-02-28"]);
});

test("Wochenansicht sortiert ganztägig vor Uhrzeit", () => {
  const s = stateWith(entry({ id: "1", time: "14:00", title: "B" }), entry({ id: "2", title: "A" }));
  assert.deepStrictEqual(M.weekAgenda(s, "2026-12-28")["2026-12-30"].map((e) => e.id), ["2", "1"]);
});

test("Erinnerungen: nur Zukunft, nicht Erledigtes, Vortag kalendarisch", () => {
  const now = new Date(2026, 11, 30, 12, 0);
  const past = entry({ id: "p", time: "11:00", reminder: 0 });
  const soon = entry({ id: "s", time: "13:00", reminder: 30 });
  const done = entry({ id: "d", time: "13:00", reminder: 0, done: { "2026-12-30": true } });
  const dayBefore = entry({ id: "v", date: "2027-01-02", reminder: 1440 });
  const plan = M.planReminders(stateWith(past, soon, done, dayBefore), now);
  assert.deepStrictEqual(plan.map((p) => p.entryId), ["s", "v"]);
  assert.strictEqual(plan[0].at.getTime(), new Date(2026, 11, 30, 12, 30).getTime());
  assert.strictEqual(plan[1].at.getTime(), new Date(2027, 0, 1, 9, 0).getTime());
});

test("Erinnerungen sind begrenzt und haben eindeutige int-IDs", () => {
  const s = stateWith(entry({ repeat: "daily", reminder: 0, time: "18:00" }));
  const plan = M.planReminders(s, new Date(2026, 11, 30, 12, 0), { max: 50 });
  assert.strictEqual(plan.length, 50);
  assert.strictEqual(new Set(plan.map((p) => p.id)).size, 50);
  assert.ok(plan.every((p) => Number.isInteger(p.id) && p.id > 0 && p.id < 2 ** 31));
});

test("Abhaken und Übernehmen verändern den alten Zustand nicht", () => {
  const s = stateWith(entry({ id: "1" }), entry({ id: "2", done: { "2026-12-30": true } }), entry({ id: "3", repeat: "weekly" }));
  const moved = M.carryOver(s, "2026-12-28", "2026-12-31");
  assert.deepStrictEqual(M.carryOver(s, "2026-12-28", "2026-12-30"), s);   // heute und später bleibt stehen
  assert.deepStrictEqual(moved.entries.map((e) => e.date), ["2027-01-06", "2026-12-30", "2026-12-30"]);
  assert.strictEqual(s.entries[0].date, "2026-12-30");
  const toggled = M.toggleDone(M.toggleDone(s, "1", "2026-12-30"), "1", "2026-12-30");
  assert.deepStrictEqual(toggled.entries[0].done, {});
});

test("Wochennotiz: leer wird entfernt", () => {
  const s = M.setWeekNote(M.migrate({}), "2026-W53", "Milch");
  assert.strictEqual(s.notes["2026-W53"], "Milch");
  assert.deepStrictEqual(M.setWeekNote(s, "2026-W53", "  ").notes, {});
  assert.strictEqual(M.migrate(JSON.parse(JSON.stringify(s))).notes["2026-W53"], "Milch");
});

test("Markierungen: Grenzen drehen, Balken je Woche ohne Überlappung", () => {
  let s = M.upsertMark(M.migrate({}), { id: "u", from: "2027-03-05", to: "2027-02-27", text: " Urlaub ", color: 1 });
  s = M.upsertMark(s, { id: "m", from: "2027-03-03", to: "2027-03-03", text: "Messe" });
  s = M.upsertMark(s, { id: "x", from: "2027-03-07", to: "2027-03-20" });
  assert.strictEqual(s.marks[0].from, "2027-02-27");
  assert.strictEqual(s.marks[0].text, "Urlaub");
  assert.deepStrictEqual(M.layoutMarks(s.marks, "2027-03-01").map((b) => [b.mark.id, b.start, b.end, b.lane]),
    [["u", 0, 4, 0], ["m", 2, 2, 1], ["x", 6, 6, 0]]);
  assert.deepStrictEqual(M.marksOn(s, "2027-03-03").map((m) => m.id), ["u", "m"]);
  assert.strictEqual(M.removeMark(s, "u").marks.length, 2);
  assert.strictEqual(M.migrate(JSON.parse(JSON.stringify(s))).marks.length, 3);
});

test("Einzeltermin kennt keine ausgelassenen Tage (früher Serie)", () => {
  const e = entry({ repeat: "none", skip: { "2026-12-30": true } });
  assert.deepStrictEqual(M.occurrences(e, "2026-12-30", "2026-12-30"), ["2026-12-30"]);
});

test("Benutzerdefiniert: nur die gewählten Wochentage ab Start, ungültige Angaben fallen auf den Starttag", () => {
  const e = M.cleanEntry({ id: "w", title: "Sport", date: "2026-12-30", repeat: "weekdays", weekdays: [4, 0, 4, 9], skip: { "2027-01-04": true } });
  assert.deepStrictEqual(e.weekdays, [0, 4]);
  assert.deepStrictEqual(M.occurrences(e, "2026-12-28", "2027-01-10"), ["2027-01-01", "2027-01-08"]);
  assert.deepStrictEqual(M.cleanEntry({ ...e, weekdays: [] }).weekdays, [2]);
});

test("Feiertage gelten landesweit oder nur im Land, Ferien nach Zeitraum", () => {
  const { holidaysIn } = require("../js/data.js");
  const data = require("../js/holidays.js");
  const names = (region, from, to) => holidaysIn(data, region, from, to).holidays.map((h) => h.name);
  assert.ok(names("DE-BY", "2027-01-06").includes("Heilige Drei Könige"));
  assert.deepStrictEqual(names("DE-BE", "2027-01-06"), []);
  assert.ok(names("DE-BE", "2030-12-25").length === 1);
  assert.strictEqual(holidaysIn(data, "DE-BY", "2027-03-25").vacations[0].name, "Osterferien");
  assert.deepStrictEqual(names("", "2027-01-01"), []);
});
