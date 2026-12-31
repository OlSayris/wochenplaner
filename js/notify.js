/* Handy-Benachrichtigungen über @capacitor/local-notifications (ohne Server, funktioniert offline
   und bei geschlossener App). Nach jeder Änderung werden alle geplanten Erinnerungen neu aufgebaut. */
"use strict";

const Notify = (() => {
  const LN = PLUGINS.LocalNotifications;
  const CHANNEL = "erinnerungen", ICON = "ic_stat_planner", TEST_ID = 0x7fffffff;
  let latest = null, running = null;

  async function status() {
    if (!LN) return { supported: false, granted: false, exact: false };
    const [perm, exact] = await Promise.all([LN.checkPermissions(), LN.checkExactNotificationSetting()]);
    return { supported: true, granted: perm.display === "granted", exact: exact.exact_alarm === "granted" };
  }

  async function request() {
    if (!LN) return false;
    const perm = await LN.requestPermissions();
    return perm.display === "granted";
  }

  async function openExactSettings() { if (LN) await LN.changeExactNotificationSetting(); }

  const channel = () => LN.createChannel({ id: CHANNEL, name: "Erinnerungen", description: "Termine aus dem Wochenplaner", importance: 5, visibility: 1, vibration: true });

  /* isExactNotification nur, wenn erlaubt – sonst öffnet das Plugin bei jedem Planen die Systemeinstellungen */
  const toNative = (r, exact) => ({
    id: r.id, title: r.title, body: r.body, channelId: CHANNEL, smallIcon: ICON, autoCancel: true,
    schedule: { at: r.at, allowWhileIdle: true }, isExactNotification: exact, extra: { day: r.day, entryId: r.entryId },
  });

  async function apply(state) {
    const s = await status();
    if (!s.granted) return;
    await channel();
    const pending = (await LN.getPending()).notifications.filter((n) => Number(n.id) !== TEST_ID);
    const now = new Date();
    const plan = [...planReminders(state, now), ...planDigest(state, now)];   // gemeinsam, sonst löscht eins das andere
    // Erst planen (gleiche ID ersetzt), dann nur Überholtes löschen: ein Abbruch dazwischen verliert nichts
    if (plan.length) await LN.schedule({ notifications: plan.map((r) => toNative(r, s.exact)) });
    const planned = new Set(plan.map((r) => r.id));
    const stale = pending.filter((n) => !planned.has(Number(n.id)));
    if (stale.length) await LN.cancel({ notifications: stale.map((n) => ({ id: n.id })) });
  }

  /** Immer nur ein Durchlauf gleichzeitig; kommt währenddessen ein neuer Stand, folgt genau ein weiterer */
  function sync(state) {
    if (!LN) return Promise.resolve();
    latest = state;
    if (!running) {
      running = (async () => {
        try {
          while (latest) { const next = latest; latest = null; await apply(next); }
        } finally { running = null; }
      })();
    }
    return running;
  }

  async function test() {
    if (!LN || !(await request())) return false;
    const s = await status();
    await channel();
    await LN.schedule({ notifications: [toNative({
      id: TEST_ID, title: "Wochenplaner", body: "So sieht eine Erinnerung aus.", at: new Date(Date.now() + 5000), day: dayKey(new Date()), entryId: "",
    }, s.exact)] });
    return true;
  }

  function onTap(handler) {
    if (LN) LN.addListener("localNotificationActionPerformed", (e) => handler(e.notification.extra || {}));
  }

  return { supported: !!LN, status, request, openExactSettings, sync, test, onTap };
})();
