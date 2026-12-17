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

Status: `pending` (Mail gesendet) → `confirmed` → `pass_created` → `installed`; `expired` nach Ablauf; `anonymized` nach Aufbewahrung oder Löschung.
Mitgliedsnummer: `PTN-000001` (Präfix über `MEMBER_ID_PREFIX`) aufsteigend. Keine Personalnummer.

## Was die Karte enthält (bei PassEntry)
Vorname, Nachname (nur wenn die Felder in der Vorlage zugeordnet sind), Mitgliedsnummer als externe ID, Ablaufdatum. **Keine** E-Mail-Adresse.

## Export für das neue Loyalty-System (Menü «ViCAFE Wallet»)
- **Export für Odoo:** Name, E-Mail, Referenz (Mitgliedsnummer), Kategorie aus `ODOO_TAG`, Kommentar. Nur Personen, die den Link in der Mail bestätigt haben.
- **Migrationsliste** (ebenfalls nur Bestätigte): private E-Mail, falls vorhanden, sonst Arbeits-E-Mail. Die Newsletter-Einwilligung steht in einer eigenen Spalte, damit sie nie mit der Karte vermischt wird.
- Beide Exporte schützen vor Excel-Formel-Einschleusung (Werte mit `=`, `+`, `-`, `@` am Anfang bekommen ein vorangestelltes Hochkomma).
- Exportdateien gehören in den Ordner `11_Loyalty`, Dateiname mit Endung `_CLAUDE` vor der Dateiendung, und werden nicht per Link geteilt.

## Aufbewahrung und Löschung
- Karte läuft am 30.06.2027 ab. Status `expired`.
- Anonymisierung (täglicher Lauf um 03:00 und über das Menü): 12 Monate nach Ablauf. Gelöscht werden Name, E-Mails, Newsletter-Zeitpunkt und Karten-ID. Bleiben: Mitgliedsnummer, Zeiten, Plattform, Sprache, Newsletter ja/nein (nur für die Statistik).
- Unbestätigte Anmeldungen werden nach 30 Tagen anonymisiert (eigene Ergänzung, nicht im Auftrag gefordert).
- **Löschbegehren:** Menü «Löschbegehren bearbeiten …», E-Mail-Adresse eingeben (Arbeits- oder private Adresse). Das Skript deaktiviert die Karte, löscht deren Daten bei PassEntry (nicht umkehrbar), anonymisiert die Zeile und entfernt die Tokens.
- Wer ins neue Programm übernommen wurde: Datum in die Spalte `migrated_at` eintragen (von Hand). Diese Zeilen werden von der automatischen Anonymisierung nicht angefasst.

## Weitere Orte
- Mailverlauf im Konto, das die Mails versendet («Gesendet»). Dort stehen Name und Adresse. Das Konto nur für diesen Zweck verwenden.
- PassEntry: Karten mit Name. Löschung über `deleteMember` oder im PassEntry-Dashboard.
- Die Webseite speichert nur die Sprachwahl im Browser (`localStorage`, kein Cookie).
