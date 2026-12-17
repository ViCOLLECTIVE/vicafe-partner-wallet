/** Öffentliche Build-Konfiguration (siehe .env). Keine Geheimnisse. */
const env = import.meta.env;

const list = (v: string | undefined, fallback: string) =>
  (v ?? fallback).split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);

export const config = {
  /** Name des Partnerunternehmens und Präfix der Mitgliedsnummer: kommen aus dem Build (GitHub-Variablen), nicht aus dem Code. */
  partnerName: (env.VITE_PARTNER_NAME as string | undefined) ?? 'Partner',
  memberPrefix: (env.VITE_MEMBER_PREFIX as string | undefined) ?? 'PTN-',
  apiUrl: (env.VITE_API_URL as string | undefined) ?? '',
  /** Nur zur frühen Rückmeldung im Formular. Massgebend ist immer der Server. */
  allowedDomains: list(env.VITE_ALLOWED_DOMAINS as string | undefined, 'partner.example'),
  defaultDomain: ((env.VITE_DEFAULT_DOMAIN as string | undefined) ?? 'partner.example').toLowerCase(),
  contactEmail: (env.VITE_CONTACT_EMAIL as string | undefined) ?? 'info@vicollective.ch',
  passExpiresAt: (env.VITE_PASS_EXPIRES_AT as string | undefined) ?? '2027-06-30T23:59:00+02:00',
  passValidFrom: (env.VITE_PASS_VALID_FROM as string | undefined) ?? '2027-01-01',
  privacyVersion: (env.VITE_PRIVACY_VERSION as string | undefined) ?? '2026-12-17',
  consentTextVersion: (env.VITE_CONSENT_TEXT_VERSION as string | undefined) ?? 'nl-2026-12-17',
  mapsListUrl: (env.VITE_MAPS_LIST_URL as string | undefined) ?? '',
};
