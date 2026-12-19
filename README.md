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
- `MCP_SERVER_URL` — public URL of this server's `/mcp` endpoint (default `http://localhost:8788/mcp`). Advertised as the OAuth resource identifier and used as the default expected token audience.
- `OAUTH_ISSUER` — **required.** The OAuth 2.1 authorization server that issues access tokens for this MCP server (e.g. your Keycloak realm, Auth0 tenant, or Okta authorization server URL). See [Setting up Keycloak](#setting-up-keycloak-as-the-authorization-server) for a local setup.
- `OAUTH_AUDIENCE` — expected `aud` claim in access tokens (defaults to `MCP_SERVER_URL`).
- `OAUTH_JWKS_URI` — JWKS used to verify token signatures. Optional; discovered from the issuer's `/.well-known/openid-configuration` or `/.well-known/oauth-authorization-server` if unset.
- `OAUTH_REQUIRED_SCOPES` — optional space- or comma-separated scopes every token must carry.

## Run

Make sure the 42c Bank API is running first, then:

```bash
npm start
```

This starts both transports on one server:

- `ALL  http://localhost:8788/mcp` — Streamable HTTP (single endpoint)
- `GET  http://localhost:8788/sse` — legacy SSE stream
- `POST http://localhost:8788/messages?sessionId=<id>` — legacy SSE message endpoint

## Authentication

Every MCP endpoint (`/mcp`, `/sse`, `/messages`) requires an OAuth access token, following the [MCP authorization spec](https://modelcontextprotocol.io/specification/2025-06-18/basic/authorization):

```
Authorization: Bearer <access token>
```

Tokens must be JWTs signed by `OAUTH_ISSUER`, with an `aud` matching `OAUTH_AUDIENCE`, an unexpired `exp`, and any `OAUTH_REQUIRED_SCOPES`.

- Missing, malformed, expired, or wrongly-signed/addressed tokens → `401` with a `WWW-Authenticate` header pointing at the protected resource metadata.
- Valid token lacking a required scope → `403` (`insufficient_scope`).
- Each MCP session is bound to the token subject that opened it; reusing a session id with another principal's token → `403`.

OAuth-capable MCP clients discover the authorization server automatically from the unauthenticated [RFC 9728](https://www.rfc-editor.org/rfc/rfc9728) metadata at `GET /.well-known/oauth-protected-resource/mcp`.

This is separate from the server's own outbound login to the 42c Bank API (`BANK_API_EMAIL`/`BANK_API_PAN`).

## Setting up Keycloak as the authorization server

These steps set up a local Keycloak that issues tokens this server accepts. When you're done you'll have:

| Item | Value |
|---|---|
| Realm | `mcp` |
| Issuer (`OAUTH_ISSUER`) | `http://localhost:8080/realms/mcp` |
| Client | `test-bank-client` (confidential) |
| Client scope | `bank`, with an audience mapper adding `http://localhost:8788/mcp` to `aud` |
| Users | `jane`, `lucas` |
| Access token lifespan | raised from Keycloak's 5-minute default |

The names match the [Postman collection](postman/MCP%20OAuth2%20Server.postman_collection.json) and the scan config in [mcp-scan-config/](mcp-scan-config/), so those work without changes.

The menu names below are from the Keycloak 25/26 admin console. Older versions may label things a little differently.

### 1. Run Keycloak

**Note:** Keycloak uses port 8080 by default. Ensure it's not in use or configure Keycloak to use another port to avoid conflict.

```bash
docker run --name keycloak -p 8080:8080 \
  -e KC_BOOTSTRAP_ADMIN_USERNAME=admin \
  -e KC_BOOTSTRAP_ADMIN_PASSWORD=admin \
  quay.io/keycloak/keycloak:26.0 start-dev
```

Open http://localhost:8080 and sign in as `admin` / `admin`. On Keycloak versions before 26, the variables are named `KEYCLOAK_ADMIN` / `KEYCLOAK_ADMIN_PASSWORD`.

### 2. Create the `mcp` realm

1. Open the realm dropdown at the top left (it shows **Keycloak** / **master**) and click **Create realm**.
2. **Realm name:** `mcp`. Leave **Enabled** on and click **Create**.

Do everything that follows inside the `mcp` realm. The realm sets the token's issuer: tokens from this realm carry `iss: http://localhost:8080/realms/mcp`, and that's the value for `OAUTH_ISSUER`.

### 3. Create the `bank` client scope and its audience mapper

The server rejects tokens unless `aud` contains `OAUTH_AUDIENCE` (`http://localhost:8788/mcp`) and `scope` contains every scope in `OAUTH_REQUIRED_SCOPES` (`bank`). Keycloak doesn't add a custom audience by default. One client scope covers both requirements.

1. Go to **Client scopes → Create client scope**.
   - **Name:** `bank`
   - **Description:** `Access to the 42c Bank MCP server`
   - **Type:** `None` (you attach it to the client in the next step)
   - **Protocol:** `OpenID Connect`
   - **Include in token scope:** **On**. Without this, `bank` won't appear in the token's `scope` claim and requests fail with `403 insufficient_scope`.
   - Click **Save**.
2. Open the **Mappers** tab of the `bank` scope and click **Configure a new mapper → Audience**.
   - **Name:** `mcp-audience`
   - **Included Client Audience:** leave empty
   - **Included Custom Audience:** `http://localhost:8788/mcp` (must equal `OAUTH_AUDIENCE`, or `MCP_SERVER_URL` if that's unset)
   - **Add to access token:** **On**
   - **Add to ID token:** Off
   - **Add to token introspection:** On
   - Click **Save**.

### 4. Create the `test-bank-client` client

1. Go to **Clients → Create client**.
   - **Client type:** `OpenID Connect`
   - **Client ID:** `test-bank-client`
   - **Name:** `42c Bank MCP test client`
   - Click **Next**.
2. Set the **Capability config**:
   - **Client authentication:** **On** (a confidential client with a secret)
   - **Authentication flow:**
     - **Standard flow:** On. Used by interactive MCP clients that use the authorization code flow.
     - **Direct access grants:** On. Used for the `password` grant (the *Get Token (Jane)* / *(Lucas)* requests).
     - **Service accounts roles:** On. Used for the `client_credentials` grant (*Get Token (Client)*).
   - Click **Next**.
3. Set the **Login settings**. These are only needed for the standard (browser) flow:
   - **Valid redirect URIs:** the OAuth callback URL of each MCP client that will sign users in through the browser (desktop and CLI clients usually use a `http://localhost:<port>/...` callback; check your client's docs). Skip this if you only use the `password` and `client_credentials` grants.
   - **Web origins:** `+`
   - Click **Save**.
4. On the client's **Client scopes** tab, click **Add client scope**, select `bank`, and choose **Add → Default**. A *Default* scope goes into every token issued to this client, even when the request has no `scope` parameter. If you choose *Optional* instead, callers must send `scope=bank` in the token request.

   Keep the built-in `basic` scope assigned as Default as well. On Keycloak 25+, it supplies the `sub` claim. The server uses `sub` to bind MCP sessions and to look up per-user bank credentials.
5. On the **Credentials** tab, copy the **Client secret**. You'll need it to request tokens (in Postman it's the collection's client secret value).

### 5. Create the users

Create one Keycloak user per person who will call the MCP server. The Postman collection expects `jane` and `lucas`:

1. Go to **Users → Add user**.
   - **Username:** `jane`
   - **Email:** `janedoe@email.com`, **Email verified:** On
   - **First name:** `Jane`, **Last name:** `Doe`
   - Click **Create**.

   Fill in email, first name and last name. With Keycloak's default user profile, a user missing any of them gets *"Account is not fully set up"* on the password grant.
2. On the **Credentials** tab, click **Set password**, enter a password, and turn **Temporary** **Off** (a temporary password also blocks the password grant). Click **Save**.
3. Repeat for `lucas` (e.g. `ljansen@email.com`, Lucas Jansen).

**Map each user to a bank account.** The `sub` in a Keycloak token is the user's **ID** (a UUID on the user's **Details** tab), not the username. To have the server call the bank API *as the authenticated user* rather than as one shared account, map each user ID to that user's 42c Bank credentials in `.env`:

```bash
BANK_USER_CREDENTIALS={"<jane-user-id>":{"email":"janedoe@email.com","pan":"<pan>"},"<lucas-user-id>":{"email":"ljansen@email.com","pan":"<pan>"}}
# or point BANK_USER_CREDENTIALS_FILE at a JSON file with the same shape
```

Each bank account must exist (register it with `POST /auth/register`, as shown in [Setup](#setup)). If `BANK_USER_CREDENTIALS` is unset, every caller shares the `BANK_API_EMAIL`/`BANK_API_PAN` account. A `client_credentials` token's `sub` is the client's service-account user ID; add it to the map too if you call tools with that token.

### 6. Set the token TTL

Keycloak access tokens last **5 minutes** by default. That's short for manual testing and scans, where a token is fetched once and reused.

- **Realm-wide:** go to **Realm settings → Tokens → Access tokens** and set **Access Token Lifespan** (e.g. `1 Hour`), then click **Save**.
- **This client only (optional override):** go to **Clients → `test-bank-client` → Advanced → Advanced settings** and set **Access Token Lifespan**. This takes precedence over the realm value.

If clients use refresh tokens, also check **Realm settings → Sessions → SSO Session Idle / SSO Session Max**. A refresh token can't outlive the session.

The server checks `exp` on every request. An expired token gets `401` with a `WWW-Authenticate` header, and the client has to fetch a new one. Keep the lifespan short anywhere other than a local demo.

### 7. Point the MCP server at Keycloak

In `.env`:

```bash
OAUTH_ISSUER=http://localhost:8080/realms/mcp
OAUTH_AUDIENCE=http://localhost:8788/mcp
OAUTH_REQUIRED_SCOPES=bank
# OAUTH_JWKS_URI can stay empty — it's discovered from
# http://localhost:8080/realms/mcp/.well-known/openid-configuration
```

Restart the server (`npm start`).

### 8. Verify

Get a token as `jane`:

```bash
TOKEN=$(curl -s -X POST http://localhost:8080/realms/mcp/protocol/openid-connect/token \
  -d grant_type=password \
  -d client_id=test-bank-client \
  -d client_secret="$CLIENT_SECRET" \
  -d username=jane \
  -d password="$JANE_PASSWORD" | jq -r .access_token)
```

Paste it into [jwt.io](https://jwt.io) or decode it locally, and check for:

- `"iss": "http://localhost:8080/realms/mcp"`
- `"aud"` including `"http://localhost:8788/mcp"`
- `"scope"` including `"bank"`
- `"sub"`: Jane's user ID
- `"exp"`: the issue time plus the lifespan you set

Then call the MCP server:

```bash
curl -i -X POST http://localhost:8788/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18","capabilities":{},"clientInfo":{"name":"curl","version":"1.0"}}}'
```

A `200` with an `Mcp-Session-Id` header means the token was accepted. Common failures:

| Response | Likely cause |
|---|---|
| `401`, `invalid_token` mentioning audience | The audience mapper is missing, or its custom audience doesn't match `OAUTH_AUDIENCE` exactly |
| `403 insufficient_scope` | `bank` isn't a Default scope on the client, or **Include in token scope** is off |
| `401` with an expired token | The lifespan is too short. Fetch a new token or raise the TTL (step 6) |
| Keycloak `invalid_grant: Account is not fully set up` | The user is missing email/first/last name, or has a temporary password |
| Keycloak `unauthorized_client` | **Direct access grants** or **Service accounts roles** is off for the grant you're using |

### Testing with 42Crunch MCP Scanner:
```
export PLATFORM_API_KEY=<42crunch-api-key>
export PLATFORM_URL=https://demolabs.42crunch.cloud
export PLATFORM_MCP_ID=<42crunch-mcp-id>
export MCP_URL=http://localhost:8788/mcp
export MCP_SCAN_TOKEN=<mcp-oauth2-token>
export MCP_SCAN_OTHER_AUDIENCE=<mcp-oauth2-token>
```

```
###### Generate the contract, write it locally and push it to the platform
./mcp-scanner discover --addr "$MCP_URL" --bearer "$MCP_SCAN_TOKEN" \
  --mcp-id "$PLATFORM_MCP_ID" --api-key "$PLATFORM_API_KEY" -o 42c-bank/contract.yaml
```

```
###### Contract-driven scan, report pushed to the platform
./mcp-scanner security --addr "$MCP_URL" --bearer "$MCP_SCAN_TOKEN" \
  --contract 42c-bank/contract.yaml --scan-config mcp-scan-config/scan.yaml \
  --mcp-id "$PLATFORM_MCP_ID" --api-key "$PLATFORM_API_KEY" --report 42c-bank/scan-report.json
```

### Optional: negative-test tokens for scans

The scan config can use extra tokens to check that the server rejects bad ones:

- **Wrong audience** (`MCP_SCAN_OTHER_AUDIENCE`): create a second client in `mcp` (e.g. `test-vehicles-client`, service accounts on) **without** the `bank` scope. Its tokens are validly signed but lack the `http://localhost:8788/mcp` audience.
- **Wrong issuer** (*Get Token (Wrong Issuer)* in Postman): create a `test-bank-client` client in the `master` realm. Its tokens carry `iss: http://localhost:8080/realms/master`.
- **Expired** (`MCP_SCAN_EXPIRED`): temporarily set the client's Access Token Lifespan to 1 minute, get a token, and wait for it to expire.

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
