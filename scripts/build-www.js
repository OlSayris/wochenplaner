// Kopiert die App nach www/ (für Capacitor) und setzt die Versionsnummer aus package.json ein.
// package.json ist die einzige Quelle der Version.
const fs = require("fs");
const path = require("path");

const root = path.join(__dirname, "..");
const out = path.join(root, "www");
const FILES = ["index.html", "app.css", "js/dates.js", "js/data.js", "js/store.js", "js/notify.js", "js/book.js", "js/page.js",
  "js/holidays.js", "js/calendar.js", "js/app.js", "js/update.js", "js/search.js", "js/menu.js", ...["leinen", "papier", "baendchen", "urlaub", "feiertag", "krank", "frei", "homeoffice", "geburtstag", "arzt", "schule", "sport", "reise", "einkauf", "arbeit", "familie", "haustier", "auto", "party"].map((n) => `img/${n}.webp`), "fonts/atkinson-400.woff2", "fonts/atkinson-700.woff2", "fonts/OFL-LICENSE.txt"];
const PLACEHOLDER = 'window.APP_VERSION = "";';
const { version } = require("../package.json");

fs.rmSync(out, { recursive: true, force: true });
for (const f of FILES) {
  fs.mkdirSync(path.dirname(path.join(out, f)), { recursive: true });
  fs.copyFileSync(path.join(root, f), path.join(out, f));
}
// Jedes eingebundene Skript muss mitkopiert worden sein
const html = fs.readFileSync(path.join(out, "index.html"), "utf8");
for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) if (!FILES.includes(src)) throw new Error(`build-www: ${src} fehlt in FILES`);

const storePath = path.join(out, "js/store.js");
const store = fs.readFileSync(storePath, "utf8");
if (!store.includes(PLACEHOLDER)) throw new Error("Platzhalter für APP_VERSION in js/store.js nicht gefunden");
fs.writeFileSync(storePath, store.replace(PLACEHOLDER, `window.APP_VERSION = "${version}";`));

// APK: Ältere Android-WebViews fügen Capacitors Brücke als Inline-Skript ein – deshalb dort 'unsafe-inline'
if (!html.includes("script-src 'self';")) throw new Error("CSP script-src in index.html nicht gefunden");
fs.writeFileSync(path.join(out, "index.html"), html.replace("script-src 'self';", "script-src 'self' 'unsafe-inline';"));
console.log(`www/ gebaut, Version ${version}`);
