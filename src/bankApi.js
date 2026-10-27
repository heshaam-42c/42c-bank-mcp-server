const BASE_URL = process.env.BANK_API_BASE_URL || 'http://localhost:3000/apis/banking/v1';
const EMAIL = process.env.BANK_API_EMAIL || '';
const PAN = process.env.BANK_API_PAN || '';

let cachedToken = null;
let tokenExpiresAt = 0;

async function login() {
  if (!EMAIL || !PAN) {
    throw new Error('BANK_API_EMAIL and BANK_API_PAN must be set to log in to the 42c Bank API');
  }

  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ email: EMAIL, pan: PAN }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`POST /auth/login failed: ${res.status} ${res.statusText}${body ? ` - ${body}` : ''}`);
  }

  const { access, access_expires } = await res.json();
  cachedToken = access;
  // Refresh a little ahead of the real expiry to avoid racing it mid-request.
  tokenExpiresAt = Date.now() + access_expires * 1000 - 5000;
  return cachedToken;
}

async function getToken(forceRelogin) {
  if (forceRelogin || !cachedToken || Date.now() >= tokenExpiresAt) {
    await login();
  }
  return cachedToken;
}

async function authorizedFetch(path, options = {}) {
  const request = async (forceRelogin) => {
    const token = await getToken(forceRelogin);
    return fetch(`${BASE_URL}${path}`, {
      ...options,
      headers: { ...options.headers, Accept: 'application/json', Authorization: `Bearer ${token}` },
    });
  };

  let res = await request(false);
  if (res.status === 401 && cachedToken) {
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

export async function getAccount() {
  const res = await authorizedFetch('/account');
  return handleResponse(res, 'GET /account');
}

export async function updateAccount(options) {
  const res = await authorizedFetch('/account', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  return handleResponse(res, 'PUT /account');
}

export async function getAccountBalances() {
  const res = await authorizedFetch('/account/balances');
  return handleResponse(res, 'GET /account/balances');
}

export async function getAccountTransactions() {
  const res = await authorizedFetch('/account/transactions');
  return handleResponse(res, 'GET /account/transactions');
}

export async function getAccountPayees() {
  const res = await authorizedFetch('/account/payees');
  return handleResponse(res, 'GET /account/payees');
}

export async function createPayee(payee) {
  const res = await authorizedFetch('/account/payees', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payee),
  });
  return handleResponse(res, 'POST /account/payees');
}

export async function createCardApplication(application) {
  const res = await authorizedFetch('/account/products/cards', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(application),
  });
  return handleResponse(res, 'POST /account/products/cards');
}

export async function getCardApplication() {
  const res = await authorizedFetch('/account/products/cards');
  return handleResponse(res, 'GET /account/products/cards');
}

export async function updateCardApplication(referenceId, update) {
  const res = await authorizedFetch(`/account/products/cards/${encodeURIComponent(referenceId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  });
  return handleResponse(res, `PUT /account/products/cards/${referenceId}`);
}
