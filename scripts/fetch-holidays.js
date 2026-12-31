// Holt gesetzliche Feiertage und Schulferien (Deutschland) von openholidaysapi.org und schreibt js/holidays.js.
// Aufruf, wenn neue Jahre veröffentlicht sind: node scripts/fetch-holidays.js 2027 2030
const fs = require("fs");
const path = require("path");
const [first, last] = [Number(process.argv[2] || 2027), Number(process.argv[3] || 2030)];
const API = "https://openholidaysapi.org";

async function get(endpoint, params) {
  const url = `${API}/${endpoint}?${new URLSearchParams({ countryIsoCode: "DE", languageIsoCode: "DE", ...params })}`;
  const response = await fetch(url, { headers: { accept: "application/json" } });
  if (!response.ok) throw new Error(`${response.status} ${url}`);
  return response.json();
}
const name = (entry) => (entry.name.find((n) => n.language === "DE") || entry.name[0]).text;
const code = (s) => s.code.slice(0, 5);   // DE-BY-AU → DE-BY

(async () => {
  const states = Object.fromEntries((await get("Subdivisions", {})).map((s) => [s.code, name(s)]));
  const publicDays = new Map(), school = {};
  for (let year = first; year <= last; year++) {
    for (const h of await get("PublicHolidays", { validFrom: `${year}-01-01`, validTo: `${year}-12-31` })) {
      if (h.type !== "Public") continue;
      // Nur landesweit gültige Tage; örtliche (z. B. Augsburg) bleiben außen vor
      const where = h.nationwide ? "*" : [...new Set((h.subdivisions || []).filter((s) => s.code.length === 5).map(code))].sort().join(",");
      if (where) publicDays.set(`${h.startDate}|${name(h)}`, [h.startDate, name(h), where]);
    }
  }
  for (const state of Object.keys(states)) {
    const found = new Map();
    for (let year = first; year <= last; year++) {
      for (const h of await get("SchoolHolidays", { subdivisionCode: state, validFrom: `${year}-01-01`, validTo: `${year}-12-31` })) {
        found.set(`${h.startDate}|${h.endDate}`, [h.startDate, h.endDate, name(h)]);
      }
    }
    school[state] = [...found.values()].sort((a, b) => a[0].localeCompare(b[0]));
  }
  const data = { source: "openholidaysapi.org", fetched: new Date().toISOString().slice(0, 10), from: first, to: last, states,
    public: [...publicDays.values()].sort((a, b) => a[0].localeCompare(b[0])), school };
  fs.writeFileSync(path.join(__dirname, "..", "js", "holidays.js"),
    `/* Erzeugt von scripts/fetch-holidays.js – nicht von Hand ändern. */\n"use strict";\nconst HOLIDAY_DATA = ${JSON.stringify(data)};\nif (typeof module !== "undefined") module.exports = HOLIDAY_DATA;\n`);
  console.log("Länder:", Object.keys(states).length, "Feiertage:", data.public.length);
  for (const [state, list] of Object.entries(school)) {
    const summers = list.filter((h) => /Sommer/i.test(h[2])).map((h) => h[0].slice(0, 4));
    console.log(state, list.length, "letzter Beginn", list.length ? list[list.length - 1][0] : "-", "Sommer:", summers.join(" "));
  }
  console.log("Feiertage je Jahr:", [...Array(last - first + 1)].map((_, i) => `${first + i}:${data.public.filter((p) => p[0].startsWith(String(first + i))).length}`).join(" "));
})().catch((err) => { console.error(err.message); process.exit(1); });
