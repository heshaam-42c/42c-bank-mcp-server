const BASE_URL = process.env.BANK_API_BASE_URL || 'http://localhost:3000/apis/banking/v1';
const TOKEN = process.env.BANK_API_TOKEN || '';

function authHeaders() {
  const headers = { Accept: 'application/json' };
  if (TOKEN) {
    headers.Authorization = `Bearer ${TOKEN}`;
  }
  return headers;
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
  const res = await fetch(`${BASE_URL}/account`, { headers: authHeaders() });
  return handleResponse(res, 'GET /account');
}

export async function updateAccount(options) {
  const res = await fetch(`${BASE_URL}/account`, {
    method: 'PUT',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(options),
  });
  return handleResponse(res, 'PUT /account');
}

export async function getAccountBalances() {
  const res = await fetch(`${BASE_URL}/account/balances`, { headers: authHeaders() });
  return handleResponse(res, 'GET /account/balances');
}

export async function getAccountTransactions() {
  const res = await fetch(`${BASE_URL}/account/transactions`, { headers: authHeaders() });
  return handleResponse(res, 'GET /account/transactions');
}

export async function getAccountPayees() {
  const res = await fetch(`${BASE_URL}/account/payees`, { headers: authHeaders() });
  return handleResponse(res, 'GET /account/payees');
}

export async function createPayee(payee) {
  const res = await fetch(`${BASE_URL}/account/payees`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(payee),
  });
  return handleResponse(res, 'POST /account/payees');
}

export async function createCardApplication(application) {
  const res = await fetch(`${BASE_URL}/account/products/cards`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(application),
  });
  return handleResponse(res, 'POST /account/products/cards');
}

export async function getCardApplication() {
  const res = await fetch(`${BASE_URL}/account/products/cards`, { headers: authHeaders() });
  return handleResponse(res, 'GET /account/products/cards');
}

export async function updateCardApplication(referenceId, update) {
  const res = await fetch(`${BASE_URL}/account/products/cards/${encodeURIComponent(referenceId)}`, {
    method: 'PUT',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  });
  return handleResponse(res, `PUT /account/products/cards/${referenceId}`);
}
