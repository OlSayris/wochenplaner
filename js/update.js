/* Updates aus den GitHub-Releases. Kleine Updates (Oberfläche und Funktionen) lädt die App selbst
   und startet mit „Neu starten“ neu; ändert sich der Android-Teil, braucht es die ganze APK. */
"use strict";

const newer = (a, b) => {
  const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};

/** Was ist zu tun? current = laufende Oberfläche, native = installierte APK, failed = gescheiterte Version */
function planUpdate(release, current, native, failed = "") {
  const version = String((release && release.tag_name) || "").replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+$/.test(version) || !newer(version, current)) return { kind: "none" };
  const asset = (name) => (release.assets || []).find((a) => a.name === name);
  const apk = asset(`wochenplaner-${version}.apk`), web = asset(`wochenplaner-web-${version}.zip`);
  const apkUrl = apk ? apk.browser_download_url : "";
  const minNative = (/^minNative:\s*(\d+\.\d+\.\d+)\s*$/m.exec(release.body || "") || [])[1];
  const checksum = (/^sha256:([0-9a-f]{64})$/.exec((web && web.digest) || "") || [])[1];
  const small = checksum && minNative && native && !newer(minNative, native) && version !== failed;
  return small ? { kind: "web", version, url: web.browser_download_url, checksum, apkUrl } : { kind: "apk", version, apkUrl };
}

const Updater = (() => {
  const LATEST = "https://api.github.com/repos/OlSayris/wochenplaner/releases/latest";
  const FALLBACK_APK = "https://github.com/OlSayris/wochenplaner/releases/latest/download/wochenplaner.apk";
  const FAILED = "wochenplaner-update-gescheitert";
  let phase = "idle";   // idle | checking | loading | ready | apk | error
  let plan = null, bundle = null;

  const plugin = () => PLUGINS.CapacitorUpdater;

  function bar(text, button, percent) {
    $("#updBar").hidden = false;
    $("#updText").textContent = text;
    $("#updBtn").hidden = !button;
    $("#updBtn").textContent = button || "";
    $("#updProg").hidden = percent === undefined;
    if (percent !== undefined) $("#updProg").value = percent;
  }

  const showReady = () => { phase = "ready"; bar(`Version ${plan.version} ist bereit`, "Neu starten"); };

  async function download() {
    phase = "loading";
    bar(`Version ${plan.version} wird geladen`, "", 0);
    try {
      const { bundles } = await plugin().list();   // schon geladen, aber noch nicht gestartet?
      bundle = bundles.find((b) => b.version === plan.version && (b.status === "pending" || b.status === "success"))
        || await plugin().download({ url: plan.url, version: plan.version, checksum: plan.checksum });
      showReady();
    } catch (err) {
      console.warn(err);
      phase = "error";
      bar("Update konnte nicht geladen werden", "Erneut versuchen");
    }
  }

  async function check(manual) {
    if (!NATIVE) { if (manual) toast("Updates gibt es nur in der Android-App"); return; }
    // Läuft schon etwas oder liegt bereit: nicht neu anfangen
    if (phase === "checking" || phase === "loading" || phase === "ready") { if (manual) $("#menuDlg").close(); return; }
    const before = phase;   // schlägt die Prüfung fehl, bleibt der Balken, wie er war
    phase = "checking";
    try {
      const response = await fetch(LATEST, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const native = plugin() ? (await plugin().current()).native : "";
      plan = planUpdate(await response.json(), window.APP_VERSION, native, localStorage.getItem(FAILED) || "");
    } catch (err) {
      console.warn(err);
      phase = before;
      if (manual) toast("Update-Prüfung nicht möglich. Bist du online?");
      return;
    }
    if (plan.kind === "none") {
      phase = "idle";
      $("#updBar").hidden = true;
      if (manual) toast(`Du hast die neueste Version (${window.APP_VERSION})`);
      return;
    }
    if (manual) $("#menuDlg").close();
    if (plan.kind === "web") return download();
    phase = "apk";
    bar(`Version ${plan.version} ist da`, "Aktualisieren");
  }

  async function restart() {
    bar("Wird neu gestartet", "");
    try {
      // Der Neustart bricht alles Laufende ab: erst fertig speichern und Erinnerungen planen
      if (!Store.isBroken()) {
        if (!(await Store.save(state))) throw new Error("Speichern fehlgeschlagen");
        await Notify.sync(state).catch(reportNotify);
      }
      await plugin().set({ id: bundle.id });
    } catch (err) {
      console.warn(err);
      showReady();
      toast("Neustart nicht möglich");
    }
  }

  function onButton() {
    if (phase === "ready") return restart();
    if (phase === "error") return download();
    if (phase !== "apk") return;   // während einer Prüfung nichts auslösen
    toast("Download startet. Danach die APK öffnen und „Aktualisieren“ tippen.");
    setTimeout(() => { location.href = plan.apkUrl || FALLBACK_APK; }, 600);   // Capacitor öffnet den Browser
  }

  /** Nach Start und erstem Zeichnen: diese Version für gut befinden, sonst rollt das Plugin zurück */
  async function start() {
    $("#updBtn").addEventListener("click", onButton);
    if (!NATIVE || !plugin()) return;
    try {
      await plugin().addListener("download", ({ percent }) => { if (phase === "loading") bar(`Version ${plan.version} wird geladen`, "", percent); });
      await plugin().notifyAppReady();
      const failed = await plugin().getFailedUpdate();
      if (failed && failed.bundle) {
        localStorage.setItem(FAILED, failed.bundle.version);
        toast(`Version ${failed.bundle.version} ließ sich nicht starten. Die vorige läuft weiter.`);
      }
    } catch (err) { console.warn(err); }
  }

  return { start, check };
})();

if (typeof module !== "undefined") module.exports = { newer, planUpdate };
