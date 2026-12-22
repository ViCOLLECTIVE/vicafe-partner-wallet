# Einrichtung Schritt für Schritt

Für die Projektleitung, ohne Programmierkenntnisse. Rechne mit etwa 1 bis 2 Stunden. Erst im **Testmodus** alles ausprobieren, dann live schalten.
Wo ich eine Bedienung von Google oder GitHub aus dem Kopf beschreibe, kann die Menübezeichnung abweichen. Sinngemäss suchen.

## 1. Google Sheet anlegen
1. In Google Drive den Ordner `11_Loyalty` öffnen, neues Google Sheet, Name: `<Partner>_Wallet_Anmeldungen_2027_CLAUDE`.
2. Teilen: **nur** die berechtigten Personen der Projektleitung. Nie per Link teilen (Link-Freigabe ausgeschaltet lassen).

## 2. Backend einfügen
1. Im Sheet: Erweiterungen → Apps Script.
2. Projekteinstellungen (Zahnrad) → Haken «appsscript.json-Manifestdatei im Editor anzeigen». Inhalt von `apps-script/bundle/appsscript.json` hineinkopieren (ersetzt den vorhandenen).
3. Die Datei `apps-script/bundle/Code.gs` enthält den **ganzen** Code in einem Stück. Im Editor links die Datei `Code.gs` öffnen, den gesamten Inhalt löschen und den Inhalt der Bundle-Datei einfügen. Speichern (Strg+S). Mehr Dateien braucht es nicht.
   (Die Bundle-Datei wird mit `node dev/bundle-gas.mjs` aus den Einzeldateien erzeugt. Entwickler können auch `clasp` nutzen, siehe `apps-script/.clasp.example.json`.)
4. Funktion `setup` auswählen und «Ausführen». Google fragt nach Berechtigungen. Bei «Nicht überprüft» → Erweitert → «Trotzdem öffnen». Das ist normal, das Skript gehört dir.
5. Im Sheet erscheinen die Tabs Dashboard, Members, Log, Config. Der Tab Tokens ist versteckt und geschützt. **Nie exportieren.** Oben gibt es das Menü «ViCAFE Wallet».

## 3. Einstellungen (Script Properties)
Apps Script → Projekteinstellungen → Skripteigenschaften. `setup()` legt Standardwerte an. Für den Test setzen:

| Name | Testphase | Live |
|---|---|---|
| `TEST_MODE` | `true` (erlaubt zusätzlich @vicollective.ch) | `false` |
| `MOCK_PROVIDER` | `true` (keine echten Karten) | `false` |
| `SITE_URL` | die öffentliche Adresse der Webseite | gleich |
| `PARTNER` | Name des Partners (erscheint in der Mail) | gleich |
| `ALLOWED_DOMAINS` | Mail-Domain des Partners | gleich |
| `MEMBER_ID_PREFIX` | z. B. `PTN-` (vor dem ersten echten Eintrag setzen) | gleich |
| `PASSENTRY_API_KEY` | leer | Key (nur hier!) |
| `PASSENTRY_TEMPLATE_ID` | leer | siehe `docs/PASSENTRY.md` |

Weitere Werte (Ablaufdatum, Limits, Aufbewahrung) stehen mit Erklärung in `apps-script/config.example.json`. Das Ablaufdatum steht in `PASS_EXPIRES_AT`, nicht im Code. Im Tab `Config` siehst du die wirksamen Werte (Schlüssel nie).

## 4. Web-App veröffentlichen
1. Bereitstellen → Neue Bereitstellung → Typ «Web-App». Ausführen als: **Ich**. Zugriff: **Jeder**.
2. Die Adresse (endet auf `/exec`) kopieren. Sie ist kein Geheimnis, steht aber nur dort.
3. Bei Änderungen am Code: Bereitstellen → Bereitstellungen verwalten → Bearbeiten → «Neue Version». So bleibt die Adresse gleich.
4. **Absender der Mails** ist das Konto, mit dem du bereitstellst. Nimm ein Konto, das nach aussen passt (z. B. ein Funktionskonto bei ViCOLLECTIVE). Der Anzeigename ist «ViCAFE Wallet». Google-Workspace-Konten dürfen etwa 1500 Mails pro Tag senden, private Konten nur etwa 100.

## 5. CORS-Test (2 Minuten, bitte vor dem Rest)
Annahme, die ich nicht live prüfen konnte: Der Browser darf die Antwort der Apps-Script-Adresse lesen. Anleitung in `spike/README.md`, erwartet wird 5× OK. Meldet er einen Fehler, bitte mir melden, dann gibt es einen Plan B (Cloudflare Worker).

## 6. Webseite veröffentlichen (GitHub Pages)
1. Repo → Settings → Pages → Source: **GitHub Actions**.
2. Repo → Settings → Secrets and variables → Actions → Reiter **Variables**. Dort anlegen (Variablen, nicht Secrets):
   - `VITE_API_URL` = Adresse aus Schritt 4
   - `VITE_PARTNER_NAME` = Name des Partners
   - `VITE_MEMBER_PREFIX` = gleiches Präfix wie `MEMBER_ID_PREFIX`
   - `VITE_ALLOWED_DOMAINS` und `VITE_DEFAULT_DOMAIN` = Mail-Domain des Partners
   - `VITE_CUSTOM_DOMAIN` = Domain der Seite (erzeugt die Datei `CNAME`)
3. Den Branch `claude/p1-ui-mock` nach `main` zusammenführen (Pull Request). Dann baut und veröffentlicht die Action die Seite.
4. Domain: Bei der Domain im DNS einen `CNAME`-Eintrag (z. B. Subdomain `partner`) auf `<organisation>.github.io` setzen. Danach in Settings → Pages die Domain bestätigen und «Enforce HTTPS» einschalten. (Die Datei `CNAME` entsteht beim Build aus `VITE_CUSTOM_DOMAIN`.) Bis es klappt, kann es einige Minuten bis Stunden dauern.

## 7. Probelauf im Testmodus (Mock-Karten)
1. Die Seite unter `SITE_URL` öffnen, mit einer @vicollective.ch-Adresse anmelden.
2. Mail kommt an? Link tippen, Karte erscheint (Mock, nicht in einem Wallet installierbar).
3. Im Sheet: Zeile in Members, Status `pass_created`, Dashboard zählt mit, Log ohne Personendaten.
4. Prüfen: gleiche Adresse nochmals anmelden: es kommt wieder ein Link, es entsteht keine zweite Zeile.

## 8. Echte Karten (PassEntry)
1. Vorlage fertig einrichten und Freischaltung der Per-Karte-Werte abwarten, siehe `docs/PASSENTRY.md`.
2. Script Properties: `PASSENTRY_API_KEY`, `PASSENTRY_TEMPLATE_ID`, `PASSENTRY_FIELD_MAP`, `MOCK_PROVIDER=false`.
   Alternative ohne API: `PASS_PROVIDER=passentry_form`, `PASSENTRY_FORM_URL`, `PASSENTRY_FORM_PARAMS` (siehe docs/PASSENTRY.md, Betriebsart «Formular»).
3. Mit einer eigenen Adresse anmelden, Karte aufs iPhone und auf ein Android-Handy laden. Name und «Gültig bis 31.03.2027» prüfen.
4. In PassEntry unter «Passes» die Karte ansehen, Testkarten danach über Menü «Löschbegehren bearbeiten …» entfernen.

## 9. Live schalten
- [ ] Datenschutzhinweis (`docs/PRIVACY.md`) von der verantwortlichen Person freigeben lassen, Entwurfs-Hinweis auf der Seite entfernen.
- [x] Offizielle Apple-Badges (SVG) und Google-Badges (PNG), DE und EN, liegen unverändert in `public/badges/`.
- [ ] `DELETE_ALLOWED_EMAILS` setzen (Adressen der Personen, die «Karten jetzt löschen» ausführen dürfen, kommagetrennt). Leer = niemand.
- [ ] `TEST_MODE=false`, `MOCK_PROVIDER=false`, Tab `Config` kontrollieren.
- [ ] Testzeilen aus dem Sheet entfernen (Menü «Löschbegehren bearbeiten …»).
- [ ] Testliste auf echten Geräten (`docs/TESTLISTE.md`).
- [ ] Zugriff aufs Sheet nochmals prüfen: nur die berechtigten Personen.
- [ ] GitHub-App auf das eine Repo einschränken (heute hat sie Zugriff auf alle Repos der Organisation).

## Wenn etwas nicht geht
| Problem | Prüfen |
|---|---|
| «Netzwerkfehler» auf der Seite | Adresse in `VITE_API_URL` stimmt, Web-App auf «Jeder» gestellt, neue Version veröffentlicht |
| Keine Mail | Spam-Ordner, Tagesgrenze von Google, im Log nach `mail`-Einträgen suchen |
| Link «ungültig» | Link schon benutzt oder älter als 48 h: auf der Seite «Neuen Link senden» |
| Karte wird nicht angelegt | Log-Tab (Eintrag `error`), PassEntry-Key und Vorlagen-ID, Rate-Limit von PassEntry |
