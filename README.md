# Wochenplaner

Android-App: ein Wochenplaner zum Blättern wie in einem Buch, mit Erinnerungen als Handy-Benachrichtigung.
Alle Daten bleiben auf dem Gerät.

## Installieren
[Neueste APK herunterladen](https://github.com/OlSayris/wochenplaner/releases/latest/download/wochenplaner.apk),
auf dem Handy öffnen und die Installation aus dieser Quelle erlauben. Updates lädt die App selbst; danach genügt „Neu starten“. Nur wenn sich der Android-Teil ändert (dann `minNative` in package.json auf die neue Version setzen), braucht es wieder die APK.

![QR-Code zum Download](wochenplaner-qr.png)

## Funktionen
- Gesamtkalender (Monat und Jahr) mit Kalenderwochen; Tag antippen zum Ansehen, über Tage ziehen zum Markieren und Beschriften
- Eine Woche pro Blatt, wischen zum Blättern, rotes Lesebändchen zurück zu heute
- Einträge mit Uhrzeit oder ganztägig, Farbe und Notiz
- Wiederholung täglich, wöchentlich, monatlich, jährlich
- Abhaken, offene Einträge in die nächste Woche übernehmen, Notizen je Woche
- Erinnerungen, auch bei geschlossener App
- Automatische Sicherungen, Export und Import

Geplant werden die nächsten 200 Erinnerungen (höchstens 400 Tage voraus). Jedes Öffnen der App füllt nach.

## Entwickeln
```powershell
npm install
```
```powershell
npm test
```
```powershell
npm run serve
```

Neue Version veröffentlichen: `version` in `package.json` erhöhen und auf `main` pushen.
Der Signaturschlüssel wurde einmalig mit `scripts/setup-signing.ps1` angelegt und liegt nicht im Repo.
