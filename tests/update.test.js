const test = require("node:test");
const assert = require("node:assert");
const { newer, planUpdate } = require("../js/update.js");

const digest = "sha256:" + "a".repeat(64);
const release = (over = {}) => ({
  tag_name: "v1.0.6", body: "Neu.\nminNative: 1.0.4",
  assets: [
    { name: "wochenplaner-1.0.6.apk", browser_download_url: "https://x/app.apk" },
    { name: "wochenplaner-web-1.0.6.zip", browser_download_url: "https://x/web.zip", digest },
  ], ...over,
});

test("Versionen werden zahlenweise verglichen", () => {
  assert.ok(newer("1.0.10", "1.0.9"));
  assert.ok(!newer("1.0.4", "1.0.4"));
});

test("Gleiche oder ältere Version: nichts zu tun", () => {
  assert.strictEqual(planUpdate(release(), "1.0.6", "1.0.4").kind, "none");
  assert.strictEqual(planUpdate(release(), "1.1.0", "1.0.4").kind, "none");
});

test("APK reicht aus: Update innerhalb der App mit Prüfsumme", () => {
  assert.deepStrictEqual(planUpdate(release(), "1.0.4", "1.0.4"),
    { kind: "web", version: "1.0.6", url: "https://x/web.zip", checksum: "a".repeat(64), apkUrl: "https://x/app.apk" });
});

test("APK zu alt, Angaben fehlen oder früherer Fehlschlag: ganze APK", () => {
  assert.strictEqual(planUpdate(release(), "1.0.3", "1.0.3").kind, "apk");
  assert.strictEqual(planUpdate(release({ body: "Neu." }), "1.0.4", "1.0.4").kind, "apk");
  const noDigest = release();
  delete noDigest.assets[1].digest;
  assert.strictEqual(planUpdate(noDigest, "1.0.4", "1.0.4").kind, "apk");
  assert.strictEqual(planUpdate(release(), "1.0.4", "1.0.4", "1.0.6").kind, "apk");
});
