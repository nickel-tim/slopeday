#!/usr/bin/env python3
"""Privacy, help, account deletion and imprint, German and English:  python3 tools/pages.py
Who is responsible stands in tools/owner.json: { "name", "street", "city", "country", "country_en", "mail", "phone" }.
Change the text here and the date below, never in the finished pages. The text has to match what the code does."""
import json, pathlib, html, sys
ROOT = pathlib.Path(__file__).resolve().parent.parent; F = ROOT / 'tools/owner.json'
O = json.loads(F.read_text()) if F.exists() else {'name': '[NAME]', 'street': '[STRASSE]', 'city': '[ORT]', 'country': '[LAND]', 'country_en': '[COUNTRY]', 'mail': 'mail@example.com'}
O = {k: html.escape(str(v)) for k, v in O.items()}; SITE = 'https://slopeday.nickeltim.de'; DATE = ('30. Dezember 2026', '30 December 2026')
MAIL = f'<a href="mailto:{O["mail"]}">{O["mail"]}</a>'; TEL = {l: (f'<br>{t}: {O["phone"]}' if O.get('phone') else '') for l, t in (('de', 'Telefon'), ('en', 'Phone'))}
def who(l): return f'<div class="box"><p><b>{O["name"]}</b><br>{O["street"]}<br>{O["city"]}<br>{O["country" if l == "de" else "country_en"]}</p><p>{"E-Mail" if l == "de" else "Email"}: {MAIL}{TEL[l]}</p></div>'
def faq(*q): return ''.join(f'<details><summary>{a}</summary>{b}</details>' for a, b in q)
NAV = {'de': [('hilfe', 'Hilfe'), ('datenschutz', 'Datenschutz'), ('konto-loeschen', 'Konto löschen'), ('impressum', 'Impressum')], 'en': [('help', 'Help'), ('privacy', 'Privacy'), ('delete-account', 'Delete account'), ('imprint', 'Imprint')]}
SOS = {'de': '<div class="sos"><a href="tel:140"><b>140</b><span>Bergrettung in Österreich</span></a><a href="tel:112"><b>112</b><span>Euronotruf</span></a></div>', 'en': '<div class="sos"><a href="tel:140"><b>140</b><span>Mountain rescue in Austria</span></a><a href="tel:112"><b>112</b><span>European emergency number</span></a></div>'}

DATENSCHUTZ = f'''<p>Diese Erklärung gilt für die Website slopeday.de (auch erreichbar unter slopeday.nickeltim.de) und für die Slopeday-Apps für Android und iPhone.</p>
<div class="short"><ul><li>Deinen Standort sieht nur deine Gruppe, und nur solange du dabei bist.</li><li>Positionen und Nachrichten verlassen dein Handy Ende-zu-Ende-verschlüsselt.</li><li>Ein Konto ist freiwillig. Ohne Konto liegen deine Skitage nur auf deinem Handy.</li><li>Keine Werbung, kein Tracking, keine Cookies, kein Verkauf von Daten.</li></ul></div>
<h2>Verantwortlich</h2>{who("de")}
<h2>Dein Standort</h2>
<p>Die App nutzt den genauen Standort, sobald du „Wer ist da?“ öffnest und solange dein Skitag läuft. Er zeigt dich deiner Gruppe auf der Karte, erkennt Pisten und Lifte, führt dich zum Ziel und berechnet deine Zahlen.</p>
<p><b>Auch im Hintergrund:</b> In den Apps läuft der Standort weiter, wenn das Handy gesperrt in der Tasche steckt, damit deine Gruppe dich weiter sieht. Das endet, sobald du den Skitag beendest. Außerhalb eines Skitags nutzt die App deinen Standort nicht.</p>
<p>Du kannst die Freigabe jederzeit in den Einstellungen deines Handys zurücknehmen. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO, denn das ist die Funktion, die du mit dem Skitag startest.</p>
<h2>Was deine Gruppe erfährt</h2>
<p>Zur Gruppe gehört, wer euren Link hat. Diese Personen bekommen von dir:</p>
<ul><li>deinen Namen in der App, deine Position, dein Tempo und deine Höhe</li><li>deine Zahlen des Tages, zum Beispiel Höhenmeter und Abfahrten</li><li>Treffpunkte, Nachrichten und Hilferufe, die du schickst</li><li>Lifte und Pisten, die du als geschlossen meldest</li><li>welche Pisten du insgesamt gesammelt hast, ohne Datum</li></ul>
<p>Ihre Handys speichern davon deinen Namen, deine Zahlen, die Pisten, die du gefahren bist, und wer mit wem im Lift saß. Deinen Weg behalten sie für die Wiederholung in 3D von den letzten fünf Skitagen. <b>Was auf fremden Handys liegt, können wir nicht löschen.</b> Gib den Link deshalb nur Leuten, denen du deinen Standort zeigen willst.</p>
<h2>Wie die Daten zur Gruppe kommen</h2>
<p>Alles, was an die Gruppe geht, wird auf deinem Handy verschlüsselt (AES-256) und erst auf den Handys der Gruppe entschlüsselt. Der Schlüssel steht hinter dem # des Gruppenlinks und wird nie an einen Server geschickt. Auch wir können nicht mitlesen.</p>
<p>Weitergereicht werden die verschlüsselten Pakete von unserem eigenen Server bei Cloudflare, in einem Rechenzentrum in der EU. Er sieht technisch bedingt deine IP-Adresse, die Zeitpunkte und eine zufällige Kennung der Gruppe, aber keinen Inhalt. Wir speichern davon nichts: Ein Paket geht sofort an die Handys, die gerade verbunden sind, und ist dann weg. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO, denn ohne diese Übertragung gibt es keinen gemeinsamen Skitag. Was für Cloudflare gilt, steht unter „Website und App-Updates“.</p>
<h2>Was auf deinem Handy liegt</h2>
<p>Dein Name, deine Einstellungen, deine Gruppen, deine zuletzt selbst geschriebenen Nachrichten, deine Skitage mit deiner Spur und die oben genannten Angaben deiner Gruppe liegen im Speicher der App oder des Browsers. Das ist für die Funktionen nötig, die du nutzt (§ 25 Abs. 2 TDDDG). Du löschst einzelne Skitage in der App und alles zusammen, indem du die App deinstallierst oder die Websitedaten im Browser löschst.</p>
<h2>Website und App-Updates</h2>
<p>Website, Kartendaten, Wetter und Updates der App liefert unser Server bei Cloudflare, Inc. (USA) aus. Dabei verarbeitet Cloudflare deine IP-Adresse, den Zeitpunkt und die abgerufene Adresse, um die Seite auszuliefern und Angriffe abzuwehren. Rechtsgrundlage: Art. 6 Abs. 1 lit. f DSGVO, unser Interesse an einem sicheren und stabilen Betrieb. Mit Cloudflare besteht ein Vertrag zur Auftragsverarbeitung. Für die Übertragung in die USA gelten das EU-US Data Privacy Framework und Standardvertragsklauseln.</p>
<p><b>Wetter, Schnee und Lawinengefahr</b> fragt die App bei unserem Server ab. Sie nennt dabei nur das Skigebiet, nie deinen Standort. Die Wetter- und Lawinendienste erfahren nichts über dich.</p>
<p>Die Karten sind Teil der App. Beim Ansehen der Karte wird kein Kartendienst gefragt.</p>
<h2>Sturzerkennung</h2>
<p>Die Sturzerkennung ist aus, bis du sie einschaltest. Der Bewegungssensor wird dann nur während des Skitags und nur auf deinem Handy ausgewertet, die Messwerte werden nicht gespeichert. Antwortest du nach einem erkannten Sturz nicht, schickt die App deiner Gruppe einen Hilferuf mit deinem Standort. Rechtsgrundlage: deine Einwilligung durch das Einschalten (Art. 6 Abs. 1 lit. a, Art. 9 Abs. 2 lit. a DSGVO). Du kannst sie jederzeit wieder ausschalten.</p>
<h2>Freiwilliges Konto</h2>
<p>Mit einem Konto sind deine Skitage auf mehreren Handys und nach einem Handywechsel da. Wir speichern dann:</p>
<ul><li>deine E-Mail-Adresse, deinen Namen in der App und die Sprache</li><li>deine Skitage: Skigebiet, Zeiten, Zahlen, gefahrene Pisten und deine eigene Spur. Namen und Wege der anderen werden nicht hochgeladen, nur wie viele ihr wart.</li><li>je angemeldetem Handy einen öffentlichen Schlüssel und die Art des Geräts</li><li>wann du das Konto angelegt und zuletzt genutzt hast</li></ul>
<p>Die Daten liegen in einer Datenbank bei Cloudflare in der EU. Ihre Übertragung ist verschlüsselt. Anders als die Daten der Gruppe sind sie aber nicht Ende-zu-Ende-verschlüsselt: Der Betreiber kann technisch darauf zugreifen. In einer Nutzerliste sieht er E-Mail-Adresse, Name, Sprache, Zahl und Datum der Skitage und die letzte Nutzung, um die App zu betreiben und zu verbessern. Rechtsgrundlage: Art. 6 Abs. 1 lit. b und, für die Nutzerliste, lit. f DSGVO.</p>
<h3>Anmeldung per E-Mail</h3>
<p>Du meldest dich mit einem Code an, ein Passwort gibt es nicht. Den Code verschickt der Dienst Resend (USA). Er verarbeitet dafür deine E-Mail-Adresse und den Inhalt der E-Mail und löscht beides nach 30 Tagen. Mit Resend besteht ein Vertrag zur Auftragsverarbeitung, für die USA gelten das EU-US Data Privacy Framework und Standardvertragsklauseln. Zum Schutz vor Missbrauch merken wir uns je Anforderung die E-Mail-Adresse und einen gekürzten Prüfwert der IP-Adresse, in der Regel für einen Tag.</p>
<h3>Heatmap für alle</h3>
<p>Nur wenn du sie einschaltest, zählt dein Konto mit, welche Pisten du gefahren bist. Veröffentlicht werden je Piste eine Stufe von 1 bis 10 und die Zahl der Beteiligten, und eine Piste erst, wenn mindestens 5 verschiedene Personen sie gefahren sind. Namen, Zeiten und Spuren sind nicht dabei. Rechtsgrundlage: deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Schaltest du sie aus, zählst du spätestens nach zehn Minuten nicht mehr mit.</p>
<h3>Neuigkeiten per E-Mail</h3>
<p>Nur wenn du sie einschaltest, schreiben wir dir über neue Skigebiete und Funktionen. Rechtsgrundlage: deine Einwilligung (Art. 6 Abs. 1 lit. a DSGVO). Du widerrufst sie in der App oder über den Link in jeder E-Mail.</p>
<h2>Wie lange wir Daten behalten</h2>
<p>Kontodaten bleiben gespeichert, bis du sie löschst. „Konto löschen“ in der App entfernt das Konto und alle Skitage darin sofort aus der Datenbank. In Sicherungen bei Cloudflare können sie noch bis zu 30 Tage liegen, dann verschwinden sie auch dort. <a href="/konto-loeschen">So löschst du dein Konto</a>, auch ohne App.</p>
<h2>Wenn du uns schreibst</h2>
<p>Schreibst du uns eine E-Mail, nutzen wir deine Adresse und deine Nachricht, um dir zu antworten. Die E-Mail läuft über Cloudflare und den Anbieter unseres Postfachs. Wir löschen sie, sobald dein Anliegen erledigt ist und kein Gesetz verlangt, dass wir sie aufheben. Rechtsgrundlage: Art. 6 Abs. 1 lit. b und f DSGVO.</p>
<h2>Aperol-Knopf</h2>
<p>Der Knopf „Send me an Aperol“ ist ein Link zu PayPal. Erst wenn du ihn antippst, öffnet sich die Seite von PayPal, vorher geht nichts dorthin. Für die Zahlung ist PayPal (Europe) S.à r.l. et Cie, S.C.A., Luxemburg, verantwortlich. Zahlst du, erfahren wir von PayPal deinen Namen, deine E-Mail-Adresse und den Betrag. Rechtsgrundlage: Art. 6 Abs. 1 lit. b DSGVO.</p>
<h2>App Store und Google Play</h2>
<p>Lädst du die App aus einem Store, verarbeitet dessen Betreiber (Apple oder Google) Daten in eigener Verantwortung. Es gilt die Datenschutzerklärung des Stores.</p>
<h2>Kinder und Jugendliche</h2>
<p>Unter 16 Jahren sollen Eltern dem Mitfahren, dem Konto und den freiwilligen Schaltern zustimmen.</p>
<h2>Deine Rechte</h2>
<p>Du kannst Auskunft über deine Daten verlangen, sie berichtigen, löschen oder einschränken lassen und sie in einem gängigen Format bekommen. <b>Du kannst der Verarbeitung auf Grundlage unserer Interessen widersprechen</b> und Einwilligungen jederzeit für die Zukunft widerrufen. Schreib dafür an {MAIL}.</p>
<p>Außerdem kannst du dich bei einer Datenschutzbehörde beschweren, zum Beispiel an deinem Wohnort. Für uns zuständig ist der <a href="https://www.baden-wuerttemberg.datenschutz.de" rel="noopener">Landesbeauftragte für den Datenschutz und die Informationsfreiheit Baden-Württemberg</a>. Die Adressen der anderen deutschen Behörden stehen beim <a href="https://www.bfdi.bund.de" rel="noopener">Bundesbeauftragten für den Datenschutz</a>, in Österreich ist es die <a href="https://www.dsb.gv.at" rel="noopener">Datenschutzbehörde</a>.</p>
<p>Du musst uns keine Daten geben. Ohne Standort funktioniert der gemeinsame Skitag aber nicht und ohne E-Mail-Adresse kein Konto. Automatische Entscheidungen über dich gibt es nicht.</p>
<h2>Änderungen</h2><p>Ändert sich die App, passen wir diese Seite an. Es gilt die Fassung mit dem Datum oben.</p>'''

PRIVACY = f'''<p>This policy covers the website slopeday.de (also available at slopeday.nickeltim.de) and the Slopeday apps for Android and iPhone. The German version is the binding one.</p>
<div class="short"><ul><li>Only your group sees your location, and only while you take part.</li><li>Positions and messages leave your phone end-to-end encrypted.</li><li>An account is optional. Without one your ski days stay on your phone.</li><li>No ads, no tracking, no cookies, no selling of data.</li></ul></div>
<h2>Who is responsible</h2>{who("en")}
<h2>Your location</h2>
<p>The app uses your precise location once you open “Who’s here?” and while your ski day is running. It shows you to your group on the map, recognises slopes and lifts, guides you and works out your numbers.</p>
<p><b>Also in the background:</b> in the apps, location keeps running while the phone is locked in your pocket, so that your group can still see you. This ends as soon as you end the ski day. Outside a ski day the app does not use your location.</p>
<p>You can withdraw the permission in your phone’s settings at any time. Legal basis: Art. 6(1)(b) GDPR, because this is the function you start with a ski day.</p>
<h2>What your group learns</h2>
<p>Everyone who has your link belongs to the group. These people receive from you:</p>
<ul><li>your name in the app, your position, speed and altitude</li><li>your numbers of the day, such as vertical metres and runs</li><li>meeting points, messages and calls for help that you send</li><li>lifts and slopes that you report as closed</li><li>which slopes you have collected overall, without dates</li></ul>
<p>Their phones store your name, your numbers, the slopes you skied and who sat on the lift with whom. They keep your track of the last five ski days for the replay in 3D. <b>We cannot delete what is on other people’s phones.</b> So only give the link to people you want to show your location to.</p>
<h2>How data reaches your group</h2>
<p>Everything sent to the group is encrypted on your phone (AES-256) and only decrypted on the phones of the group. The key stands behind the # of the group link and is never sent to a server. We cannot read along either.</p>
<p>The encrypted packets are passed on by our own server at Cloudflare, in a data centre in the EU. For technical reasons it sees your IP address, the times and a random identifier of the group, but no content. We store none of it: a packet goes straight to the phones that are connected at that moment and is then gone. Legal basis: Art. 6(1)(b) GDPR, because without this transfer there is no shared ski day. What applies to Cloudflare is described under “Website and app updates”.</p>
<h2>What is on your phone</h2>
<p>Your name, your settings, your groups, the messages you typed most recently, your ski days with your track and the details of your group mentioned above are kept in the storage of the app or browser. This is necessary for the functions you use. You delete single ski days in the app, and everything at once by uninstalling the app or clearing the website data in your browser.</p>
<h2>Website and app updates</h2>
<p>Website, maps, weather and app updates come from our server at Cloudflare, Inc. (USA). Cloudflare processes your IP address, the time and the address requested in order to deliver the page and fend off attacks. Legal basis: Art. 6(1)(f) GDPR, our interest in running the service safely and reliably. A data processing agreement with Cloudflare is in place. Transfers to the USA are covered by the EU-US Data Privacy Framework and standard contractual clauses.</p>
<p><b>Weather, snow and avalanche danger</b> are requested from our server. The app only names the resort, never your location. The weather and avalanche services learn nothing about you.</p>
<p>The maps are part of the app. Looking at the map does not contact any map service.</p>
<h2>Fall detection</h2>
<p>Fall detection is off until you switch it on. The motion sensor is then only read during the ski day and only on your phone, and its readings are not stored. If you do not answer after a detected fall, the app sends your group a call for help with your location. Legal basis: your consent by switching it on (Art. 6(1)(a), Art. 9(2)(a) GDPR). You can switch it off again at any time.</p>
<h2>Optional account</h2>
<p>With an account your ski days are there on several phones and after you change phones. We then store:</p>
<ul><li>your email address, your name in the app and the language</li><li>your ski days: resort, times, numbers, slopes skied and your own track. Names and tracks of the others are not uploaded, only how many you were.</li><li>a public key and the type of device for every phone that is signed in</li><li>when you created the account and when you last used it</li></ul>
<p>The data is kept in a database at Cloudflare in the EU. It is encrypted in transit. Unlike group data it is not end-to-end encrypted: the operator can technically access it. A user list shows him the email address, name, language, number and date of ski days and the last use, in order to run and improve the app. Legal basis: Art. 6(1)(b) and, for the user list, (f) GDPR.</p>
<h3>Signing in by email</h3>
<p>You sign in with a code, there is no password. The code is sent by the service Resend (USA). It processes your email address and the content of the email and deletes both after 30 days. A data processing agreement with Resend is in place, and the USA is covered by the EU-US Data Privacy Framework and standard contractual clauses. To prevent abuse we remember the email address and a shortened hash of the IP address for each request, usually for one day.</p>
<h3>Heatmap for everyone</h3>
<p>Only if you switch it on does your account count which slopes you skied. Published are a step from 1 to 10 per slope and the number of people taking part, and a slope only once at least 5 different people have skied it. Names, times and tracks are not included. Legal basis: your consent (Art. 6(1)(a) GDPR). If you switch it off, you stop counting after ten minutes at the latest.</p>
<h3>News by email</h3>
<p>Only if you switch it on do we write to you about new resorts and features. Legal basis: your consent (Art. 6(1)(a) GDPR). You withdraw it in the app or with the link in every email.</p>
<h2>How long we keep data</h2>
<p>Account data stays until you delete it. “Delete account” in the app removes the account and all ski days in it from the database immediately. They can remain in backups at Cloudflare for up to 30 more days and then disappear there too. <a href="/delete-account">How to delete your account</a>, also without the app.</p>
<h2>When you write to us</h2>
<p>If you send us an email, we use your address and your message to answer you. The email passes through Cloudflare and the provider of our mailbox. We delete it once your request is settled and no law requires us to keep it. Legal basis: Art. 6(1)(b) and (f) GDPR.</p>
<h2>Aperol button</h2>
<p>The button “Send me an Aperol” is a link to PayPal. The PayPal page only opens when you tap it, nothing is sent there before. PayPal (Europe) S.à r.l. et Cie, S.C.A., Luxembourg, is responsible for the payment. If you pay, PayPal tells us your name, your email address and the amount. Legal basis: Art. 6(1)(b) GDPR.</p>
<h2>App Store and Google Play</h2>
<p>If you download the app from a store, its operator (Apple or Google) processes data under its own responsibility. The privacy policy of the store applies.</p>
<h2>Children and teenagers</h2>
<p>Below the age of 16, parents should agree to taking part, to an account and to the optional switches.</p>
<h2>Your rights</h2>
<p>You can ask for access to your data, have it corrected, deleted or restricted, and receive it in a common format. <b>You can object to processing based on our interests</b> and withdraw consent at any time for the future. Write to {MAIL}.</p>
<p>You can also complain to a data protection authority, for example where you live. The one responsible for us is the <a href="https://www.baden-wuerttemberg.datenschutz.de" rel="noopener">State Commissioner of Baden-Württemberg</a>. In Germany the <a href="https://www.bfdi.bund.de" rel="noopener">Federal Commissioner for Data Protection</a> lists the authorities, in Austria it is the <a href="https://www.dsb.gv.at" rel="noopener">Datenschutzbehörde</a>.</p>
<p>You do not have to give us any data. But without location there is no shared ski day, and without an email address no account. There are no automated decisions about you.</p>
<h2>Changes</h2><p>When the app changes, we update this page. The version with the date above applies.</p>'''

HILFE = f'''<h2>Notfall</h2>{SOS["de"]}<p style="margin-top:14px">Slopeday ruft keine Rettung. Hilferufe in der App gehen nur an deine Gruppe.</p>
<h2>Schreib uns</h2><p>Etwas klappt nicht oder fehlt? Schreib an {MAIL}. Hilfreich sind dein Handymodell und das Skigebiet, bei Kartenfehlern auch die Nummer der Piste.</p>
<h2>Erste Schritte</h2>''' + faq(
('Wie starte ich einen Skitag?', '<ol><li>Wähle dein Skigebiet und tippe auf „Skitag starten“.</li><li>Erlaube den Standort.</li><li>Schick den anderen den Link. Wer ihn öffnet, ist dabei, ohne Konto.</li><li>Tippe auf „Los“.</li></ol>'),
('Brauchen die anderen die App?', '<p>Nein. Der Link öffnet Slopeday auch im Browser. Mit der App bleibt der Standort aber auch bei gesperrtem Handy an, im Browser nur bei eingeschaltetem Bildschirm.</p>'),
('Kann ich es ohne Schnee ausprobieren?', '<p>Ja. Wähle ein Skigebiet und starte dort die Demo. Sie zeigt einen erfundenen Skitag mit fünf Leuten.</p>'),
('Welche Skigebiete gibt es?', '<p>Zurzeit Kitzbühel und Schladming.</p>')) + '<h2>Auf der Piste</h2>' + faq(
('Eine Person fehlt oder steht still', '<p>Meist hat sie gerade kein Netz. Neben dem Namen steht, wie alt die letzte Position ist. Im Browser muss der Bildschirm an bleiben: Vor der Abfahrt auf „Einstecken“ tippen, dann wird er schwarz und bleibt trotzdem an.</p>'),
('Mein Standort wird nicht gefunden', '<ul><li><b>iPhone:</b> Einstellungen, Apps, Slopeday, Standort. Wähle „Immer“ oder „Beim Verwenden“ und schalte „Genauer Standort“ ein.</li><li><b>Android:</b> Einstellungen, Apps, Slopeday, Berechtigungen, Standort. Erlaube den genauen Standort. Schalte für Slopeday außerdem den Akku-Sparmodus aus.</li></ul>'),
('Wie finde ich jemanden?', '<p>Tippe auf den Namen und dann auf „Hinführen“. Die App zeigt den Weg über Pisten und Lifte, auch wenn die Person weiterfährt. „Treffpunkt“ schlägt einen Ort vor, an dem alle am schnellsten sind.</p>'),
('Ein Lift steht oder eine Piste ist gesperrt', '<p>Tippe sie auf der Karte an und dann auf „Ist zu“. Deine Gruppe sieht es, und Routen machen bis Mitternacht einen Bogen darum. Die App bekommt keine Daten der Skigebiete über offene Lifte. Es gilt immer, was vor Ort steht.</p>'),
('Die App braucht viel Akku', '<p>Sperr das Handy: Dann zeichnet die App nichts und braucht weniger. In Pausen und im Lift fragt sie den Standort seltener ab. Kälte leert den Akku, trag das Handy am Körper. Die Sturzerkennung braucht zusätzlich Strom.</p>'),
('Wie genau ist das Lawinenbulletin?', '<p>Die App zeigt nur die Gefahrenstufe des Lawinenwarndienstes. Sie ersetzt nicht den ganzen Bericht. Lies ihn, bevor du eine gesicherte Piste verlässt.</p>')) + '<h2>Sicherheit</h2>' + faq(
('Wie funktioniert die Sturzerkennung?', '<p>Du schaltest sie in deinem Profil ein. Nach einem harten Schlag ohne weitere Bewegung fragt die App: „Alles okay?“ Antwortest du 60 Sekunden lang nicht, bekommt deine Gruppe einen Hilferuf mit deinem Standort.</p><p><b>Sie ist ein Test und kein Rettungssystem.</b> Sie kann einen Sturz übersehen, ohne Grund fragen und braucht Netz. Verlass dich nicht darauf, wenn du allein unterwegs bist.</p>'),
('Wer sieht mich?', '<p>Nur wer euren Link hat, und nur solange du dabei bist. Beende den Skitag, dann sieht dich niemand mehr. Hat jemand den Link, der ihn nicht haben soll, leg in deinem Profil eine neue Gruppe an.</p>')) + '<h2>Skitage und Konto</h2>' + faq(
('Meine Zahlen stimmen nicht', '<p>Sie werden aus GPS und Geländemodell berechnet und können von anderen Apps und Uhren abweichen. Unter Bäumen und in engen Tälern ist GPS ungenauer. Der Heimweg zählt nicht mit.</p>'),
('Neues Handy: Wo sind meine Skitage?', '<p>Ohne Konto liegen sie nur auf dem alten Handy. Leg dort ein Konto an, dann werden sie gesichert. Melde dich danach auf dem neuen Handy mit derselben E-Mail-Adresse an.</p>'),
('Der Code kommt nicht an', '<p>Sieh im Spam-Ordner nach und prüfe die Adresse. Der Code gilt 10 Minuten. Du kannst pro Stunde fünf Codes anfordern.</p>'),
('Wie lösche ich mein Konto?', '<p>Profil, Konto, „Konto löschen“. <a href="/konto-loeschen">Hier steht, was dabei gelöscht wird</a> und wie es ohne App geht.</p>'),
('Das Video vom Tag lässt sich nicht teilen', '<p>Nicht jedes Handy kann im Browser Videos aufnehmen. Probier es in der App oder teile stattdessen das Bild. Lass die Seite während der Aufnahme offen.</p>'))

HELP = f'''<h2>Emergency</h2>{SOS["en"]}<p style="margin-top:14px">Slopeday does not call rescue services. Calls for help in the app only go to your group.</p>
<h2>Write to us</h2><p>Something doesn’t work or is missing? Write to {MAIL}. It helps to know your phone model and the resort, and for map errors the number of the slope.</p>
<h2>First steps</h2>''' + faq(
('How do I start a ski day?', '<ol><li>Choose your resort and tap “Start ski day”.</li><li>Allow location.</li><li>Send the link to the others. Whoever opens it is in, without an account.</li><li>Tap “Go”.</li></ol>'),
('Do the others need the app?', '<p>No. The link also opens Slopeday in a browser. But with the app, location stays on while the phone is locked, in a browser only while the screen is on.</p>'),
('Can I try it without snow?', '<p>Yes. Choose a resort and start the demo there. It shows an invented ski day with five people.</p>'),
('Which resorts are there?', '<p>Currently Kitzbühel and Schladming.</p>')) + '<h2>On the slopes</h2>' + faq(
('Somebody is missing or doesn’t move', '<p>Usually they have no network right now. Next to the name you see how old the last position is. In a browser the screen has to stay on: tap “Pocket” before you ski, then it turns black but stays on.</p>'),
('My location isn’t found', '<ul><li><b>iPhone:</b> Settings, Apps, Slopeday, Location. Choose “Always” or “While Using” and switch on “Precise Location”.</li><li><b>Android:</b> Settings, Apps, Slopeday, Permissions, Location. Allow precise location. Also switch off battery saving for Slopeday.</li></ul>'),
('How do I find somebody?', '<p>Tap the name, then “Take me there”. The app shows the way over slopes and lifts, even while that person keeps skiing. The meeting point button suggests a place that everybody reaches fastest.</p>'),
('A lift stands still or a slope is closed', '<p>Tap it on the map, then “It’s closed”. Your group sees it, and routes avoid it until midnight. The app gets no data from the resorts about open lifts. What the signs on the mountain say always applies.</p>'),
('The app uses a lot of battery', '<p>Lock the phone: the app then draws nothing and uses less. During breaks and on lifts it asks for your location less often. Cold drains the battery, so carry the phone close to your body. Fall detection uses extra power.</p>'),
('How reliable is the avalanche level?', '<p>The app only shows the danger level of the avalanche warning service. It does not replace the full report. Read it before you leave a secured slope.</p>')) + '<h2>Safety</h2>' + faq(
('How does fall detection work?', '<p>You switch it on in your profile. After a hard blow without further movement the app asks: “Are you okay?” If you don’t answer for 60 seconds, your group gets a call for help with your location.</p><p><b>It is a test and not a rescue system.</b> It can miss a fall, ask for no reason, and it needs a network. Don’t rely on it when you are out alone.</p>'),
('Who can see me?', '<p>Only those who have your link, and only while you take part. End the ski day and nobody sees you any more. If somebody has the link who shouldn’t, create a new group in your profile.</p>')) + '<h2>Ski days and account</h2>' + faq(
('My numbers are wrong', '<p>They are worked out from GPS and a terrain model and can differ from other apps and watches. GPS is less precise under trees and in narrow valleys. The way home doesn’t count.</p>'),
('New phone: where are my ski days?', '<p>Without an account they are only on the old phone. Create an account there and they are saved. Then sign in on the new phone with the same email address.</p>'),
('The code doesn’t arrive', '<p>Look in your spam folder and check the address. The code works for 10 minutes. You can request five codes per hour.</p>'),
('How do I delete my account?', '<p>Profile, account, “Delete account”. <a href="/delete-account">Here is what gets deleted</a> and how it works without the app.</p>'),
('The video of my day can’t be shared', '<p>Not every phone can record videos in a browser. Try it in the app or share the picture instead. Keep the page open while recording.</p>'))

LOESCHEN = f'''<p>So löschst du dein Slopeday-Konto und die Daten darin.</p>
<h2>In der App oder im Browser</h2><ol><li>Öffne dein Profil und tippe auf „Konto“.</li><li>Melde dich an, falls du es nicht bist.</li><li>Tippe auf „Konto löschen“ und bestätige.</li></ol><p>Das geht auch ohne App:</p><p><a class="btn" href="/?konto">Konto im Browser öffnen</a></p>
<h2>Per E-Mail</h2><p>Schreib von der E-Mail-Adresse deines Kontos an {MAIL}, Betreff „Konto löschen“. Wir löschen es spätestens innerhalb eines Monats und bestätigen dir das.</p>
<h2>Was gelöscht wird</h2><ul><li>deine E-Mail-Adresse, dein Name und deine Einstellungen im Konto</li><li>alle gesicherten Skitage mit deiner Spur</li><li>deine angemeldeten Handys</li><li>deine Einwilligungen für Heatmap und Neuigkeiten</li></ul><p>In der Datenbank geschieht das sofort. In Sicherungen können die Daten noch bis zu 30 Tage liegen, beim E-Mail-Dienst ebenso die verschickten Codes.</p>
<h2>Was bleibt</h2><p>Skitage auf deinem Handy bleiben dort, bis du sie in der App löschst oder die App deinstallierst. Was Freunde von gemeinsamen Skitagen auf ihren Handys haben, können wir nicht löschen.</p>
<h2>Nur einzelne Skitage löschen</h2><p>Öffne den Skitag in der App und lösch ihn dort. Er verschwindet dann auch aus deinem Konto.</p>'''
DELETE = f'''<p>How to delete your Slopeday account and the data in it.</p>
<h2>In the app or in a browser</h2><ol><li>Open your profile and tap “Account”.</li><li>Sign in if you aren’t.</li><li>Tap “Delete account” and confirm.</li></ol><p>This also works without the app:</p><p><a class="btn" href="/?konto&amp;lang=en">Open account in the browser</a></p>
<h2>By email</h2><p>Write from the email address of your account to {MAIL}, subject “Delete account”. We delete it within one month at the latest and confirm it to you.</p>
<h2>What gets deleted</h2><ul><li>your email address, your name and the settings in the account</li><li>all saved ski days with your track</li><li>the phones you signed in with</li><li>your consent for the heatmap and for news</li></ul><p>In the database this happens immediately. Data can remain in backups for up to 30 more days, and so can the codes sent by the email service.</p>
<h2>What stays</h2><p>Ski days on your phone stay there until you delete them in the app or uninstall it. We cannot delete what friends have on their phones from ski days together.</p>
<h2>Delete single ski days only</h2><p>Open the ski day in the app and delete it there. It then disappears from your account too.</p>'''
IMPRESSUM = f'''<p>Angaben gemäß § 5 DDG</p>{who("de")}<p>Verantwortlich für den Inhalt: {O["name"]}, Anschrift wie oben.</p>
<h2>Karten und Daten</h2><p>Pisten, Lifte und Hütten: © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap-Mitwirkende</a>, ODbL. Wetter und Schneehöhe: GeoSphere Austria, CC BY 4.0. Lawinengefahr: Lawinenwarndienst Tirol und Lawinenwarndienst Steiermark, CC BY 4.0. Schrift: Host Grotesk, SIL Open Font License.</p>
<h2>Haftung</h2><p>Slopeday ist eine Orientierungshilfe. Es gelten immer die Beschilderung und die Anweisungen vor Ort. Die Skigebiete sind an der App nicht beteiligt.</p>'''
IMPRINT = f'''<p>Information according to § 5 DDG (Germany)</p>{who("en")}<p>Responsible for the content: {O["name"]}, address as above.</p>
<h2>Maps and data</h2><p>Slopes, lifts and huts: © <a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap contributors</a>, ODbL. Weather and snow depth: GeoSphere Austria, CC BY 4.0. Avalanche danger: Lawinenwarndienst Tirol and Lawinenwarndienst Steiermark, CC BY 4.0. Font: Host Grotesk, SIL Open Font License.</p>
<h2>Liability</h2><p>Slopeday helps you find your way. Signs and instructions on the mountain always apply. The ski resorts are not involved in the app.</p>'''

P = [('hilfe', 'Hilfe', HILFE, 'help', 'Help', HELP), ('datenschutz', 'Datenschutz', DATENSCHUTZ, 'privacy', 'Privacy', PRIVACY), ('konto-loeschen', 'Konto löschen', LOESCHEN, 'delete-account', 'Delete account', DELETE), ('impressum', 'Impressum', IMPRESSUM, 'imprint', 'Imprint', IMPRINT)]
def page(l, name, title, body, other):
    ol = 'en' if l == 'de' else 'de'; nav = ''.join(f'<a href="/{a}">{b}</a>' for a, b in NAV[l] if a != name); stand = f'<p class="stand">{"Stand" if l == "de" else "As of"} {DATE[l == "en"]}</p>' if name in ('datenschutz', 'privacy') else ''
    return f'''<!DOCTYPE html>
<html lang="{l}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#f1f4f5">
<title>{title} · Slopeday</title>
<link rel="icon" href="/icon.png">
<link rel="alternate" hreflang="{ol}" href="{SITE}/{other}">
<link rel="stylesheet" href="/css/pages.css">
<script src="/js/theme.js"></script>
</head>
<body>
<div class="page">
<div class="top"><a href="/">Slopeday</a><a href="/{other}" hreflang="{ol}" lang="{ol}">{"English" if l == "de" else "Deutsch"}</a></div>
<main><h1>{title}</h1>{stand}
{body}
</main>
<footer>{nav}</footer>
</div>
</body>
</html>
'''
if not F.exists() and '--draft' not in sys.argv: sys.exit('tools/owner.json is missing: name, street, city, country, mail. For a look: --draft')
out = pathlib.Path('/tmp/pages') if '--draft' in sys.argv else ROOT; out.mkdir(exist_ok=True)
for de, dt, db, en, et, eb in P: (out / (de + '.html')).write_text(page('de', de, dt, db, en)); (out / (en + '.html')).write_text(page('en', en, et, eb, de))
print('8 pages in', out)
