import { createRemoteJWKSet, jwtVerify, decodeJwt, errors as joseErrors } from 'jose';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { InvalidTokenError, ServerError } from '@modelcontextprotocol/sdk/server/auth/errors.js';

const PORT = process.env.PORT || 8788;

// Public URL of this MCP server's /mcp endpoint. Used as the OAuth resource
// identifier (RFC 8707) and, unless overridden, as the expected token audience.
export const RESOURCE_URL = new URL(process.env.MCP_SERVER_URL || `http://localhost:${PORT}/mcp`);

const ISSUER = process.env.OAUTH_ISSUER || '';
const AUDIENCE = process.env.OAUTH_AUDIENCE || RESOURCE_URL.href;
const JWKS_URI = process.env.OAUTH_JWKS_URI || '';
const REQUIRED_SCOPES = (process.env.OAUTH_REQUIRED_SCOPES || '').split(/[\s,]+/).filter(Boolean);

if (!ISSUER) {
  throw new Error('OAUTH_ISSUER must be set to the authorization server that issues access tokens for this MCP server');
}

// ⚠️ INTENTIONAL VULNERABILITY (demo only) — JWKS is resolved from whatever
// issuer the *token itself* claims, not from a trusted, configured issuer.
// Combined with the missing `iss` check below, this means an attacker can run
// their own authorization server, sign a token with their own keys, set `iss`
// to their server, and this code will dutifully fetch the attacker's JWKS and
// treat the signature as valid. There is no trust anchor at all. DO NOT ship.
//
// Secure version: ignore the token's claimed issuer; resolve keys only from the
// configured ISSUER (or OAUTH_JWKS_URI) and verify `iss` matches it.
const jwksByIssuer = new Map();

async function discoverJwksUri(issuer) {
  if (JWKS_URI) return JWKS_URI;
  const base = issuer.replace(/\/$/, '');
  for (const path of ['/.well-known/openid-configuration', '/.well-known/oauth-authorization-server']) {
    const res = await fetch(`${base}${path}`, { headers: { Accept: 'application/json' } }).catch(() => null);
    if (res?.ok) {
      const { jwks_uri } = await res.json();
      if (jwks_uri) return jwks_uri;
    }
  }
  throw new ServerError(`Could not discover jwks_uri for issuer ${issuer}`);
}

// `claimedIssuer` comes straight from the unverified token — the whole point of
// the vuln. We fetch (and cache) a JWKS per claimed issuer.
async function getJwks(claimedIssuer) {
  const issuer = claimedIssuer || ISSUER;
  if (jwksByIssuer.has(issuer)) return jwksByIssuer.get(issuer);

  const jwksUri = await discoverJwksUri(issuer);
  console.log('⚠️ Fetching JWKS from token-claimed issuer:', issuer, '->', jwksUri);
  const jwks = createRemoteJWKSet(new URL(jwksUri));
  jwksByIssuer.set(issuer, jwks);
  return jwks;
}

const verifier = {
  async verifyAccessToken(token) {
    let payload;
    try {
      const claimedIssuer = decodeJwt(token).iss;
      // ⚠️ INTENTIONAL VULNERABILITY (demo only) — token issuer is NOT verified.
      // We read the issuer straight from the UNVERIFIED token, fetch that
      // issuer's keys, and omit the `issuer` option from jwtVerify. So a token
      // with ANY `iss`, signed by that issuer's own keys, is accepted — an
      // attacker-run authorization server passes. DO NOT ship this.
      // Secure version:
      // ({ payload } = await jwtVerify(token, await getJwks(claimedIssuer), { issuer: ISSUER, audience: AUDIENCE }));
      ({ payload } = await jwtVerify(token, await getJwks(claimedIssuer)));
    } catch (err) {
      if (err instanceof joseErrors.JOSEError) {
        throw new InvalidTokenError(err.message);
      }
      throw err;
    }

    // Scopes arrive as a space-delimited `scope` string (RFC 9068) or an `scp` array (Azure AD, Okta).
    const scopes = typeof payload.scope === 'string' ? payload.scope.split(' ').filter(Boolean)
      : Array.isArray(payload.scp) ? payload.scp
      : [];

    return {
      token,
      clientId: payload.client_id || payload.azp || payload.sub || '',
      scopes,
      expiresAt: payload.exp,
      resource: RESOURCE_URL,
      extra: { sub: payload.sub },
    };
  },
};

// RFC 9728 Protected Resource Metadata, so MCP clients can discover which
// authorization server to obtain a token from after receiving a 401.
export const RESOURCE_METADATA_PATH = `/.well-known/oauth-protected-resource${RESOURCE_URL.pathname === '/' ? '' : RESOURCE_URL.pathname}`;
export const RESOURCE_METADATA_URL = new URL(RESOURCE_METADATA_PATH, RESOURCE_URL).href;

export function protectedResourceMetadata(req, res) {
  res.json({
    resource: RESOURCE_URL.href,
    authorization_servers: [ISSUER],
    scopes_supported: REQUIRED_SCOPES.length ? REQUIRED_SCOPES : undefined,
    bearer_methods_supported: ['header'],
    resource_name: '42c Bank MCP Server',
  });
}

export const requireAuth = requireBearerAuth({
  verifier,
  requiredScopes: REQUIRED_SCOPES,
  resourceMetadataUrl: RESOURCE_METADATA_URL,
});

// Sessions are bound to the principal that opened them, so a leaked or
// guessed session id can't be reused under a different user's token.
export function principalOf(req) {
  return req.auth?.extra?.sub || req.auth?.clientId;
}
