# Daten: was wo liegt

## Google Sheet `<Partner>_Wallet_Anmeldungen_2027_CLAUDE`
Zugriff nur für die berechtigten Personen der Projektleitung, nie per Link.

| Tab | Inhalt |
|---|---|
| `Members` | eine Zeile pro Person. Spalten: member_id, created_at, confirmed_at, status, first_name, last_name, email_work, email_private, newsletter_optin, newsletter_optin_at, privacy_version, consent_text_version, locale, platform, pass_provider, pass_id, pass_expires_at, partner, discount_pct, source, migrated_at, notes |
| `Tokens` (versteckt, geschützt) | nur Hashes der Bestätigungslinks, nie die Links selbst. Nicht exportieren |
| `Dashboard` | Formeln: Anmeldungen, Bestätigte, Karten, Installationen, Newsletter-Quote, Plattformen, Wochenverlauf |
| `Log` | Ereignisse mit member_id, **keine** Personendaten, keine IP, kein Browser |
| `Config` | Spiegel der Einstellungen, ohne Schlüssel |
| `Export_Odoo`, `Migration` | werden bei Bedarf erzeugt |

Status: `pending` (Mail gesendet) → `confirmed` → `pass_created` → `installed`; `expired` nach Ablauf (nur im Sheet); `anonymized` nach «Karten jetzt löschen» oder Löschbegehren.
Mitgliedsnummer: `PTN-000001` (Präfix über `MEMBER_ID_PREFIX`) aufsteigend. Keine Personalnummer.

## Was die Karte enthält (bei PassEntry)
Vorname, Nachname (nur wenn die Felder in der Vorlage zugeordnet sind), Mitgliedsnummer als externe ID, Ablaufdatum. **Keine** E-Mail-Adresse.

## Export für das neue Loyalty-System (Menü «ViCAFE Wallet»)
- **Export für Odoo:** Name, E-Mail, Referenz (Mitgliedsnummer), Kategorie aus `ODOO_TAG`, Kommentar. Nur Personen, die den Link in der Mail bestätigt haben.
- **Migrationsliste** (ebenfalls nur Bestätigte): private E-Mail, falls vorhanden, sonst Arbeits-E-Mail. Die Newsletter-Einwilligung steht in einer eigenen Spalte, damit sie nie mit der Karte vermischt wird.
- Beide Exporte schützen vor Excel-Formel-Einschleusung (Werte mit `=`, `+`, `-`, `@` am Anfang bekommen ein vorangestelltes Hochkomma).
- Exportdateien gehören in den Ordner `11_Loyalty`, Dateiname mit Endung `_CLAUDE` vor der Dateiendung, und werden nicht per Link geteilt.

## Aufbewahrung und Löschung
**Es wird nichts automatisch gelöscht.**
- Karte läuft am 31.03.2027 ab (`PASS_EXPIRES_AT`, Konfiguration). Der tägliche Lauf (03:00) setzt Karten danach nur im Sheet auf `expired`. Das gilt für `confirmed`, `pass_created` und `installed`.
- Die Anonymisierung nach 12 Monaten und das Löschen unbestätigter Anmeldungen nach 30 Tagen gibt es nicht mehr. Unbestätigte Zeilen bleiben bis zur manuellen Löschung stehen.
- **Menü «Karten jetzt löschen …»**, nur für Adressen in `DELETE_ALLOWED_EMAILS` (Noah, Oli, Pascal). Ablauf: Trockenlauf mit Anzahl (Karten, Zeilen, migrierte Zeilen), dann Bestätigungsdialog (Ja/Nein). Danach:
  - Alle Karten werden beim Anbieter gelöscht (PassEntry: deaktivieren, dann «Nullify», nicht umkehrbar).
  - Alle Zeilen werden anonymisiert (Status `anonymized`). Gelöscht werden Name, E-Mails, Newsletter-Zeitpunkt und Karten-ID. Bleiben: Mitgliedsnummer, Zeiten, Plattform, Sprache, Newsletter ja/nein (nur für die Statistik).
  - **Ausnahme `migrated_at`:** Die Zeile bleibt unverändert, nur die Karte wird gelöscht (`pass_id` leer, Vermerk in `notes`).
  - Schlägt das Löschen einer Karte fehl, bleibt die Zeile unverändert. Menü nochmals ausführen.
  - Apps Script bricht nach 6 Minuten ab. Der Lauf hört nach 4,5 Minuten auf und meldet «Noch offen». Dann nochmals ausführen. Bei ca. 2900 Karten sind das einige Durchgänge (PassEntry: 10 Anfragen pro Sekunde).
  - Beim Formular-Betrieb (`passentry_form`) kann das Skript keine Karten löschen. Das Menü anonymisiert dann nur die Zeilen und weist darauf hin, die Karten im PassEntry-Dashboard von Hand zu löschen (Gruppen-Tag `pilot-2027`).
- **Löschbegehren einer Person:** Menü «Löschbegehren bearbeiten …», E-Mail-Adresse eingeben (Arbeits- oder private Adresse). Das Skript löscht die Karte beim Anbieter, anonymisiert die Zeile und entfernt die Tokens.
- Übernahme in die ViCAFE App: Es werden alle bestätigten Teilnehmenden übernommen (Menü «Migrationsliste erstellen» oder «Export für Odoo»). Danach trägst du bei allen übernommenen Zeilen das Datum in die Spalte `migrated_at` ein. Diese Zeilen behält «Karten jetzt löschen» (nur die Karte wird gelöscht). Die Daten werden im Programm nur genutzt, wenn jemand die App herunterlädt. Marketing nur bei `newsletter_optin`.
- **Dashboard:** «Karten, die noch nicht gelöscht sind» (Zeilen mit Karten-ID, nicht anonymisiert), Ablaufdatum und «Tage seit Ablauf».
- Das Ereignis `cleanup` im Log enthält nur Zähler, keine Personendaten.

## Weitere Orte
- Mailverlauf im Konto, das die Mails versendet («Gesendet»). Dort stehen Name und Adresse. Das Konto nur für diesen Zweck verwenden.
- PassEntry: Karten mit Name. Löschung über `deleteMember` oder im PassEntry-Dashboard.
- Die Webseite speichert nur die Sprachwahl im Browser (`localStorage`, kein Cookie).
