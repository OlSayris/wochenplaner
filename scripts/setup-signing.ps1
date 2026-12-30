# Einmalig: Signaturschluessel fuer die Android-App erzeugen und als GitHub-Secrets hinterlegen.
# Ohne denselben Schluessel lassen sich spaeter keine Updates installieren (nur Neuinstallation = Datenverlust).
$ErrorActionPreference = 'Stop'
$repo    = 'OlSayris/wochenplaner'
$keytool = 'C:\Program Files\Java\jre1.8.0_241\bin\keytool.exe'
$target  = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Wochenplaner-Signatur'
$ks      = Join-Path $target 'wochenplaner-release.p12'

if (-not (Test-Path $keytool)) { $keytool = (Get-Command keytool).Source }
if (Test-Path $ks) { throw "Es gibt schon einen Schluessel: $ks - nicht ueberschreiben!" }
# Das Repo gehoert OlSayris, auch wenn gerade ein anderes gh-Konto aktiv ist
$env:GH_TOKEN = gh auth token --user OlSayris
gh repo view $repo --json name | Out-Null
if ($LASTEXITCODE -ne 0) { throw "Repo $repo nicht erreichbar." }

$s1 = Read-Host 'Neues Passwort (mind. 8 Zeichen, ohne Umlaute und Leerzeichen)' -AsSecureString
$s2 = Read-Host 'Passwort wiederholen' -AsSecureString
$pw  = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s1))
$pw2 = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($s2))
if ($pw -cne $pw2) { throw 'Passwoerter stimmen nicht ueberein.' }
if ($pw -notmatch '^[\x21-\x7E]{8,}$') { throw 'Passwort: mind. 8 Zeichen, keine Umlaute oder Leerzeichen.' }

New-Item -ItemType Directory -Force $target | Out-Null
$env:KS_PASS = $pw
& $keytool -genkeypair -keystore $ks -storetype PKCS12 -storepass:env KS_PASS -keypass:env KS_PASS -alias wochenplaner `
  -keyalg RSA -keysize 2048 -validity 10000 -dname 'CN=Wochenplaner, O=OlSayris'
Remove-Item Env:KS_PASS
if (-not (Test-Path $ks)) { throw 'Schluessel wurde nicht erzeugt.' }

[Convert]::ToBase64String([IO.File]::ReadAllBytes($ks)) | gh secret set ANDROID_KEYSTORE_BASE64 -R $repo
if ($LASTEXITCODE -ne 0) { throw 'Secret konnte nicht gesetzt werden.' }
$pw | gh secret set ANDROID_KEYSTORE_PASSWORD -R $repo
if ($LASTEXITCODE -ne 0) { throw 'Secret konnte nicht gesetzt werden.' }
gh secret list -R $repo

# Ersten Build starten
gh workflow run android.yml -R $repo
if ($LASTEXITCODE -ne 0) { throw 'Build konnte nicht gestartet werden (Secrets sind aber gesetzt).' }
Remove-Item Env:GH_TOKEN

Write-Host ''
Write-Host "Fertig. Schluessel liegt in: $ks" -ForegroundColor Green
Write-Host 'Der Build laeuft jetzt. Datei UND Passwort sicher aufbewahren (Passwort-Manager + Backup).' -ForegroundColor Yellow
