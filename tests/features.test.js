"use strict";
const test = require("node:test");
const assert = require("node:assert");
const D = require("../js/dates.js");
const M = require("../js/data.js");

const entry = (over) => M.cleanEntry({ id: "a", title: "Zahnarzt", date: "2026-12-29", ...over });
const state = (over = {}) => ({ ...M.migrate({}), ...over });

test("alte Daten bekommen die neuen Felder, neue bleiben erhalten", () => {
  assert.strictEqual(entry({}).sticker, "");
  assert.strictEqual(entry({ sticker: "Arzt" }).sticker, "Arzt");
  assert.strictEqual(entry({ sticker: "<x>" }).sticker, "");
  assert.strictEqual(M.migrate({}).morningTime, "");
  assert.strictEqual(M.migrate({ morningTime: "07:00" }).morningTime, "07:00");
});

test("Suche: Serien mit nächstem Termin, Kommende zuerst, auch Markierungen und Notizen", () => {
  const s = state({
    entries: [entry({ id: "1" }), entry({ id: "2", title: "Sport", note: "beim Zahnarzt vorbei", date: "2026-12-01", repeat: "weekly" })],
    marks: [{ id: "m", from: "2027-02-01", to: "2027-02-05", text: "Zahnarzt Urlaub", color: 0 }],
    notes: { "2026-W53": "Zahnarzt anrufen" },
  });
  const hits = M.searchPlanner(s, "zahnARZT", "2026-12-31");
  assert.deepStrictEqual(hits.map((h) => h.day), ["2027-01-05", "2027-02-01", "2026-12-29", "2026-12-28"]);
  assert.deepStrictEqual(M.searchPlanner(s, "  ", "2026-12-31"), []);
  const far = state({ entries: [entry({ title: "Pass", date: "2030-01-01" })] });
  assert.strictEqual(M.searchPlanner(far, "pass", "2026-12-31")[0].day, "2030-01-01");
});

test("Offene Aufgaben: nur ohne Uhrzeit, ohne Serie, nicht abgehakt", () => {
  const s = state({ entries: [
    entry({ id: "alt", date: "2026-12-20" }), entry({ id: "neu" }), entry({ id: "termin", time: "10:00" }),
    entry({ id: "serie", repeat: "weekly" }), entry({ id: "fertig", done: { "2026-12-29": true } }),
  ] });
  const ids = (monday) => M.openTasks(s, monday, "2026-12-31").map((e) => e.id);
  assert.deepStrictEqual(ids("2026-12-28"), ["alt", "neu"]);   // aktuelle Woche: auch Älteres
  assert.deepStrictEqual(ids("2026-12-14"), ["alt"]);          // alte Woche: nur diese
  assert.deepStrictEqual(ids("2027-01-04"), []);
  assert.deepStrictEqual(M.openTasks(state({ entries: [entry({ date: "2026-12-01" })] }), "2026-12-28", "2026-12-31"), []);   // älter als 14 Tage
  const moved = M.carryToToday(s, "2026-12-28", "2026-12-31");
  assert.deepStrictEqual(moved.entries.filter((e) => e.date === "2026-12-31").map((e) => e.id), ["alt", "neu"]);
  assert.strictEqual(s.entries[0].date, "2026-12-20");
});

test("Morgenübersicht: nur Tage mit Offenem, vergangene Uhrzeit entfällt", () => {
  const s = state({ morningTime: "07:00", entries: [entry({ id: "h", date: "2026-12-31" }), entry({ id: "m", date: "2027-01-02", time: "10:00" })],
    marks: [{ id: "u", from: "2027-01-03", to: "2027-01-03", text: "Urlaub", color: 1 }] });
  const plan = M.planDigest(s, D.parseDay("2026-12-31", "08:00"));
  assert.deepStrictEqual(plan.map((p) => [p.day, p.title]), [["2027-01-02", "Heute: 1 Eintrag"], ["2027-01-03", "Heute: Urlaub"]]);
  assert.strictEqual(plan[0].body, "10:00 Zahnarzt");
  assert.strictEqual(M.planDigest(s, D.parseDay("2026-12-31", "06:00")).length, 3);
  assert.deepStrictEqual(M.planDigest(state({ entries: s.entries }), D.parseDay("2026-12-31", "06:00")), []);
});

test("Countdown bis Urlaub oder Reise", () => {
  const marks = [{ id: "r", from: "2027-01-12", to: "2027-01-15", text: "Reise", color: 3 }, { id: "a", from: "2027-01-01", to: "2027-01-01", text: "Arzt", color: 0 }];
  assert.strictEqual(M.countdown(state({ marks }), "2026-12-31"), "noch 12 Tage bis Reise");
  assert.strictEqual(M.countdown(state({ marks }), "2027-01-11"), "morgen beginnt: Reise");
  assert.strictEqual(M.countdown(state({ marks }), "2027-01-12"), "");
});

test("Sicherungs-Erinnerung nach 30 Tagen, höchstens einmal am Tag", () => {
  assert.strictEqual(M.backupDue("2026-12-01", "", "", "2026-12-31"), true);
  assert.strictEqual(M.backupDue("2026-12-02", "", "", "2026-12-31"), false);
  assert.strictEqual(M.backupDue("", "2026-11-01", "2026-12-31", "2026-12-31"), false);
  assert.strictEqual(M.backupDue("", "2026-11-01", "2026-12-30", "2026-12-31"), true);
});
