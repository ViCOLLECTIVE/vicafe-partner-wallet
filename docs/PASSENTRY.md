# PassEntry: Template und Anbindung

Stand: 17.12.2026. Gelesen in der PassEntry-Doku (docs.passentry.com), Key nur lesend geprüft (Vorlagen-Liste).

## Was die Anbindung macht
1. Nach dem Klick im Bestätigungsmail sucht das Backend per `extId` (= Mitgliedsnummer, z. B. `PTN-000007`) nach einer vorhandenen Karte. Gibt es keine, legt es eine an. So entsteht nie eine zweite Karte pro Person.
2. `POST /api/v1/passes?passTemplate=<ID>&extId=<Mitgliedsnummer>` mit Ablaufdatum (`expiresAt`, 31.03.2027 23:59 Zürich, in UTC umgerechnet) und den Feldwerten.
3. Die Webseite bekommt den Link der gehosteten Installationsseite von PassEntry (`downloadUrl`). Sie erkennt iPhone und Android selbst. Am Desktop zeigt sie einen QR-Code.
4. Bei Ablauf deaktiviert PassEntry die Karte selbst (wird stündlich verarbeitet). Bei `deleteMember()` wird die Karte deaktiviert und danach «nullified» (Name usw. bei PassEntry entfernt, nicht umkehrbar).

## Was in PassEntry einzurichten ist
- **Per-Karte-Werte freischalten lassen.** Namen pro Karte setzt man über die API als `pass.<Feld-ID> = {value}`. PassEntry schreibt dazu: «open beta, nur API, auf Anfrage». Bitte beim PassEntry-Support die Freischaltung für das verwendete Template verlangen. Ohne sie kann die Karte keinen Namen tragen.
- **Apple-Zertifikat:** nichts zu tun. Eine Testkarte der Vorlage liess sich auf einem iPhone im Apple Wallet hinzufügen. Die Apple-Kennung ist also vorhanden. Falls nicht: PassEntry-Support kontaktieren.
- **Template (Stand 22.12.2026, umgebaut und veröffentlicht):** Hintergrund `#E6B97D`, Text und Label `#262626`, schwarzes ViCAFE-Logo (transparent). Felder:
  | Position | ID | Label | Wert |
  |---|---|---|---|
  | Header | `gültig` | Partner-Name | Standard «20 %» |
  | Detail 1 | `g_ltig_bis` | Gültig bis | Standard «2027» (fester Text) |
  | Detail 2 | `mitgliedsnr` | Mitgliedsnr. | pro Karte |
  | Detail 3 | `name` | Name | pro Karte (Vor- und Nachname) |

  Die Karte läuft trotzdem am 31.03.2027 ab, das setzt das Backend pro Karte (`expiresAt`). Die Header-ID bleibt `gültig`, weil sie sich bei PassEntry nicht ändern lässt. Das Loyalty-Layout kennt kein grosses Mittelfeld, deshalb steht der Name als Detailfeld. Neue Felder bekommen ihre ID aus dem Label (Umlaute werden zu `_`).
- Ein Schalter «Override value per pass» existiert in der Oberfläche nicht. Felder ohne Standardwert lassen sich pro Karte per API füllen (im Test bestätigt).
- Barcode: PassEntry verlangt keinen. Standard ist **aus**. Falls PassEntry oder Google Wallet trotzdem einen verlangt, `PASSENTRY_BARCODE=true` setzen: QR mit der Mitgliedsnummer. **Er wird an der Kasse nicht gescannt.**

## Betriebsart «Formular» (`PASS_PROVIDER=passentry_form`), Pilot-Variante ohne API
Kein API-Key nötig, keine Freischaltung von Per-Karte-Werten. Nach der Bestätigung bekommt die Person einen Link auf das PassEntry-Ausstellungsformular. Name und Mitgliedsnummer hängen als URL-Parameter dran, PassEntry stellt die Karte beim Öffnen aus.

**In PassEntry (Template → «Enable pass issuance form»):**
1. Formular aktivieren, Formularname festlegen. Adresse: `https://form.passentry.com/<formularname>`.
2. Keine Formularfelder anlegen. Dann erzeugt PassEntry die Karte direkt beim Aufruf.
3. «Custom query parameters»: Parameter den Template-Feldern zuordnen (z. B. `first_name`, `last_name`, `member_id`). Namen müssen mit `PASSENTRY_FORM_PARAMS` übereinstimmen.
4. Template wie oben anpassen (Amber, Name gross, «Gültig bis 31.03.2027» als fester Text, keine E-Mail auf der Karte).

**Script Properties:** `PASS_PROVIDER=passentry_form`, `PASSENTRY_FORM_URL=https://form.passentry.com/<formularname>`, `PASSENTRY_FORM_PARAMS` (JSON Quelle → Parametername, Standard `{"first_name":"first_name","last_name":"last_name","member_id":"member_id"}`), `PASSENTRY_GROUP_TAG` (Standard `pilot-2027`, nur a-z, 0-9, `-`, `_`).

**Grenzen dieser Variante:**
- Die Adresse ist fälschbar, Mehrfachkarten sind möglich. Am Tresen zählt der Ausweis plus Karte.
- Keine automatische Zuordnung Karte ↔ Mitgliedsnummer (`pass_id` ist `form:<Nr>`).
- Kein Ablaufdatum pro Karte: am 31.03.2027 im Dashboard alle Karten mit dem Gruppen-Tag `pilot-2027` gesammelt deaktivieren. Gelöscht wird danach über das Sheet-Menü «Karten jetzt löschen» (die Karten selbst bei Formular-Betrieb von Hand).
- Löschen auf Wunsch (`deleteMember`) anonymisiert nur die Zeile. Die Karte muss im Dashboard von Hand gelöscht werden (nach Vor- und Nachname suchen). Die Funktion meldet das.

## Script Properties (Apps Script)
| Name | Wert |
|---|---|
| `MOCK_PROVIDER` | `false` im Betrieb |
| `PASSENTRY_API_KEY` | Key (nur hier, nie im Repo) |
| `PASSENTRY_TEMPLATE_ID` | Vorlagen-ID aus dem PassEntry-Dashboard oder per `GET /api/v1/pass-templates` |
| `PASSENTRY_FIELD_MAP` | JSON: Quelle → Feld-ID. Quellen: `first_name`, `last_name`, `full_name`, `member_id`, `valid_until`, `discount`, `partner`. Standard: `{"full_name":"name","member_id":"mitgliedsnr"}` |
| `PASSENTRY_BARCODE` | `false` (Standard) oder `true` |

## Grenzen
- Rate-Limit PassEntry: 10 Anfragen/s pro Endpunkt. Pro Anmeldung entstehen 3 Anfragen. Bei 429 wiederholt das Backend zweimal mit Wartezeit.
- Noch nicht gegen die echte API getestet (keine Testkarte erstellt). Das passiert erst nach Freigabe durch die Projektleitung.
