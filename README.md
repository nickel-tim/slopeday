# Slopeday — zusammen Ski fahren, ohne sich zu suchen

Web-App für Gruppen im Skigebiet. Ein Link, kein Konto, keine Installation. Schwester der
[Gruppenausfahrt](https://github.com/nickel-tim/groupride) für Rennradgruppen, mit eigenem Kern: Pisten und Lifte.

**Skigebiete:** Kitzbühel (KitzSki) und Schladming (4-Berge-Skischaukel), mit Pisten, Liften, Hütten, Gipfeln und Höhen.

**Adresse:** https://slopeday.de (die alte, slopeday.nickeltim.de, bleibt erreichbar: Wer sie im Browser benutzt hat, hat dort seine Skitage)

## Was sie zeigt

- **Pistenplan** – selbst gezeichnet, funktioniert ohne Netz. Antippen zeigt Länge, Höhenmeter, Fahrzeit des Lifts.
- **Berg** – eine Linie ist der Berg, jeder sitzt auf seiner Höhe. Daneben steht der Lift oder die Piste. Neongelb bist du;
  Blau, Rot und Schwarz gehören den Pisten.
- **Im Lift** leuchtet der Bildschirm und zählt die Minuten bis oben. Bergab steht dort das Tempo.
- **Treffpunkt** – schlägt vor, wo alle am schnellsten sind, und zeigt jedem Zeit und Weg über Pisten und Lifte.
- **Nachrichten** mit einem Tipp. **Hilfe** nennt Ort und Koordinaten und wählt die Bergrettung (140) oder 112.
- **Einstecken** – schwarzer Bildschirm, der nicht auf Berührungen reagiert, aber anbleibt.
- **Seite des Tages** – Höhenmeter bergab, Pisten-km, Abfahrten, Spitze, Lifte, Pisten nach Farbe; als Bild teilbar.

## Ausprobieren

Skigebiet wählen → **Demo-Skitag ansehen**. Fünf Leute auf echten Liften und Pisten, mit GPS-Rauschen. Oder direkt per
Adresse: `?demo=kitzbuehel`, `?demo=schladming`. Die Demo läuft nur auf dem Handy, nichts wird gesendet oder gespeichert.

## Grenzen

- **Bildschirm aus heißt Standort aus.** Das ist im Browser so. Dafür gibt es „Einstecken“; der Akku wird es merken. Wirklich
  im Hintergrund kann das nur eine native App.
- **Die Karte weiß nicht, was offen ist.** Es gilt, was vor Ort steht. Keine Lawinen-, Wetter- oder Sperrinformationen.
- Zeiten zum Treffpunkt sind Schätzungen (entspanntes Tempo, kurze Schlange). In OpenStreetMap fehlende Fahrzeiten von Liften
  sind nach Typ und Länge geschätzt.
- Nebeneinander liegende Lifte und Pisten verwechselt die App gelegentlich.
- In Kitzbühel sind Horn, Bichlalm, Gaisberg und Reith nicht auf Ski mit dem Hahnenkamm verbunden; dorthin gibt es keinen Weg.

## Veröffentlichen

Statische Seite, HTTPS nötig (sonst kein GPS). Cloudflare Workers: Repo verbinden, Build-Befehl leer, Deploy-Befehl
`npx wrangler deploy`, für andere Branches `npx wrangler preview`. Oder den Ordner auf irgendeinen Webspace legen;
`python3 build.py` faltet alles in eine Datei (`slopeday.html`).

## Weiteres Skigebiet

1. In `tools/resorts.json` Name und Rechteck `[Süd, West, Nord, Ost]` eintragen, in `tools/build_map.py` unter `CFG` Ausschnitt,
   Bereiche und Filter (welche Lifte gehören dazu).
2. Pushen. Die Action **Maps** lädt die Daten und baut `maps/<name>.js`.
3. Das Skript in `index.html` einbinden. Für eine Demo in `js/sim.js` unter `CREW` eintragen, wer welche Lifte fährt.

## Aufbau

| Datei | Aufgabe |
|---|---|
| `js/resort.js` | Karte auspacken, Netz aus Pisten und Liften, Wege und Zeiten |
| `js/tracker.js` | aus GPS wird „im Lift“ oder „auf Piste 33“ |
| `js/skimap.js` | Pistenplan zeichnen und bedienen |
| `js/route.js` | Route planen, unterwegs führen, ansagen |
| `js/sheet.js` | die Leiste unten, die sich wegschieben lässt |
| `js/account.js`, `api/` | freiwilliges Konto: Skitage sichern, Neuigkeiten, Nutzerliste |
| `js/native.js`, `app/` | Android- und iPhone-App um denselben Code |
| `js/terrain.js` | der Berg in 3D (WebGL 2): Gelände, Pisten, hängende Lifte |
| `js/meet.js` | Treffpunkt vorschlagen |
| `js/day.js`, `js/summary.js` | Skitag zählen, speichern, zeigen |
| `js/weather.js`, `api/now.js` | Wetter, Schnee, Lawinengefahr (GeoSphere Austria, Lawinenwarndienste, CC BY 4.0) |
| `js/crew.js` | Stammgruppen, gemeinsam sammeln, Auszeichnungen |
| `js/replay.js` | der Tag in 3D, auch als Video |
| `js/fall.js` | Sturzerkennung (Test, abschaltbar, von Haus aus aus) |
| `js/season.js` | Saison, gesammelte Pisten, Heatmap (ich, Gruppe, alle) |
| `js/sim.js` | Demo |
| `js/app.js` | Verdrahtung, Netzwerk, Ansichten |
| `js/net.js`, `api/live.js` | die Leitung zur Gruppe: eigener Vermittler bei Cloudflare |
| `js/crypto.js` … | unverändert aus der Gruppenausfahrt |

Prüfen: `python3 test/check.py` (braucht Playwright und Chrome).

## Daten und Lizenzen

Pisten, Lifte, Hütten, Orte: © OpenStreetMap-Mitwirkende, [ODbL](https://opendatacommons.org/licenses/odbl/). Das gilt auch für die
daraus gebauten Dateien in `maps/`. Höhen: Terrain Tiles (Mapzen/Tilezen, u. a. data.gv.at und SRTM) über AWS Open Data.
Schrift: Host Grotesk (OFL, `fonts/OFL.txt`). Kein offizielles Angebot der Skigebiete.

## Konto einschalten

Ohne diese beiden Geheimnisse zeigt die App kein Konto an. Cloudflare-Dashboard: Workers > slopeday > Settings > Variables and Secrets, Typ „Secret“:

- `RESEND_API_KEY`: Schlüssel von resend.com, verschickt die Anmeldecodes
- `ADMIN_EMAIL`: Wer sich mit dieser Adresse anmeldet, sieht unter Profil > Konto die Nutzerliste

Test: `python3 test/account.py`.

## Verbindung der Gruppe

Die Handys einer Gruppe hängen per WebSocket an unserem eigenen Server (`api/live.js`, Durable Object `LIVE`, EU). Er reicht verschlüsselte Pakete weiter, kann sie nicht lesen und speichert nichts. Ein Objekt für alle Gruppen, damit es im kostenlosen Tarif von Cloudflare bleibt: 100.000 Anfragen am Tag, 20 Meldungen zählen als eine, das reicht für rund 400 Leute, die den ganzen Tag fahren. Darüber hilft der Workers-Paid-Tarif, am Code ändert sich nichts. Test: `python3 test/live.py`, am veröffentlichten Stand: Actions > Live check.

## Akku

`js/pace.js`: beim Fahren meldet sich ein Handy alle 5 Sekunden, im Lift alle 15, bei einer Pause jede Minute; GPS läuft in den Apps ebenso langsamer (`app/patch.mjs`). Eingesteckt wird nichts gezeichnet. Bricht die Verbindung ab, wählt sich das Handy von selbst neu ein (`node test/net.js`).

## Apps

Installierte Apps aktualisieren sich selbst: Jeder Stand auf `main` liegt nach dem Veröffentlichen auch als Paket unter `/update/` (`app/bundle.mjs`), die Apps holen es und starten es beim nächsten Öffnen. Startet ein Paket nicht, kehren sie zum vorherigen zurück. Nur wenn sich etwas in `app/android` oder `app/ios` ändert oder ein Capacitor-Baustein dazukommt, braucht es einen neuen Bau: dann die Version in `app/package.json`, `build.gradle` und im Xcode-Projekt erhöhen.

Ein Push auf den Branch `apps` baut beide Apps. Von Hand gestartet (Actions > Apps > Run workflow) fährt der Simulator dazu einen Skitag mit gesperrtem Handy (`.github/workflows/apps.yml`, `app/check/`). Ergebnisse: `git fetch origin "+refs/checks/*:refs/checks/*"`.

## Datenschutz, Hilfe, Impressum

Texte in `tools/pages.py`, Name und Adresse in `tools/owner.json`. `python3 tools/pages.py` schreibt daraus die acht Seiten (deutsch und englisch). Ändert sich, welche Daten die App nutzt oder an wen sie gehen, zuerst dort anpassen und das Datum hochsetzen.

Für die Stores: Datenschutz `/datenschutz` (`/privacy`), Support `/hilfe` (`/help`), Konto löschen `/konto-loeschen` (`/delete-account`).

## Aperol-Knopf

Der Link steht in `js/ui.js` (`APEROL`), zum Beispiel `https://paypal.me/name`. Der Betrag steht am Ende (`/7.50EUR`). Ist er leer, bedankt sich der Knopf nur. Website und Android-App zeigen ihn. Google erlaubt das, solange das Trinkgeld ganz bei dir ankommt und nichts in der App freischaltet. Apple verlangt dafür einen In-App-Kauf, deshalb ist der Knopf in der iPhone-App ausgeblendet.

## Kilometer und Lifte der anderen

Jedes Handy zählt selbst und schickt seine Summen mit. Dazu gibt es seinen Weg alle fünf Minuten noch einmal als Stück weiter, und wer in einem Funkloch war, fragt nach dem, was ihm fehlt (`js/day.js`: piece, `js/app.js`: slots). Fehlt der Standort selbst (Browser bei gesperrtem Handy), zählt der kürzeste Weg über Pisten und Lifte. Nachgestellt mit GPS-Fehlern und Funklöchern in `test/truth.js`.

## Einladungslinks öffnen die App

Android prüft beim Installieren `.well-known/assetlinks.json`. Dort steht im Moment die Test-App. **Vor dem Play Store:** den Fingerabdruck der Store-Version eintragen (Play Console > App-Signatur) und den der Test-App herausnehmen, denn deren Schlüssel liegt offen im Repo. Prüfen: Actions > Apps > links.

iPhone: braucht die Team-ID in `.well-known/apple-app-site-association` und das Recht „Associated Domains" in der App. Noch nicht eingerichtet.
