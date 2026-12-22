/** Konfiguration, Spalten, Konstanten. Kein Zugriff auf Google-Dienste ausser in getConfig(). */
var TZ = 'Europe/Zurich';

var COLUMNS = [
  'member_id', 'created_at', 'confirmed_at', 'status', 'first_name', 'last_name', 'email_work', 'email_private',
  'newsletter_optin', 'newsletter_optin_at', 'privacy_version', 'consent_text_version', 'locale', 'platform',
  'pass_provider', 'pass_id', 'pass_expires_at', 'partner', 'discount_pct', 'source', 'migrated_at', 'notes'
];
var TOKEN_COLUMNS = ['token_hash', 'kind', 'member_id', 'created_at', 'expires_at', 'used_at'];
var LOG_COLUMNS = ['ts', 'event', 'member_id', 'detail'];
var SHEETS = { MEMBERS: 'Members', TOKENS: 'Tokens', DASH: 'Dashboard', LOG: 'Log', CONFIG: 'Config', ODOO: 'Export_Odoo', MIGRATION: 'Migration' };
var STATUS = { PENDING: 'pending', CONFIRMED: 'confirmed', PASS_CREATED: 'pass_created', INSTALLED: 'installed', EXPIRED: 'expired', ANONYMIZED: 'anonymized' };
/** Spalten, die beim Anonymisieren geleert werden (Rest bleibt für Statistik: member_id, Zeiten, Plattform, Sprache). */
var PII_COLUMNS = ['first_name', 'last_name', 'email_work', 'email_private', 'newsletter_optin_at', 'pass_id'];
var SECRET_KEY_RE = /KEY|SECRET|TOKEN|SALT|PASSWORD/i;

var CONFIG_DEFAULTS = {
  ALLOWED_DOMAINS: 'partner.example', TEST_MODE: 'false', TEST_DOMAINS: 'vicollective.ch', ALLOW_SUBDOMAINS: 'false',
  SITE_URL: 'https://example.invalid',
  PASS_VALID_FROM: '2027-01-01', PASS_EXPIRES_AT: '2027-03-31T23:59:00+02:00',
  MOCK_PROVIDER: 'true',
  PASSENTRY_BASE_URL: 'https://api.passentry.com', PASSENTRY_TEMPLATE_ID: '',
  PASSENTRY_FIELD_MAP: '{"first_name":"first_name","last_name":"last_name"}', PASSENTRY_BARCODE: 'false',
  PASS_PROVIDER: '', PASSENTRY_FORM_URL: '', PASSENTRY_FORM_PARAMS: '{"first_name":"first_name","last_name":"last_name","member_id":"member_id"}', PASSENTRY_GROUP_TAG: 'pilot-2027',
  SENDER_NAME: 'ViCAFE Wallet', CONTACT_EMAIL: 'info@vicollective.ch',
  MAIL_PER_ADDRESS_PER_DAY: '3', MAIL_GLOBAL_PER_DAY: '1000', MAIL_QUOTA_RESERVE: '100',
  BURST_PER_MINUTE: '40', MIN_FILL_MS: '2000',
  TOKEN_TTL_HOURS: '48', HANDOFF_TTL_HOURS: '48',
  DELETE_ALLOWED_EMAILS: '',
  PARTNER: 'Partner', DISCOUNT_PCT: '20', SOURCE: 'pilot-2027', MEMBER_ID_PREFIX: 'PTN-', ODOO_TAG: 'Partner Pilot',
  TURNSTILE_ENABLED: 'false'
};

function csvList_(s) {
  return String(s || '').split(',').map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean);
}
function num_(v, d) { var n = Number(v); return isFinite(n) && v !== '' && v != null ? n : d; }

/** Reine Funktion: Script Properties (Strings) → typisierte Konfiguration mit Standardwerten. */
function parseConfig(props) {
  var p = {}, k;
  for (k in CONFIG_DEFAULTS) p[k] = CONFIG_DEFAULTS[k];
  for (k in (props || {})) if (props[k] !== '' && props[k] != null) p[k] = props[k];
  var testMode = String(p.TEST_MODE).toLowerCase() === 'true';
  var domains = csvList_(p.ALLOWED_DOMAINS);
  if (testMode) domains = domains.concat(csvList_(p.TEST_DOMAINS));
  return {
    raw: p,
    testMode: testMode,
    allowedDomains: domains,
    allowSubdomains: String(p.ALLOW_SUBDOMAINS).toLowerCase() === 'true',
    siteUrl: String(p.SITE_URL).replace(/\/+$/, ''),
    passValidFrom: p.PASS_VALID_FROM,
    passExpiresAt: p.PASS_EXPIRES_AT,
    mockProvider: String(p.MOCK_PROVIDER).toLowerCase() === 'true',
    senderName: p.SENDER_NAME,
    contactEmail: p.CONTACT_EMAIL,
    mailPerAddressPerDay: num_(p.MAIL_PER_ADDRESS_PER_DAY, 3),
    mailGlobalPerDay: num_(p.MAIL_GLOBAL_PER_DAY, 1000),
    mailQuotaReserve: num_(p.MAIL_QUOTA_RESERVE, 100),
    burstPerMinute: num_(p.BURST_PER_MINUTE, 40),
    minFillMs: num_(p.MIN_FILL_MS, 2000),
    tokenTtlHours: num_(p.TOKEN_TTL_HOURS, 48),
    handoffTtlHours: num_(p.HANDOFF_TTL_HOURS, 48),
    deleteAllowedEmails: String(p.DELETE_ALLOWED_EMAILS || '').split(/[,;\s]+/).map(function (x) { return x.trim().toLowerCase(); }).filter(Boolean),
    partner: p.PARTNER, discountPct: num_(p.DISCOUNT_PCT, 20), source: p.SOURCE,
    memberIdPrefix: p.MEMBER_ID_PREFIX, odooTag: p.ODOO_TAG,
    turnstileEnabled: String(p.TURNSTILE_ENABLED).toLowerCase() === 'true' && !!p.TURNSTILE_SECRET
  };
}

function getConfig() { return parseConfig(PropertiesService.getScriptProperties().getProperties()); }
