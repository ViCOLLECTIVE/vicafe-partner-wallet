# apps-script/ (Backend)

JSON-API als Google-Apps-Script-Web-App, gebunden an das Sheet `<Partner>_Wallet_Anmeldungen_2027_CLAUDE`.
Ausführlich Schritt für Schritt: `docs/SETUP.md`.

| Datei | Inhalt |
|---|---|
| `Config.js` | Spalten, Konstanten, Script Properties → Konfiguration (`parseConfig`) |
| `Lib.js` | reine Hilfsfunktionen: Normalisierung, Token, Formel-Schutz, Zeilenbau |
| `Service.js` | Geschäftslogik (`register`, `resend`, `confirm`, `pass`, `installed`), alle Abhängigkeiten übergeben |
| `SheetStore.js` | Sheet-Zugriff (Members, Tokens, Log) |
| `Mail.js` | Bestätigungsmail (HTML und Text), Versand über `MailApp` |
| `Providers.js` | `WalletProvider`-Vertrag, `MockProvider`, `PassEntryProvider` (siehe `docs/PASSENTRY.md`) |
| `Retention.js` | `expired` setzen, «Karten jetzt löschen» (Trockenlauf, Ausführung), keine automatische Löschung |
| `Export.js` | `exportForOdoo()`, `buildMigrationList()`, `deleteMember(email)` |
| `Setup.js` | `setup()`, Menü «ViCAFE Wallet», Trigger, Dashboard |
| `Code.js` | `doGet`/`doPost`, Verdrahtung mit LockService, CacheService, MailApp |

## API (POST, Content-Type `text/plain`, Body JSON)

| action | Eingabe | Antwort bei Erfolg |
|---|---|---|
| `register` | first_name, last_name, email_work, email_private, newsletter, locale, website (Honeypot), elapsed_ms, privacy_version, consent_text_version | `{ok:true}` |
| `resend` | `email_work` oder `token` | `{ok:true}` |
| `confirm` | token, platform | `{ok:true,status,handoff,expires_at,member,links}` |
| `pass` | handoff, platform | wie `confirm` |
| `installed` | handoff | `{ok:true}` |

Fehler: `{ok:false,error}` mit `validation`, `domain_not_allowed`, `rate_limited`, `token_invalid`, `token_expired`, `token_used`, `provider`, `server`. HTTP-Status ist immer 200.
`GET ?a=ping` weckt das Script auf.

## Tests
Die Logik läuft in Node ohne Google-Konto (`npm test`, `tests/unit/gas-*.test.ts`, Attrappen für die Google-Dienste).
**Nicht** getestet ist der Code, der echte Google-Dienste anspricht (`SheetStore`, `Setup`, `Code`, Dashboard-Formeln, `MailApp`). Das braucht einen Probelauf im Testmodus (siehe SETUP).
