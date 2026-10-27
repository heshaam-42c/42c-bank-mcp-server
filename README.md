# 42c Bank MCP Server

A local MCP server exposing nine tools, reachable over two transports:

- **Streamable HTTP** (current MCP spec) at `http://localhost:8788/mcp` — a single endpoint handling GET/POST/DELETE. Point most modern MCP clients and scanners here.
- **Legacy SSE** at `http://localhost:8788/sse` (GET, to open the stream) + `http://localhost:8788/messages?sessionId=...` (POST, for messages) — kept for clients that only support the older two-endpoint SSE transport.

The tools, all backed by the [42c Bank API](../42c-bank-source/backend):

- **`get_account`** — get the account's `accountId`, `name`, `email`, and `address` (`GET /account`).
- **`update_account`** — update optional account settings: `paperStatements`, `cardActivityAlerts`, `smsNotifications`, `accountType` (`PUT /account`).
- **`get_balances`** — get the account balance and currency (`GET /account/balances`).
- **`get_transactions`** — get the account's funds-transfer and bill-payment transactions (`GET /account/transactions`).
- **`get_payees`** — get the account's payee list, up to 10, each a `utility` or `contact` payee (`GET /account/payees`).
- **`add_payee`** — add a new payee. For `payeeType: "utility"`, `name` must be `"electricity bill"` or `"gas bill"` plus `accountNumber`; for `payeeType: "contact"`, any `name` plus `iban` (`POST /account/payees`).
- **`create_card_application`** — apply for a new credit card, optionally choosing a `delivery` method (`"post"` or `"collect"`). Returns a `referenceId` (`POST /account/products/cards`).
- **`get_card_application`** — get the current credit card application: name, delivery, address, status (`GET /account/products/cards`).
- **`update_card_application`** — update the `delivery` and/or `postalAddress` on an application by `referenceId` (`PUT /account/products/cards/{referenceId}`).

## Setup

```bash
cd 42c-bank-mcp-server
npm install
cp .env.example .env
```

Edit `.env`:

- `BANK_API_BASE_URL` — where the 42c Bank API is running (default `http://localhost:3000/apis/banking/v1`).
- `BANK_API_EMAIL` / `BANK_API_PAN` — credentials for the 42c Bank account this server acts as. If the account doesn't exist yet, register it first:

  ```bash
  curl -X POST http://localhost:3000/apis/banking/v1/auth/register \
    -H "Content-Type: application/json" \
    -d '{"name":"Jean Bernard","email":"you@test.com","pan":"33333","address":{"postCode":"06000","country":"FR"}}'
  ```

  The server logs in with `BANK_API_EMAIL`/`BANK_API_PAN` (`POST /auth/login`) the first time it needs a token, caches it, and transparently logs in again whenever the token is about to expire or the API rejects it with 401 — no manual token handling required.

- `PORT` — port for this MCP server itself (default `8788`).

## Run

Make sure the 42c Bank API is running first, then:

```bash
npm start
```

This starts both transports on one server:

- `ALL  http://localhost:8788/mcp` — Streamable HTTP (single endpoint)
- `GET  http://localhost:8788/sse` — legacy SSE stream
- `POST http://localhost:8788/messages?sessionId=<id>` — legacy SSE message endpoint

## Connecting an MCP client

For a client/scanner that speaks Streamable HTTP, point it directly at `http://localhost:8788/mcp`.

For a client that only supports the legacy SSE transport (e.g. via `mcp-remote`), point it at `http://localhost:8788/sse`:

```json
{
  "mcpServers": {
    "42c-bank": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "http://localhost:8788/sse"]
    }
  }
}
```

## Connecting to Claude (using Claude CLI)

```
claude mcp add --transport http 42c-bank http://localhost:8788/mcp
```

## Notes

- The bearer token is obtained and refreshed automatically by logging in with `BANK_API_EMAIL`/`BANK_API_PAN`; there's no token to copy into `.env` by hand.
- The OpenAPI spec (`../42c-bank-source/backend/openapi/42c-bank-openAPI.json`) also defines account deletion, payee deletion, credit card cancellation, fund transfers, bill payments, mortgage appointment booking, and file upload/download — these are intentionally not exposed as tools here.
