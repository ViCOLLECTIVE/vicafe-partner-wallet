/** CORS-Spike: minimale Web-App. Deployen als «Web-App», Ausführen als: Ich, Zugriff: Jeder. */
function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, pong: true, t: Date.now() }))
    .setMimeType(ContentService.MimeType.JSON);
}
function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents); } catch (err) { /* leer */ }
  return ContentService.createTextOutput(JSON.stringify({ ok: true, echo: body.action || null, t: Date.now() }))
    .setMimeType(ContentService.MimeType.JSON);
}
