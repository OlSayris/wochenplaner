/* Speichern, Laden und automatische Sicherungen.
   Android: Datei im App-Datenordner (maßgeblich) + Ordner „backups“. Browser (Test): localStorage.
   Eine vorhandene, aber unlesbare Daten-Datei wird nie überschrieben. */
"use strict";

const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
const PLUGINS = (NATIVE && window.Capacitor.Plugins) || {};
window.APP_VERSION = "";   // wird beim APK-Build durch scripts/build-www.js gesetzt

const Store = (() => {
  const KEY = "wochenplaner-data", FILE = "wochenplaner.json", BACKUPS_KEY = "wochenplaner-backups";
  const VERSION_KEY = "wochenplaner-version", KEEP = 10;
  const FS = PLUGINS.Filesystem;
  let broken = false, queue = Promise.resolve();

  const serialize = (state) => JSON.stringify({ schemaVersion: SCHEMA, ...state });
  const webBackups = () => { try { return JSON.parse(localStorage.getItem(BACKUPS_KEY) || "{}"); } catch { return {}; } };

  const backups = FS ? {
    async list() {
      try {
        const r = await FS.readdir({ path: "backups", directory: "DATA" });
        return r.files.map((f) => f.name || f).filter((n) => n.endsWith(".json")).sort().reverse();
      } catch { return []; }   // Ordner gibt es noch nicht
    },
    async read(name) { return (await FS.readFile({ path: `backups/${name}`, directory: "DATA", encoding: "utf8" })).data; },
    async write(name, raw) { await FS.writeFile({ path: `backups/${name}`, data: raw, directory: "DATA", encoding: "utf8", recursive: true }); },
    async remove(name) { await FS.deleteFile({ path: `backups/${name}`, directory: "DATA" }); },
  } : {
    async list() { return Object.keys(webBackups()).sort().reverse(); },
    async read(name) { return webBackups()[name]; },
    async write(name, raw) { localStorage.setItem(BACKUPS_KEY, JSON.stringify({ ...webBackups(), [name]: raw })); },
    async remove(name) { const { [name]: _gone, ...rest } = webBackups(); localStorage.setItem(BACKUPS_KEY, JSON.stringify(rest)); },
  };

  async function backup(raw, tag) {
    try {
      await backups.write(`${dayKey(new Date())}${tag ? `_${tag}` : ""}.json`, raw);
      for (const name of (await backups.list()).slice(KEEP)) await backups.remove(name);
    } catch (err) { console.warn("Sicherung fehlgeschlagen", err); }   // darf Start und Speichern nicht blockieren
  }

  /** Gelesenen Text prüfen und umwandeln; wirft bei Unsinn */
  function parse(raw) {
    const data = JSON.parse(raw);
    if (!data || !Array.isArray(data.entries)) throw new Error("Keine Planer-Daten");
    return migrate(data);
  }

  async function readRaw() {
    if (!FS) return localStorage.getItem(KEY);
    try { return (await FS.readFile({ path: FILE, directory: "DATA", encoding: "utf8" })).data; }
    catch (err) {
      if (/not exist|no such|not found/i.test(String(err && err.message))) return localStorage.getItem(KEY);
      throw err;
    }
  }

  async function newestBackup() {
    for (const name of await backups.list()) {
      try { return parse(await backups.read(name)); } catch (err) { console.warn("Sicherung unlesbar", name, err); }
    }
    return null;
  }

  /** → { state, message } */
  async function load() {
    let raw, state;
    try {
      raw = await readRaw();
      if (raw) state = parse(raw);
    } catch (err) {
      broken = true;
      console.warn("Daten nicht lesbar", err);
      return { state: migrate({}), message: "Daten nicht lesbar. Nichts wird überschrieben. Unter Einstellungen eine Sicherung wiederherstellen." };
    }
    if (!state) {
      const restored = await newestBackup();
      return restored ? { state: restored, message: "Daten aus der letzten Sicherung wiederhergestellt" } : { state: migrate({}), message: "" };
    }
    const version = window.APP_VERSION || "web", previous = localStorage.getItem(VERSION_KEY);
    if (previous && previous !== version) await backup(raw, `vor-${previous}`);   // Stand der alten Version
    const today = dayKey(new Date());
    if (!(await backups.list()).some((n) => n.startsWith(today))) await backup(raw);
    localStorage.setItem(VERSION_KEY, version);
    return { state, message: "" };
  }

  /** Schreibvorgänge nacheinander, damit sich zwei Speicherungen nicht überholen */
  function save(state) {
    if (broken) return Promise.resolve(false);
    const json = serialize(state);
    queue = queue.then(async () => {
      try {
        if (FS) await FS.writeFile({ path: FILE, data: json, directory: "DATA", encoding: "utf8" });
        else localStorage.setItem(KEY, json);
        return true;
      } catch (err) { console.warn("Speichern fehlgeschlagen", err); return false; }
    });
    return queue;
  }

  /** Bewusstes Ersetzen (Import, Wiederherstellen): vorher sichern, Sperre aufheben */
  async function replace(current, raw) {
    const next = parse(raw);
    if (!broken) await backup(serialize(current), "vor-Ersetzen");
    broken = false;
    await save(next);
    return next;
  }

  return { load, save, replace, serialize, listBackups: () => backups.list(), readBackup: (n) => backups.read(n) };
})();
