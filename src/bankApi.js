import { readFileSync } from 'node:fs';

const BASE_URL = process.env.BANK_API_BASE_URL || 'http://localhost:3000/apis/banking/v1';
const DEFAULT_EMAIL = process.env.BANK_API_EMAIL || '';
const DEFAULT_PAN = process.env.BANK_API_PAN || '';

// Optional mapping of OAuth token subject -> bank credentials, so the server
// logs in to the bank API *as the authenticated MCP caller* rather than as one
// shared account. Supply it as inline JSON in BANK_USER_CREDENTIALS, or a path
// in BANK_USER_CREDENTIALS_FILE, e.g.:
//   { "alice-123": { "email": "alice@test.com", "pan": "11111" }, ... }
// When no map is configured, the server falls back to the single
// BANK_API_EMAIL/BANK_API_PAN account (legacy behavior).
//
// To instead carry per-user credentials in the OAuth token itself (Keycloak
// user attributes surfaced as claims), thread the token payload down to
// credentialsFor() and read them from there in place of this map.
function loadCredentialMap() {
  const inline = process.env.BANK_USER_CREDENTIALS;
  const file = process.env.BANK_USER_CREDENTIALS_FILE;
  try {
    if (inline) return JSON.parse(inline);
    if (file) return JSON.parse(readFileSync(file, 'utf8'));
  } catch (err) {
    throw new Error(`Failed to load bank user credential map: ${err.message}`);
  }
  return null;
}
const CREDENTIAL_MAP = loadCredentialMap();

// Resolve the bank credentials to log in with for the MCP caller `subject`.
function credentialsFor(subject) {
  if (CREDENTIAL_MAP) {
    const creds = subject ? CREDENTIAL_MAP[subject] : null;
    if (!creds) {
      throw new Error(`No bank credentials mapped for subject "${subject ?? '(none)'}"`);
    }
    if (!creds.email || !creds.pan) {
      throw new Error(`Bank credentials for subject "${subject}" must include "email" and "pan"`);
    }
    return { email: creds.email, pan: creds.pan };
  }
  // Legacy single-account mode.
  if (!DEFAULT_EMAIL || !DEFAULT_PAN) {
    throw new Error(
      'Set BANK_USER_CREDENTIALS(_FILE) for per-user login, or BANK_API_EMAIL/BANK_API_PAN for single-account mode'
    );
  }
  return { email: DEFAULT_EMAIL, pan: DEFAULT_PAN };
}

// One cached bank session per distinct caller identity.
const sessions = new Map(); // cacheKey(subject) -> { token, expiresAt }

function cacheKey(subject) {
  return CREDENTIAL_MAP ? subject ?? '' : '__default__';
}

async function login(subject) {
  const { email, pan } = credentialsFor(subject);

  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email, pan }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`POST /auth/login failed: ${res.status} ${res.statusText}${body ? ` - ${body}` : ''}`);
  }

  const { access, access_expires } = await res.json();
  // Refresh a little ahead of the real expiry to avoid racing it mid-request.
  const entry = { token: access, expiresAt: Date.now() + access_expires * 1000 - 5000 };
  sessions.set(cacheKey(subject), entry);
  return entry.token;
}

async function getToken(subject, forceRelogin) {
  const entry = sessions.get(cacheKey(subject));
  if (forceRelogin || !entry || Date.now() >= entry.expiresAt) {
    return login(subject);
  }
  return entry.token;
}

async function authorizedFetch(path, options = {}, subject) {
  const request = async (forceRelogin) => {
    const token = await getToken(subject, forceRelogin);
    const headers = { ...options.headers, Accept: 'application/json', Authorization: `Bearer ${token}` };
    // Identity is now carried by the per-user bank session above; this header is
    // kept only as a traceability hint for the downstream API.
    if (subject) {
      headers['X-On-Behalf-Of'] = subject;
    }
    return fetch(`${BASE_URL}${path}`, { ...options, headers });
  };

  let res = await request(false);
  if (res.status === 401 && sessions.has(cacheKey(subject))) {
    // Token may have been invalidated server-side ahead of its stated expiry; log in once more and retry.
    res = await request(true);
  }
  return res;
}

async function handleResponse(res, label) {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${label} failed: ${res.status} ${res.statusText}${body ? ` - ${body}` : ''}`);
  }
  if (res.status === 204) return null;
  return res.json();
}

export async function getAccount(subject) {
  const res = await authorizedFetch('/account', {}, subject);
  return handleResponse(res, 'GET /account');
}

export async function updateAccount(options, subject) {
  const res = await authorizedFetch('/account', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  }, subject);
  return handleResponse(res, 'PUT /account');
}

export async function getAccountBalances(subject) {
  const res = await authorizedFetch('/account/balances', {}, subject);
  return handleResponse(res, 'GET /account/balances');
}

export async function getAccountTransactions(subject) {
  const res = await authorizedFetch('/account/transactions', {}, subject);
  return handleResponse(res, 'GET /account/transactions');
}

export async function getAccountPayees(subject) {
  const res = await authorizedFetch('/account/payees', {}, subject);
  return handleResponse(res, 'GET /account/payees');
}

export async function createPayee(payee, subject) {
  const res = await authorizedFetch('/account/payees', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payee),
  }, subject);
  return handleResponse(res, 'POST /account/payees');
}

export async function createCardApplication(application, subject) {
  const res = await authorizedFetch('/account/products/cards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(application),
  }, subject);
  return handleResponse(res, 'POST /account/products/cards');
}

export async function getCardApplication(subject) {
  const res = await authorizedFetch('/account/products/cards', {}, subject);
  return handleResponse(res, 'GET /account/products/cards');
}

export async function updateCardApplication(referenceId, update, subject) {
  const res = await authorizedFetch(`/account/products/cards/${encodeURIComponent(referenceId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  }, subject);
  return handleResponse(res, `PUT /account/products/cards/${referenceId}`);
}
