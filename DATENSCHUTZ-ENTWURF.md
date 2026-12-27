# Datenschutzerklärung Slopeday (Entwurf, nicht veröffentlicht)

> Vor dem Einschalten des Kontos ausfüllen, prüfen lassen und auf der Seite verlinken. Beide App-Stores verlangen den Link ebenfalls. Das ist keine Rechtsberatung.

**Verantwortlich:** [Name], [Anschrift], [E-Mail]

## Ohne Konto
- **Seitenaufruf:** Die Seite liegt bei Cloudflare. Dabei wird technisch bedingt die IP-Adresse verarbeitet. Grundlage: Art. 6 Abs. 1 lit. f DSGVO.
- **Skitag mit der Gruppe:** Standort, Name, Treffpunkt und Nachrichten gehen Ende-zu-Ende-verschlüsselt über öffentliche MQTT-Vermittler (broker.emqx.io, broker.hivemq.com, test.mosquitto.org) an die Gruppe. Die Vermittler sehen IP-Adresse und Zeitpunkt, nicht den Inhalt. Dort wird nichts dauerhaft gespeichert. Grundlage: Art. 6 Abs. 1 lit. b DSGVO.
- **Auf dem Handy:** Skitage, Name und Einstellungen liegen nur im Speicher des Handys.
- **Gruppe:** Ebenfalls Ende-zu-Ende-verschlüsselt erfährt die Gruppe, welche Pisten jemand insgesamt gesammelt hat (ohne Datum) und welche Lifte und Pisten als geschlossen markiert wurden. Wege der anderen speichert das Handy für die Wiederholung in 3D von den letzten fünf Skitagen.
- **Wetter, Schnee, Lawinen:** Die App fragt nur den eigenen Server nach dem gewählten Skigebiet, nie nach einem Standort. Der Server holt die Daten bei GeoSphere Austria und den Lawinenwarndiensten; diese erfahren nichts über die Nutzer.
- **Sturzerkennung (freiwillig, von Haus aus aus):** Der Beschleunigungssensor wird nur während des Skitags und nur auf dem Handy ausgewertet. Antwortet jemand nach einem Sturz nicht, geht ein Hilferuf mit Standort an die Gruppe.
- **App:** Der Standort wird nur zwischen „Skitag starten“ und „Beenden“ sowie im Fenster „Wer ist da?“ genutzt, auch bei gesperrtem Handy.

## Mit Konto (freiwillig)
- **Gespeichert:** E-Mail-Adresse, Name, Sprache, öffentlicher Schlüssel und Art des Geräts, Skitage mit eigener Spur, Zeitpunkt der letzten Nutzung. Grundlage: Art. 6 Abs. 1 lit. b DSGVO.
- **Wo:** Cloudflare, Datenbank in der EU. Codes per E-Mail verschickt Resend (USA). [Auftragsverarbeitungsverträge mit beiden abschließen und hier nennen.]
- **Wie lange:** bis zum Löschen des Kontos. „Konto löschen“ in der App entfernt alles sofort aus der Datenbank; Sicherungen bei Cloudflare laufen nach spätestens 30 Tagen ab.
- **Heatmap für alle:** nur mit Einwilligung (Schalter, nicht vorausgewählt; Zeitpunkt wird gespeichert). Aus den gesicherten Skitagen wird gezählt, welche Pisten gefahren wurden. Veröffentlicht werden nur Stufen von 1 bis 10 je Piste und die Zahl der Beteiligten, und eine Piste erst, wenn mindestens 5 verschiedene Konten sie gefahren sind. Keine Namen, Zeiten oder Spuren. Widerruf jederzeit in der App, wirkt spätestens nach 10 Minuten. Grundlage: Art. 6 Abs. 1 lit. a DSGVO.
- **Neuigkeiten per E-Mail:** nur mit Einwilligung (Schalter, nicht vorausgewählt; Zeitpunkt wird gespeichert). Widerruf jederzeit in der App oder über den Link in jeder E-Mail. Grundlage: Art. 6 Abs. 1 lit. a DSGVO.

## Rechte
Auskunft, Berichtigung, Löschung, Einschränkung, Datenübertragbarkeit, Widerspruch, Widerruf der Einwilligung, Beschwerde bei einer Aufsichtsbehörde.
