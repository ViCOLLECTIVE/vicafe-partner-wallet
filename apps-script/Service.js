/**
 * Geschäftslogik. Alle Abhängigkeiten werden übergeben (Sheet, Mail, Anbieter, Zeit, Sperre, Zähler),
 * damit sie ohne Google-Konto getestet werden kann. Verdrahtung mit den echten Diensten: Code.js.
 *
 * Antworten sind immer {ok:true,...} oder {ok:false,error:<Code>} mit HTTP 200 (Apps Script setzt keine Statuscodes).
 * Fehlercodes: validation, domain_not_allowed, rate_limited, token_invalid, token_expired, token_used, provider, server.
 * Antworten verraten nie, ob eine Adresse schon registriert ist.
 */
function createService(d) {
  var cfg = d.cfg, store = d.store;

  function ok(x) { var o = { ok: true }; for (var k in (x || {})) o[k] = x[k]; return o; }
  function fail(code, x) { var o = { ok: false, error: code }; for (var k in (x || {})) o[k] = x[k]; return o; }
  function iso(date) { return isoZurich(date); }
  function addrKey(email) { return 'att:' + sha256Hex(d.salt + email); }

  /** Gemeinsame Sperren vor jedem Mailversand. Gibt null oder eine Fehlerantwort zurück. */
  function mailGate(member) {
    var now = d.now();
    if (d.counters.mailsToday(ymd(now)) >= cfg.mailGlobalPerDay) { store.log('rate_limited', member ? member.member_id : '', 'global_day'); return fail('rate_limited'); }
    if (d.quota() <= cfg.mailQuotaReserve) { store.log('rate_limited', member ? member.member_id : '', 'quota'); return fail('rate_limited'); }
    if (member) {
      var since = iso(addHours(now, -24));
      if (store.countMailTokensSince(member.member_id, since) >= cfg.mailPerAddressPerDay) { store.log('rate_limited', member.member_id, 'address_day'); return fail('rate_limited'); }
    }
    return null;
  }

  function sendConfirmation(member, locale) {
    var now = d.now(), token = d.newToken();
    store.addToken({ token_hash: sha256Hex(token), kind: 'mail', member_id: member.member_id, created_at: iso(now), expires_at: iso(addHours(now, cfg.tokenTtlHours)), used_at: '' });
    var msg = buildConfirmMail({ firstName: member.first_name, link: cfg.siteUrl + '/karte/?t=' + token, locale: locale || member.locale, ttlHours: cfg.tokenTtlHours, contactEmail: cfg.contactEmail, partner: cfg.partner });
    d.sendMail(msg, member.email_work);
    d.counters.addMail(ymd(now));
    store.log('mail_sent', member.member_id, 'confirm');
  }

  function register(input) {
    if (cfg.turnstileEnabled && !d.turnstile(str_(input.turnstile_token))) return fail('validation');
    // Bots: Honeypot oder zu schnell → stillschweigend «ok», es passiert nichts
    if (str_(input.website).trim() !== '') { store.log('bot', '', 'honeypot'); return ok(); }
    if (!(Number(input.elapsed_ms) >= cfg.minFillMs)) { store.log('bot', '', 'too_fast'); return ok(); }
    if (d.cache.incr('burst:' + iso(d.now()).slice(0, 16), 90) > cfg.burstPerMinute) return fail('rate_limited');

    var fields = {};
    var first = parseName(input.first_name), last = parseName(input.last_name);
    if (!first) fields.first_name = 'required';
    if (!last) fields.last_name = 'required';
    var work = parseEmail(input.email_work, { stripTag: true });
    if (!work.ok) fields.email_work = work.reason;
    var priv = { ok: true, email: '' };
    if (str_(input.email_private).trim() !== '') {
      priv = parseEmail(input.email_private, {});
      if (!priv.ok) fields.email_private = 'format';
    }
    if (Object.keys(fields).length) return fail('validation', { fields: fields });
    if (!domainAllowed(work.domain, cfg)) return fail('domain_not_allowed');
    if (priv.email && domainAllowed(priv.domain, cfg)) return fail('validation', { fields: { email_private: 'same' } });

    if (d.cache.incr(addrKey(work.email), 21600) > cfg.mailPerAddressPerDay) return fail('rate_limited');

    return d.lock(function () {
      var now = d.now();
      var existing = store.findMemberByEmail(work.email);
      var gate = mailGate(existing);
      if (gate) return gate;
      var newsletter = toBool_(input.newsletter);
      var consent = {
        privacy_version: validVersion(input.privacy_version, ''), consent_text_version: validVersion(input.consent_text_version, ''),
        email_private: priv.email, newsletter_optin: newsletter, newsletter_optin_at: newsletter ? iso(now) : '',
        first_name: first, last_name: last, locale: validLocale(input.locale)
      };
      var member;
      if (!existing) {
        member = store.createMember({
          created_at: iso(now), confirmed_at: '', status: STATUS.PENDING, email_work: work.email,
          platform: '', pass_provider: '', pass_id: '', pass_expires_at: '', partner: cfg.partner, discount_pct: cfg.discountPct,
          source: cfg.source, migrated_at: '', notes: '',
          first_name: consent.first_name, last_name: consent.last_name, email_private: consent.email_private,
          newsletter_optin: consent.newsletter_optin, newsletter_optin_at: consent.newsletter_optin_at,
          privacy_version: consent.privacy_version, consent_text_version: consent.consent_text_version, locale: consent.locale
        });
        store.log('register', member.member_id, 'new');
      } else if (existing.status === STATUS.PENDING) {
        // Noch nicht bestätigt: letzte Eingabe gilt (Tippfehler korrigieren). Bestätigte Zeilen bleiben unverändert.
        member = store.updateMember(existing.member_id, consent);
        store.log('register', member.member_id, 'pending_update');
      } else {
        member = existing;
        store.log('register', member.member_id, 'existing');
      }
      sendConfirmation(member, consent.locale); // Sprache der aktuellen Anmeldung, auch bei bereits vorhandener Zeile
      return ok();
    });
  }

  function resend(input) {
    return d.lock(function () {
      var member = null;
      if (input.token !== undefined) {
        if (!isTokenShape(input.token)) return ok(); // verrät nichts
        var rec = store.findToken(sha256Hex(input.token));
        if (rec) member = store.getMember(rec.member_id);
      } else {
        var work = parseEmail(input.email_work, { stripTag: true });
        if (!work.ok || !domainAllowed(work.domain, cfg)) { d.sleep(d.jitter()); return ok(); }
        if (d.cache.incr(addrKey(work.email), 21600) > cfg.mailPerAddressPerDay) return fail('rate_limited');
        member = store.findMemberByEmail(work.email);
      }
      if (!member || member.status === STATUS.ANONYMIZED || member.status === STATUS.EXPIRED || !member.email_work) { d.sleep(d.jitter()); return ok(); }
      var gate = mailGate(member);
      if (gate) return gate;
      sendConfirmation(member);
      store.log('resend', member.member_id, input.token !== undefined ? 'token' : 'email');
      return ok();
    });
  }

  function passInfo(member, handoff) {
    var links = d.provider.getInstallLinks(member.pass_id, member);
    return ok({
      status: member.status === STATUS.INSTALLED ? 'installed' : 'pass_created', handoff: handoff,
      expires_at: member.pass_expires_at || cfg.passExpiresAt,
      member: { first_name: member.first_name, last_name: member.last_name, member_id: member.member_id },
      links: { apple: links.apple, google: links.google }
    });
  }

  function issueHandoff(member) {
    var now = d.now(), token = d.newToken();
    store.addToken({ token_hash: sha256Hex(token), kind: 'handoff', member_id: member.member_id, created_at: iso(now), expires_at: iso(addHours(now, cfg.handoffTtlHours)), used_at: '' });
    return token;
  }

  function confirm(input) {
    if (!isTokenShape(input.token)) return fail('token_invalid');
    return d.lock(function () {
      var now = d.now();
      var rec = store.findToken(sha256Hex(input.token));
      if (!rec || rec.kind !== 'mail') return fail('token_invalid');
      if (new Date(rec.expires_at).getTime() < now.getTime()) return fail(rec.used_at ? 'token_used' : 'token_expired');
      var member = store.getMember(rec.member_id);
      if (!member || member.status === STATUS.ANONYMIZED || member.status === STATUS.EXPIRED || !member.email_work) return fail('token_invalid');
      // Link schon einmal geöffnet (z. B. im In-App-Browser der Mail-App, wo die Wallet nicht klappt):
      // innerhalb der Gültigkeit zeigen wir die vorhandene Karte nochmals, statt «schon benutzt».
      if (rec.used_at) {
        if (!member.pass_id) return fail('token_used');
        var plat0 = validPlatform(input.platform);
        if (plat0 && plat0 !== member.platform) member = store.updateMember(member.member_id, { platform: plat0 });
        return passInfo(member, issueHandoff(member));
      }

      var patch = {};
      if (!member.confirmed_at) { patch.confirmed_at = iso(now); patch.status = STATUS.CONFIRMED; store.log('confirmed', member.member_id, ''); }
      var plat = validPlatform(input.platform);
      if (plat) patch.platform = plat;
      if (Object.keys(patch).length) member = store.updateMember(member.member_id, patch);

      // Karte genau einmal erzeugen. Schlägt der Anbieter fehl, bleibt das Token gültig (Wiederholung möglich).
      if (!member.pass_id) {
        var created = d.provider.createPass(member);
        member = store.updateMember(member.member_id, { pass_provider: d.providerName, pass_id: created.pass_id, pass_expires_at: cfg.passExpiresAt, status: STATUS.PASS_CREATED });
        store.log('pass_created', member.member_id, d.providerName);
      }
      store.markTokenUsed(rec.token_hash, iso(now));
      return passInfo(member, issueHandoff(member));
    });
  }

  function handoffMember(token) {
    if (!isTokenShape(token)) return { err: fail('token_invalid') };
    var rec = store.findToken(sha256Hex(token));
    if (!rec || rec.kind !== 'handoff') return { err: fail('token_invalid') };
    if (new Date(rec.expires_at).getTime() < d.now().getTime()) return { err: fail('token_expired') };
    var m = store.getMember(rec.member_id);
    if (!m || !m.pass_id || m.status === STATUS.ANONYMIZED || m.status === STATUS.EXPIRED) return { err: fail('token_invalid') };
    return { member: m, rec: rec };
  }

  function pass(input) {
    return d.lock(function () {
      var r = handoffMember(input.handoff);
      if (r.err) return r.err;
      var m = r.member, plat = validPlatform(input.platform);
      if (plat && plat !== m.platform) m = store.updateMember(m.member_id, { platform: plat });
      return passInfo(m, input.handoff);
    });
  }

  function installed(input) {
    return d.lock(function () {
      var r = handoffMember(input.handoff);
      if (r.err) return r.err;
      if (r.member.status === STATUS.PASS_CREATED) { store.updateMember(r.member.member_id, { status: STATUS.INSTALLED }); store.log('installed', r.member.member_id, ''); }
      return ok();
    });
  }

  function handle(body) {
    try {
      if (!body || typeof body !== 'object') return fail('validation');
      switch (body.action) {
        case 'register': return register(body);
        case 'resend': return resend(body);
        case 'confirm': return confirm(body);
        case 'pass': return pass(body);
        case 'installed': return installed(body);
        default: return fail('validation');
      }
    } catch (e) {
      var code = e && e.name === 'ProviderError' ? 'provider' : 'server';
      try { store.log('error', '', (e && e.name ? e.name : 'Error') + ':' + (e && e.code ? e.code : '')); } catch (e2) { /* Log darf nie scheitern */ }
      return fail(code);
    }
  }

  return { handle: handle, register: register, resend: resend, confirm: confirm, pass: pass, installed: installed };
}
