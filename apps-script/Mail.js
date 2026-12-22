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
    tagline: 'Culinary & Espresso Bars',
    perkShort: 'Dein Kaffeevorteil',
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
    tagline: 'Culinary & Espresso Bars',
    perkShort: 'Your coffee perk',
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
    t.ignore, '', p.contactEmail, t.foot
  ].join('\n');
  var F = 'font-family:Helvetica,Arial,sans-serif;';
  var tag = escapeHtml(partner) + ' ' + escapeHtml(String(p.discountPct || 20)) + ' %';
  var html =
    '<!doctype html><html lang="' + validLocale(p.locale) + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>' + escapeHtml(subject) + '</title></head>' +
    '<body style="margin:0;padding:0;background:#F7F4F3;">' +
    '<div style="display:none;max-height:0;overflow:hidden;opacity:0;">' + escapeHtml(t.perk) + '</div>' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F7F4F3;"><tr><td align="center" style="padding:24px 12px;">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#FFFFFF;border-radius:20px;overflow:hidden;">' +
    // Kopfband in Amber mit Wortmarke
    '<tr><td align="center" bgcolor="#E6B97D" style="background:#E6B97D;padding:28px 32px 24px;' + F + 'color:#262626;">' +
    '<div style="font-size:30px;line-height:34px;font-weight:700;letter-spacing:4px;">ViCAFE</div>' +
    '<div style="margin-top:6px;font-size:11px;line-height:16px;letter-spacing:3px;text-transform:uppercase;color:#55411F;">' + escapeHtml(t.tagline) + '</div></td></tr>' +
    // Text
    '<tr><td style="padding:32px 32px 0;' + F + 'font-size:16px;line-height:25px;color:#262626;">' +
    '<p style="margin:0 0 12px;font-size:20px;line-height:28px;font-weight:600;">' + escapeHtml(t.hello(name)) + '</p><p style="margin:0 0 24px;">' + escapeHtml(lead) + '</p></td></tr>' +
    // Kartenvorschau
    '<tr><td style="padding:0 32px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#E6B97D;border-radius:16px;"><tr>' +
    '<td style="padding:20px 22px;' + F + 'color:#262626;font-size:13px;line-height:18px;letter-spacing:2px;text-transform:uppercase;"><b style="font-size:16px;letter-spacing:3px;">ViCAFE</b></td>' +
    '<td align="right" style="padding:20px 22px;"><span style="display:inline-block;padding:6px 14px;background:#262626;border-radius:999px;' + F + 'font-size:14px;font-weight:600;color:#E6B97D;">' + tag + '</span></td></tr>' +
    '<tr><td colspan="2" style="padding:6px 22px 22px;' + F + 'font-size:20px;line-height:26px;font-weight:500;color:#262626;">' + escapeHtml(t.perkShort) + '</td></tr></table></td></tr>' +
    '<tr><td style="padding:14px 32px 0;' + F + 'font-size:14px;line-height:21px;color:#5A5655;">' + escapeHtml(t.perk) + '</td></tr>' +
    // Button
    '<tr><td style="padding:28px 32px 0;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%"><tr><td align="center" bgcolor="#262626" style="background:#262626;border-radius:14px;">' +
    '<a href="' + escapeHtml(link) + '" style="display:block;padding:18px 28px;' + F + 'font-size:17px;font-weight:600;color:#E6B97D;text-decoration:none;">' + escapeHtml(t.button) + '</a>' +
    '</td></tr></table></td></tr>' +
    '<tr><td style="padding:20px 32px 0;' + F + 'font-size:13px;line-height:20px;color:#5A5655;">' + escapeHtml(t.valid(p.ttlHours)) + '<br>' + escapeHtml(t.fallback) + '<br><span style="word-break:break-all;color:#262626;">' + escapeHtml(link) + '</span></td></tr>' +
    '<tr><td style="padding:28px 32px 0;"><div style="border-top:1px solid #E2DCD8;font-size:0;line-height:0;">&nbsp;</div></td></tr>' +
    '<tr><td style="padding:16px 32px 32px;' + F + 'font-size:12px;line-height:18px;color:#86807D;">' + escapeHtml(t.ignore) + '<br>' + escapeHtml(p.contactEmail) + ' · ' + escapeHtml(t.foot) + '</td></tr>' +
    '</table></td></tr></table></body></html>';
  return { subject: subject, text: text, html: html };
}

/** Versand über MailApp aus dem Konto, das die Web-App bereitstellt. Absendername aus SENDER_NAME. */
function sendMailReal(msg, to, cfg) {
  MailApp.sendEmail({ to: to, subject: msg.subject, body: msg.text, htmlBody: msg.html, name: cfg.senderName, replyTo: cfg.contactEmail, noReply: false });
}
