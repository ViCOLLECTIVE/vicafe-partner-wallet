# ViCAFE Partner-Wallet: Wallet-Karte für Mitarbeitende eines Partnerunternehmens

Anmeldeseite, über die Mitarbeitende eines Partnerunternehmens eine Wallet-Karte (Apple Wallet oder Google Wallet) bekommen: 20 % auf Kaffeegetränke in allen 19 ViCAFE Espresso Bars. Pilot Januar bis Juni 2027, alle Karten laufen am 30.06.2027 ab.

## Ablauf für Mitarbeitende
1. Seite öffnen, Vorname, Nachname und Firmen-E-Mail eintragen (private E-Mail und Newsletter sind freiwillig).
2. Bestätigungsmail öffnen, Link tippen.
3. Karte zum Wallet hinzufügen. Am Computer erscheint ein QR-Code, den man mit dem Handy scannt.
4. An der Kasse: Firmenausweis und Karte zeigen. Es wird **nichts gescannt**. Die Barista vergleicht den Namen und drückt «Partner 20 %» in der Kasse.

## Aufbau
| Teil | Ort | Technik |
|---|---|---|
| Webseite | `index.html`, `karte/`, `standorte/`, `datenschutz/`, `src/` | Vite + TypeScript, ohne Framework, statisch auf GitHub Pages |
| Backend | `apps-script/` | Google Apps Script (Web-App) am Google Sheet |
| Karten | PassEntry über deren API | `apps-script/Providers.js`, austauschbar |
| Tests | `tests/unit`, `tests/e2e` | Vitest, Playwright, axe-core |
| Dokumentation | `docs/` | siehe unten |

Die Webseite spricht nur mit der Apps-Script-Adresse. Keine Cookies, keine Tracker, keine fremden Skripte, Schriften liegen lokal.
Geheimnisse (PassEntry-Key, Salz) liegen **nur** in den Script Properties von Apps Script, nie im Repo und nie in der Webseite.

## Befehle
```bash
npm ci
npm run mock        # Mock-API auf Port 8787 (in einem zweiten Terminal)
npm run dev         # Webseite lokal, spricht mit der Mock-API
npm test            # Unit-Tests (Webseite und Backend-Logik)
npm run test:e2e    # Browser-Tests (iPhone 13, Pixel 7, Desktop 1440) gegen die Mock-API
npm run build       # Produktions-Build nach dist/
npm run size        # JS-Grösse prüfen (Grenze 30 kB gzip)
```
Spezialtokens der Mock-API für Oberflächenzustände: `/karte/?t=demo|expired|used|invalid|installed|slow|netfail`.

## Partner-Einstellungen
Im Repo steht kein Partnername. Name, Domain und Nummernpräfix kommen aus Einstellungen:
- **Webseite:** GitHub-Variablen `VITE_PARTNER_NAME`, `VITE_MEMBER_PREFIX`, `VITE_ALLOWED_DOMAINS`, `VITE_DEFAULT_DOMAIN`, `VITE_CUSTOM_DOMAIN`, `VITE_API_URL` (siehe `.env` für Standardwerte und `docs/SETUP.md`).
- **Backend:** Script Properties `PARTNER`, `ALLOWED_DOMAINS`, `MEMBER_ID_PREFIX`, `SITE_URL`, `SOURCE`, `ODOO_TAG` (siehe `apps-script/config.example.json`).

## Dokumentation
- [`docs/SETUP.md`](docs/SETUP.md): Schritt für Schritt einrichten und live schalten (ohne Programmierkenntnisse)
- [`docs/PASSENTRY.md`](docs/PASSENTRY.md): Kartenvorlage und Anbindung
- [`docs/DATEN.md`](docs/DATEN.md): welche Daten wo liegen, Export, Löschung
- [`docs/PRIVACY.md`](docs/PRIVACY.md): Datenschutzhinweis (Entwurf, vor Livegang freigeben)
- [`docs/TESTLISTE.md`](docs/TESTLISTE.md): manuelle Tests auf echten Geräten
- [`apps-script/README.md`](apps-script/README.md): Backend, API
- [`spike/README.md`](spike/README.md): Test, ob der Browser Apps-Script-Antworten lesen darf

## Nicht Teil dieses Projekts
Login oder Konto, eigene App, Zahlung, QR-Scan an der Kasse, Personalnummer, Sperren einzelner Karten.
