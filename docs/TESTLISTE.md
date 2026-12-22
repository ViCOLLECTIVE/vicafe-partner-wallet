# Manuelle Tests auf echten Geräten

Vor Livegang, mit echter Karte (nicht Mock). Pro Zeile ✔ oder ✘ plus Bemerkung. Automatische Tests ersetzen das nicht: sie laufen mit Chromium, nicht mit Safari.

| # | Gerät / Mail-App | Schritte | Erwartet | Ergebnis |
|---|---|---|---|---|
| 1 | iPhone, Safari | Seite öffnen, anmelden, Mail im Mail-App-Link tippen | Karte erscheint, «Zu Apple Wallet hinzufügen» legt sie ins Wallet | |
| 2 | iPhone, Gmail-App | Link aus Mail tippen | Seite öffnet. Falls In-App-Browser: Hinweis «im Browser öffnen» erscheint, danach klappt die Karte | |
| 3 | iPhone, Outlook-App | Link tippen | wie 2 | |
| 4 | iPhone, Chrome | Ganzer Ablauf | Karte ins Apple Wallet | |
| 5 | Android, Chrome | Ganzer Ablauf | «Zu Google Wallet hinzufügen» legt sie ins Wallet | |
| 6 | Android, Gmail-App | Link tippen | Seite öffnet, Karte ladbar | |
| 7 | Android, Samsung Internet | Ganzer Ablauf | Karte ladbar | |
| 8 | Computer (Windows, Outlook) | Anmelden, Link in Outlook | QR-Code erscheint, mit dem Handy scannen, Karte ins Wallet | |
| 9 | Computer, Mac Safari | wie 8 | wie 8 | |
| 10 | Beliebig | Link ein zweites Mal öffnen | Hinweis «schon benutzt», Knopf für neuen Link | |
| 11 | Beliebig | Seite der Karte neu laden | Karte bleibt erreichbar ohne neue Mail | |
| 12 | Beliebig | Gleiche Adresse nochmals anmelden | Neue Mail, keine zweite Zeile, keine zweite Karte | |
| 13 | Beliebig | @gmail.com als Arbeits-Adresse | Verständliche Fehlermeldung | |
| 14 | iPhone SE oder kleines Handy | Formular | «Senden» ohne Scrollen sichtbar | |
| 15 | Beliebig | Karte im Wallet ansehen | Name, «<Partner> 20 %», «Gültig bis 31.03.2027», Mitgliedsnummer, ViCAFE-Design, keine E-Mail | |
| 16 | Beliebig | Sprache EN | Alle Texte englisch, Mail ebenfalls bei EN-Anmeldung | |
| 17 | Beliebig | Mail im Spam? | Bestätigungsmail kommt im Posteingang an (mit einer Adresse der Partnerfirma prüfen, deren Mailfilter!) | |
| 18 | Beliebig | Sheet nach den Tests | Zeilen korrekt, Log ohne Personendaten, Dashboard zählt | |
| 19 | Beliebig | Löschbegehren für Testadresse | Karte bei PassEntry weg, Zeile anonymisiert | |
| 20 | Kasse | Karte zeigen | Barista sieht Namen gut lesbar | |
