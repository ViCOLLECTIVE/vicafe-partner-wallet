/** Bestätigungsmail: HTML im ViCAFE-Stil plus Text-Fallback. Ein Button, keine Bilder, kein Tracking. */

function escapeHtml(s) {
  return str_(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

var MAIL_TEXT = {
  de: {
    subject: function (p) { return 'Deine ViCAFE-Karte für ' + p + '-Mitarbeitende'; },
    hello: function (n) { return n ? 'Hallo ' + n + ',' : 'Hallo,'; },
    lead: function (p) { return 'schön, dass du dabei bist. Mit einem Klick bestätigen wir deine ' + p + '-Adresse und erstellen deine Karte für Apple oder Google Wallet.'; },
    button: 'Karte erstellen',
    valid: function (h) { return 'Der Link ist ' + h + ' Stunden gültig.'; },
    fallback: 'Funktioniert der Button nicht? Kopiere diesen Link in deinen Browser:',
    ignore: 'Du hast die Karte nicht angefordert? Dann ignoriere diese Mail, es passiert nichts.',
    perk: '20 % auf alle Kaffeegetränke in allen ViCAFE Espresso Bars.',
    foot: 'ViCOLLECTIVE AG, Untergass 13, 8193 Eglisau'
  },
  en: {
    subject: function (p) { return 'Your ViCAFE card for ' + p + ' employees'; },
    hello: function (n) { return n ? 'Hi ' + n + ',' : 'Hi,'; },
    lead: function (p) { return 'great to have you on board. One click confirms your ' + p + ' address and creates your card for Apple or Google Wallet.'; },
    button: 'Create my card',
    valid: function (h) { return 'The link is valid for ' + h + ' hours.'; },
    fallback: 'Button not working? Copy this link into your browser:',
    ignore: 'You did not request the card? Then simply ignore this email, nothing will happen.',
    perk: '20 % off all coffee drinks at every ViCAFE espresso bar.',
    foot: 'ViCOLLECTIVE AG, Untergass 13, 8193 Eglisau'
  }
};

/** p: {firstName, link, locale, ttlHours, contactEmail, partner}. Gibt {subject, text, html} zurück. */
function buildConfirmMail(p) {
  var t = MAIL_TEXT[validLocale(p.locale)];
  var name = str_(p.firstName);
  var partner = str_(p.partner) || 'Partner';
  var subject = t.subject(partner), lead = t.lead(partner);
  var link = str_(p.link);
  var text = [
    t.hello(name), '', lead, '', t.perk, '', t.button + ': ' + link, '', t.valid(p.ttlHours), '',
    t.ignore, '', p.contactEmail, 'ViCAFE · Culinary & Espresso Bars', t.foot
  ].join('\n');
  var html =
    '<!doctype html><html lang="' + validLocale(p.locale) + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(subject) + '</title></head>' +
    '<body style="margin:0;padding:0;background:#F7F4F3;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F4F3;"><tr><td align="center" style="padding:32px 16px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border-radius:16px;">' +
    '<tr><td style="padding:32px 32px 8px;font-family:Helvetica,Arial,sans-serif;font-size:22px;font-weight:700;letter-spacing:1px;color:#262626;">ViCAFE<div style="margin-top:4px;font-size:11px;line-height:16px;font-weight:400;letter-spacing:3px;text-transform:uppercase;color:#86807D;">Culinary &amp; Espresso Bars</div></td></tr>' +
    '<tr><td style="padding:8px 32px 0;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:24px;color:#262626;">' +
    '<p style="margin:0 0 12px;">' + escapeHtml(t.hello(name)) + '</p><p style="margin:0 0 12px;">' + escapeHtml(lead) + '</p>' +
    '<p style="margin:0 0 24px;color:#5A5655;">' + escapeHtml(t.perk) + '</p></td></tr>' +
    '<tr><td style="padding:0 32px;"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#262626;border-radius:12px;">' +
    '<a href="' + escapeHtml(link) + '" style="display:inline-block;padding:16px 28px;font-family:Helvetica,Arial,sans-serif;font-size:16px;font-weight:600;color:#FFFFFF;text-decoration:none;">' + escapeHtml(t.button) + '</a>' +
    '</td></tr></table></td></tr>' +
    '<tr><td style="padding:20px 32px 0;font-family:Helvetica,Arial,sans-serif;font-size:13px;line-height:20px;color:#5A5655;">' + escapeHtml(t.valid(p.ttlHours)) + '<br>' + escapeHtml(t.fallback) + '<br><span style="word-break:break-all;color:#262626;">' + escapeHtml(link) + '</span></td></tr>' +
    '<tr><td style="padding:20px 32px 32px;font-family:Helvetica,Arial,sans-serif;font-size:12px;line-height:18px;color:#86807D;">' + escapeHtml(t.ignore) + '<br>' + escapeHtml(p.contactEmail) + ' · ' + escapeHtml(t.foot) + '</td></tr>' +
    '</table></td></tr></table></body></html>';
  return { subject: subject, text: text, html: html };
}

/** Versand über MailApp aus dem Konto, das die Web-App bereitstellt. Absendername aus SENDER_NAME. */
function sendMailReal(msg, to, cfg) {
  MailApp.sendEmail({ to: to, subject: msg.subject, body: msg.text, htmlBody: msg.html, name: cfg.senderName, replyTo: cfg.contactEmail, noReply: false });
}
