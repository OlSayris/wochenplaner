/* Einstellungen, Sichern/Importieren, App-Updates und Start der App. */
"use strict";

const REPO = "OlSayris/wochenplaner";

async function showNotifyState() {
  const s = await Notify.status();
  $("#btnAllow").hidden = !s.supported || s.granted;
  $("#btnExact").hidden = !s.supported || s.exact;
  $("#btnTest").hidden = !s.supported;
  $("#notifState").textContent = !s.supported ? "Benachrichtigungen gibt es nur in der Android-App."
    : !s.granted ? "Ausgeschaltet: Erinnerungen kommen nicht an."
    : !s.exact ? "Eingeschaltet, aber Android darf sie verzögern."
    : "Eingeschaltet.";
}

const backupLabel = (name) => {
  const [day, ...tag] = name.replace(/\.json$/, "").split("_");
  return `${shortDate(day)}${day.slice(0, 4)}${tag.length ? ` (${tag.join(" ").replaceAll("-", " ")})` : ""}`;
};

async function openMenu() {
  $("#allDayTime").value = state.allDayTime;
  $("#catNames").replaceChildren(...state.categories.map((name, i) => {
    const input = el("input", { maxlength: "24", "aria-label": `Name für Farbe ${i + 1}` });
    input.value = name;
    input.addEventListener("change", () => commit(migrate({ ...state, categories: state.categories.map((c, j) => (j === i ? input.value : c)) })));
    const dot = el("span", { class: "dot" });
    dot.style.setProperty("--c", CATEGORY_COLORS[i]);
    return el("label", { class: "catrow" }, dot, input);
  }));
  $("#menuDlg").showModal();
  const names = await Store.listBackups();
  $("#backupList").replaceChildren(el("option", { value: "", text: names.length ? "Stand auswählen" : "Noch keine Sicherung" }),
    ...names.map((n) => el("option", { value: n, text: backupLabel(n) })));
  await showNotifyState();
}

async function replaceData(raw) {
  try {
    state = await Store.replace(state, raw);
    book.show(book.monday);
    scheduleSync();
    $("#menuDlg").close();
    toast("Daten übernommen. Der vorige Stand ist als Sicherung gespeichert.");
  } catch (err) {
    console.warn(err);
    toast("Übernehmen nicht möglich. Deine Daten wurden nicht geändert.");
  }
}

async function exportData() {
  const name = `wochenplaner-${dayKey(new Date())}.json`, json = Store.serialize(state);
  try {
    if (PLUGINS.Filesystem && PLUGINS.Share) {
      const { uri } = await PLUGINS.Filesystem.writeFile({ path: name, data: json, directory: "CACHE", encoding: "utf8" });
      await PLUGINS.Share.share({ title: name, files: [uri] });
    } else {
      const a = el("a", { href: URL.createObjectURL(new Blob([json], { type: "application/json" })), download: name });
      a.click();
      URL.revokeObjectURL(a.href);
    }
  } catch (err) {
    if (!/cancel/i.test(String(err && err.message))) toast("Export nicht möglich");
  }
}

/* ---------- Updates über GitHub-Releases ---------- */
let apkUrl = `https://github.com/${REPO}/releases/latest/download/wochenplaner.apk`;
const newer = (a, b) => {
  const x = a.split(".").map(Number), y = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

async function checkUpdate(manual) {
  if (!NATIVE) { if (manual) toast("Updates gibt es nur in der Android-App"); return; }
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { cache: "no-store" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const release = await r.json(), latest = String(release.tag_name || "").replace(/^v/, "");
    if (latest && newer(latest, window.APP_VERSION)) {
      const asset = (release.assets || []).find((a) => a.name === `wochenplaner-${latest}.apk`);
      if (asset) apkUrl = asset.browser_download_url;
      $("#updText").textContent = `Version ${latest} ist da`;
      $("#updBar").hidden = false;
      if (manual) $("#menuDlg").close();
    } else if (manual) toast(`Du hast die neueste Version (${window.APP_VERSION})`);
  } catch (err) {
    console.warn(err);
    if (manual) toast("Update-Prüfung nicht möglich. Bist du online?");
  }
}

function showTab(name) {
  for (const t of document.querySelectorAll("[data-tab]")) t.setAttribute("aria-selected", t.dataset.tab === name);
  for (const p of document.querySelectorAll("[data-panel]")) p.hidden = p.dataset.panel !== name;
}

function initMenu() {
  $("#btnMenu").addEventListener("click", openMenu);
  for (const t of document.querySelectorAll("[data-tab]")) t.addEventListener("click", () => showTab(t.dataset.tab));
  $("#btnAllow").addEventListener("click", async () => {
    if (!(await Notify.request())) toast("Bitte in den Android-Einstellungen unter Apps, Wochenplaner, Benachrichtigungen einschalten");
    scheduleSync();
    await showNotifyState();
  });
  $("#btnExact").addEventListener("click", () => Notify.openExactSettings());
  $("#btnTest").addEventListener("click", async () => {
    toast((await Notify.test()) ? "Kommt in 5 Sekunden" : "Benachrichtigungen sind nicht erlaubt");
    await showNotifyState();
  });
  $("#allDayTime").addEventListener("change", (e) => { if (isTime(e.target.value)) commit({ ...state, allDayTime: e.target.value }); });
  $("#btnExport").addEventListener("click", exportData);
  $("#fileImport").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (file && confirm("Alle Einträge durch die Datei ersetzen?")) await replaceData(await file.text());
  });
  $("#backupList").addEventListener("change", async (e) => {
    const name = e.target.value;
    e.target.value = "";
    if (name && confirm(`Alle Einträge auf den Stand vom ${backupLabel(name)} zurücksetzen?`)) await replaceData(await Store.readBackup(name));
  });
  $("#btnUpdate").addEventListener("click", () => checkUpdate(true));
  $("#updBtn").addEventListener("click", () => {   // Capacitor öffnet externe Links im Browser → APK laden → installieren
    toast("Download startet. Danach die APK öffnen und „Aktualisieren“ tippen.");
    setTimeout(() => { location.href = apkUrl; }, 600);
  });
}

/** Beim Zurückkehren: „heute“ kann sich geändert haben, Planungsfenster nachschieben */
function onResume() {
  if (document.visibilityState !== "visible") return syncNow();   // vor dem Schlafen nichts liegen lassen
  if (!book.busy && !document.querySelector("dialog[open]")) book.show(book.monday);
  scheduleSync();
  checkUpdate(false);
}

function initAndroid() {
  const App = PLUGINS.App;
  if (App) App.addListener("backButton", () => {
    const dialog = topDialog();
    if (dialog) dialog.close();
    else App.exitApp();
  });
  Notify.onTap(({ day }) => {
    if (!isDayKey(day)) return;
    for (const d of document.querySelectorAll("dialog[open]")) d.close();
    book.show(mondayOf(day));
  });
}

(async () => {
  const loaded = await Store.load();   // erst laden, dann zeichnen und Eingaben annehmen
  state = loaded.state;
  initEntryDialog();
  initNavigation();
  initMenu();
  book.show(mondayOf(dayKey(new Date())));
  initAndroid();
  if (loaded.message) toast(loaded.message);
  $("#version").textContent = window.APP_VERSION ? `Version ${window.APP_VERSION}` : "Testversion im Browser";
  document.addEventListener("visibilitychange", onResume);
  scheduleSync();
  checkUpdate(false);
})();
