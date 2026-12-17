# CORS-Spike (Phase 0)

Ziel: belegen, dass der Browser per `fetch` einen POST (`text/plain`) an eine Apps-Script-Web-App senden **und die JSON-Antwort lesen** kann.

Stand: **nicht live verifiziert.** Dieser Container erreicht `script.google.com` nicht und ich habe keinen Google-Login. Die Dateien sind fertig, der Test dauert 2 Minuten:
1. Neues Apps-Script-Projekt, `Code.gs` einfügen, «Bereitstellen → Web-App», Ausführen als «Ich», Zugriff «Jeder».
2. `npm run dev`, dann `http://localhost:5173/spike/` öffnen, Exec-URL einfügen, «Test starten».
3. Erwartet: 5× OK. Der erste Aufruf kann 1 bis 2 s dauern (Kaltstart).

Hintergrund: `ViCOLLECTIVE/ebreviews` sendet bereits `text/plain` an Apps Script, aber mit `mode: 'no-cors'` und ohne die Antwort zu lesen. Die Antwort lesen geht nach bisherigem Wissen, weil der Redirect auf `script.googleusercontent.com` mit `Access-Control-Allow-Origin: *` antwortet. Das ist die Annahme, die der Spike prüft. Scheitert er, wäre die Alternative ein Cloudflare Worker, der dieselbe JSON-API vor das Sheet legt.
