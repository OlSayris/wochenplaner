/* Einstellungen, Sichern/Importieren, App-Updates und Start der App. */
"use strict";

async function showNotifyState() {
  const s = await Notify.status();
  $("#morningOn").checked = !!state.morningTime;
  $("#morningWrap").hidden = !state.morningTime;
  $("#morningTime").value = state.morningTime;
  $("#btnAllow").hidden = !s.supported || s.granted;
  $("#btnExact").hidden = !s.supported || s.exact;
  $("#btnTest").hidden = !s.supported;
  $("#sumNotif").textContent = !s.supported ? "Nur in der App" : s.granted ? "An" : "Aus";
  $("#notifState").textContent = !s.supported ? "Benachrichtigungen gibt es nur in der Android-App."
    : !s.granted ? "Ausgeschaltet: Erinnerungen kommen nicht an."
    : !s.exact ? "Eingeschaltet, aber Android darf sie verzögern."
    : "Eingeschaltet.";
}

function showHolidayState() {
  $("#holidayState").value = state.holidayState;
  $("#sumHoliday").textContent = HOLIDAY_DATA.states[state.holidayState] || "Aus";
}

const backupLabel = (name) => {
  const [day, ...tag] = name.replace(/\.json$/, "").split("_");
  return `${shortDate(day)}${day.slice(0, 4)}${tag.length ? ` (${tag.join(" ").replaceAll("-", " ")})` : ""}`;
};

const EXPORT_KEY = "wochenplaner-export", BASE_KEY = "wochenplaner-export-basis", NAG_KEY = "wochenplaner-export-erinnert";

function showExportState() {
  const last = localStorage.getItem(EXPORT_KEY);
  $("#sumData").textContent = last ? `Zuletzt ${shortDate(last)}${last.slice(0, 4)}` : "Noch nie";
}

/** Beim Start: nach 30 Tagen ohne Sicherung außerhalb des Handys daran erinnern */
function remindBackup() {
  const today = dayKey(new Date());
  if (!localStorage.getItem(BASE_KEY)) localStorage.setItem(BASE_KEY, today);
  if (Store.isBroken() || !(state.entries.length || state.marks.length)) return;
  if (!backupDue(localStorage.getItem(EXPORT_KEY) || "", localStorage.getItem(BASE_KEY), localStorage.getItem(NAG_KEY) || "", today)) return;
  localStorage.setItem(NAG_KEY, today);
  toast("Sichere deine Daten außerhalb des Handys", { label: "Jetzt sichern", run: exportData });
}

async function openMenu() {
  showExportState();
  $("#allDayTime").value = state.allDayTime;
  showHolidayState();
  for (const d of document.querySelectorAll("details.set")) d.open = false;   // immer mit der Übersicht beginnen
  $("#sumColors").replaceChildren(...CATEGORY_COLORS.map((c) => {
    const dot = el("span", { class: "dot" });
    dot.style.setProperty("--c", c);
    return dot;
  }));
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
    localStorage.setItem(EXPORT_KEY, dayKey(new Date()));   // erst nach gelungenem Teilen
    showExportState();
  } catch (err) {
    if (!/cancel/i.test(String(err && err.message))) toast("Export nicht möglich");
  }
}

function initMenu() {
  const region = $("#holidayState");
  region.append(...Object.entries(HOLIDAY_DATA.states).sort((a, b) => a[1].localeCompare(b[1], "de"))
    .map(([code, name]) => el("option", { value: code, text: name })));
  region.addEventListener("change", () => { commit({ ...state, holidayState: region.value }); showHolidayState(); });
  $("#btnMenu").addEventListener("click", openMenu);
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
  $("#morningOn").addEventListener("change", async (e) => {
    commit({ ...state, morningTime: e.target.checked ? "07:00" : "" });
    if (e.target.checked && Notify.supported) {
      if (!(await Notify.request())) toast("Benachrichtigungen sind nicht erlaubt");
      scheduleSync();   // erst jetzt ist die Erlaubnis da
    }
    await showNotifyState();
  });
  $("#morningTime").addEventListener("change", (e) => { if (isTime(e.target.value)) commit({ ...state, morningTime: e.target.value }); });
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
  $("#btnUpdate").addEventListener("click", () => Updater.check(true));
}

/** Beim Zurückkehren: „heute“ kann sich geändert haben, Planungsfenster nachschieben */
function onResume() {
  if (document.visibilityState !== "visible") return syncNow();   // vor dem Schlafen nichts liegen lassen
  if (!book.busy && !document.querySelector("dialog[open]")) book.show(book.monday);
  scheduleSync();
  Updater.check(false);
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
  initSearch();
  book.show(mondayOf(dayKey(new Date())));
  initAndroid();
  if (loaded.message) toast(loaded.message);
  else remindBackup();
  $("#version").textContent = window.APP_VERSION ? `Version ${window.APP_VERSION}` : "Testversion im Browser";
  document.addEventListener("visibilitychange", onResume);
  scheduleSync();
  await Updater.start();   // erst jetzt: Daten geladen und Blatt gezeichnet
  Updater.check(false);
})();
