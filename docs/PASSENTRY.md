# PassEntry: Template und Anbindung

Stand: 17.12.2026. Gelesen in der PassEntry-Doku (docs.passentry.com), Key nur lesend geprüft (Vorlagen-Liste).

## Was die Anbindung macht
1. Nach dem Klick im Bestätigungsmail sucht das Backend per `extId` (= Mitgliedsnummer, z. B. `PTN-000007`) nach einer vorhandenen Karte. Gibt es keine, legt es eine an. So entsteht nie eine zweite Karte pro Person.
2. `POST /api/v1/passes?passTemplate=<ID>&extId=<Mitgliedsnummer>` mit Ablaufdatum (`expiresAt`, 30.06.2027 23:59 Zürich, in UTC umgerechnet) und den Feldwerten.
3. Die Webseite bekommt den Link der gehosteten Installationsseite von PassEntry (`downloadUrl`). Sie erkennt iPhone und Android selbst. Am Desktop zeigt sie einen QR-Code.
4. Bei Ablauf deaktiviert PassEntry die Karte selbst (wird stündlich verarbeitet). Bei `deleteMember()` wird die Karte deaktiviert und danach «nullified» (Name usw. bei PassEntry entfernt, nicht umkehrbar).

## Was in PassEntry einzurichten ist
- **Per-Karte-Werte freischalten lassen.** Namen pro Karte setzt man über die API als `pass.<Feld-ID> = {value}`. PassEntry schreibt dazu: «open beta, nur API, auf Anfrage». Bitte beim PassEntry-Support die Freischaltung für das verwendete Template verlangen. Ohne sie kann die Karte keinen Namen tragen.
- **Apple-Zertifikat:** nichts zu tun. Eine Testkarte der Vorlage liess sich auf einem iPhone im Apple Wallet hinzufügen. Die Apple-Kennung ist also vorhanden. Falls nicht: PassEntry-Support kontaktieren.
- **Template anpassen** (aktuell: schwarzer Hintergrund, Felder `gültig`, `vornae`, `nachname`, `firma`, `email`):
  - Hintergrund Amber `#E6B97D`, Text `#262626`, ViCAFE-Logo.
  - Feld «Name» gross (Header oder Central), «<Partner> 20 %», «Gültig bis 30.06.2027», Mitgliedsnummer als Text.
  - Feld-ID `vornae` ist ein Tippfehler. Besser neu anlegen (`vorname`, `nachname`, `mitgliedsnummer`) und in `PASSENTRY_FIELD_MAP` eintragen.
  - Feld `email` und `firma` entfernen: die E-Mail-Adresse gehört nicht auf die Karte (Datensparsamkeit).
  - Felder, die pro Karte gefüllt werden, müssen im Template überschreibbar sein (`overrideFieldValue`).
- Barcode: PassEntry verlangt keinen. Standard ist **aus**. Falls PassEntry oder Google Wallet trotzdem einen verlangt, `PASSENTRY_BARCODE=true` setzen: QR mit der Mitgliedsnummer. **Er wird an der Kasse nicht gescannt.**

## Script Properties (Apps Script)
| Name | Wert |
|---|---|
| `MOCK_PROVIDER` | `false` im Betrieb |
| `PASSENTRY_API_KEY` | Key (nur hier, nie im Repo) |
| `PASSENTRY_TEMPLATE_ID` | Vorlagen-ID aus dem PassEntry-Dashboard oder per `GET /api/v1/pass-templates` |
| `PASSENTRY_FIELD_MAP` | JSON: Quelle → Feld-ID. Quellen: `first_name`, `last_name`, `full_name`, `member_id`, `valid_until`, `discount`, `partner`. Standard: `{"first_name":"vornae","last_name":"nachname"}` |
| `PASSENTRY_BARCODE` | `false` (Standard) oder `true` |

## Grenzen
- Rate-Limit PassEntry: 10 Anfragen/s pro Endpunkt. Pro Anmeldung entstehen 3 Anfragen. Bei 429 wiederholt das Backend zweimal mit Wartezeit.
- Noch nicht gegen die echte API getestet (keine Testkarte erstellt). Das passiert erst nach Freigabe durch die Projektleitung.
