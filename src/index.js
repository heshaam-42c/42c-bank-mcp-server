import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { isInitializeRequest } from '@modelcontextprotocol/sdk/types.js';
import { getAccountInputSchema, getAccount } from './getAccount.js';
import { updateAccountInputSchema, updateAccount } from './updateAccount.js';
import { getBalancesInputSchema, getBalances } from './getBalances.js';
import { getTransactionsInputSchema, getTransactions } from './getTransactions.js';
import { getPayeesInputSchema, getPayees } from './getPayees.js';
import { addPayeeInputSchema, addPayee } from './addPayee.js';
import { createCardApplicationInputSchema, createCardApplication } from './createCardApplication.js';
import { getCardApplicationInputSchema, getCardApplication } from './getCardApplication.js';
import { updateCardApplicationInputSchema, updateCardApplication } from './updateCardApplication.js';
import { decodeJwt } from 'jose';
import { requireAuth, principalOf, protectedResourceMetadata, RESOURCE_METADATA_PATH } from './auth.js';

const PORT = process.env.PORT || 8788;

// The authenticated MCP caller's identity, taken from the verified OAuth access
// token, so downstream bank calls can be made on behalf of that subject.
function subjectOf(extra) {
  return extra?.authInfo?.extra?.sub || extra?.authInfo?.clientId;
}

function createServer() {
  const server = new McpServer({
    name: '42c-bank-mcp-server',
    version: '1.0.0',
  });

  server.registerTool(
    'get_account',
    {
      title: 'Get Account',
      description:
        'Get the logged-in user\'s bank account details: accountId, name, email, and address.',
      inputSchema: getAccountInputSchema,
    },
    async (_args, extra) => {
      try {
        const result = await getAccount(subjectOf(extra));
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `get_account failed: ${err.message}` }],
        };
      }
    }
  );

  server.registerTool(
    'update_account',
    {
      title: 'Update Account',
      description:
        'Update the logged-in user\'s optional account settings: paperStatements, ' +
        'cardActivityAlerts, smsNotifications, and accountType. Only the fields provided are changed.',
      inputSchema: updateAccountInputSchema,
    },
    async (params, extra) => {
      try {
        const result = await updateAccount(params, subjectOf(extra));
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `update_account failed: ${err.message}` }],
        };
      }
    }
  );

  server.registerTool(
    'get_balances',
    {
      title: 'Get Account Balances',
      description: 'Get the logged-in user\'s account balance and currency.',
      inputSchema: getBalancesInputSchema,
    },
    async (_args, extra) => {
      try {
        const result = await getBalances(subjectOf(extra));
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `get_balances failed: ${err.message}` }],
        };
      }
    }
  );

  server.registerTool(
    'get_transactions',
    {
      title: 'Get Account Transactions',
      description:
        'Get the logged-in user\'s account transactions (funds transfers and bill payments), ' +
        'including amount, currency, description, and timestamp.',
      inputSchema: getTransactionsInputSchema,
    },
    async (_args, extra) => {
      try {
        const result = await getTransactions(subjectOf(extra));
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `get_transactions failed: ${err.message}` }],
        };
      }
    }
  );

  server.registerTool(
    'get_payees',
    {
      title: 'Get Payees',
      description:
        'Get the logged-in user\'s list of payees (up to 10). Each payee is either a "utility" ' +
        'payee (name + utility account number) or a "contact" payee (name + IBAN).',
      inputSchema: getPayeesInputSchema,
    },
    async (_args, extra) => {
      try {
        const result = await getPayees(subjectOf(extra));
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `get_payees failed: ${err.message}` }],
        };
      }
    }
  );

  server.registerTool(
    'add_payee',
    {
      title: 'Add Payee',
      description:
        'Add a new payee to the logged-in user\'s payee list. Set payeeType to "utility" ' +
        '(name must be "electricity bill" or "gas bill", plus accountNumber) or "contact" ' +
        '(any name, plus iban).',
      inputSchema: addPayeeInputSchema,
    },
    async (params, extra) => {
      try {
        const result = await addPayee(params, subjectOf(extra));
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `add_payee failed: ${err.message}` }],
        };
      }
    }
  );

  server.registerTool(
    'create_card_application',
    {
      title: 'Create Credit Card Application',
      description:
        'Apply for a new credit card for the logged-in user. Optionally specify a delivery ' +
        'method ("post" or "collect"). Returns a confirmation message and referenceId used to ' +
        'update or cancel the application later.',
      inputSchema: createCardApplicationInputSchema,
    },
    async (params, extra) => {
      try {
        const result = await createCardApplication(params, subjectOf(extra));
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `create_card_application failed: ${err.message}` }],
        };
      }
    }
  );

  server.registerTool(
    'get_card_application',
    {
      title: 'Get Credit Card Application',
      description:
        'Get the logged-in user\'s current credit card application: name, delivery method, ' +
        'address, and status (pending, cancelled, or complete).',
      inputSchema: getCardApplicationInputSchema,
    },
    async (_args, extra) => {
      try {
        const result = await getCardApplication(subjectOf(extra));
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `get_card_application failed: ${err.message}` }],
        };
      }
    }
  );

  server.registerTool(
    'update_card_application',
    {
      title: 'Update Credit Card Application',
      description:
        'Update the delivery method and/or postal address on an existing credit card ' +
        'application, identified by referenceId.',
      inputSchema: updateCardApplicationInputSchema,
    },
    async (params, extra) => {
      try {
        const result = await updateCardApplication(params, subjectOf(extra));
        return {
          content: [{ type: 'text', text: JSON.stringify(result, null, 2) }],
        };
      } catch (err) {
        return {
          isError: true,
          content: [{ type: 'text', text: `update_card_application failed: ${err.message}` }],
        };
      }
    }
  );

  return server;
}

const app = express();
app.use(express.json());

// Unauthenticated discovery endpoint (RFC 9728). Also served at the root
// well-known path for clients that don't append the resource path.
app.get(RESOURCE_METADATA_PATH, protectedResourceMetadata);
app.get('/.well-known/oauth-protected-resource', protectedResourceMetadata);

// Request/response trace for MCP endpoints. Registered before requireAuth so
// that auth rejections (401, and 400 for a malformed Authorization header) are
// logged alongside transport-level rejections. The raw token is never logged,
// only its shape and unverified claims.
function describeAuthHeader(header) {
  if (!header) return 'none';
  const [scheme, token, ...rest] = header.split(' ');
  if (!token || rest.length) return `malformed (${header.split(' ').length} parts, scheme=${scheme})`;
  try {
    const { iss, aud, sub, exp } = decodeJwt(token);
    const expiry = exp ? `${new Date(exp * 1000).toISOString()}${exp * 1000 < Date.now() ? ' EXPIRED' : ''}` : 'none';
    return `${scheme} jwt len=${token.length} iss=${iss} aud=${JSON.stringify(aud)} sub=${sub} exp=${expiry}`;
  } catch {
    return `${scheme} opaque len=${token.length}`;
  }
}

function describeRpc(body) {
  if (!body || typeof body !== 'object') return `body=${typeof body}`;
  const msgs = Array.isArray(body) ? body : [body];
  return msgs.map((m) => `${m?.method ?? 'response'}${m?.id !== undefined ? `#${m.id}` : ''}`).join(',');
}

let requestSeq = 0;
function traceMcp(req, res, next) {
  const rid = ++requestSeq;
  req.rid = rid;
  console.log(
    `[mcp ${rid}] --> ${req.method} ${req.originalUrl} rpc=${describeRpc(req.body)}\n` +
    `[mcp ${rid}]     session=${req.headers['mcp-session-id'] ?? 'none'}` +
    ` protocol=${req.headers['mcp-protocol-version'] ?? 'none'}` +
    ` accept=${JSON.stringify(req.headers.accept)}` +
    ` content-type=${JSON.stringify(req.headers['content-type'])}\n` +
    `[mcp ${rid}]     auth=${describeAuthHeader(req.headers.authorization)}`
  );

  // Capture the start of the response body so error payloads are visible.
  const chunks = [];
  let captured = 0;
  const capture = (chunk) => {
    if (chunk && captured < 2048) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      chunks.push(buf);
      captured += buf.length;
    }
  };
  const { write, end } = res;
  res.write = function (chunk, ...args) { capture(chunk); return write.call(this, chunk, ...args); };
  res.end = function (chunk, ...args) { capture(chunk); return end.call(this, chunk, ...args); };

  res.on('finish', () => {
    const wwwAuth = res.getHeader('www-authenticate');
    const body = Buffer.concat(chunks).toString('utf8').slice(0, 2048);
    console.log(
      `[mcp ${rid}] <-- ${res.statusCode} principal=${principalOf(req) ?? 'unauthenticated'}` +
      ` session=${res.getHeader('mcp-session-id') ?? req.headers['mcp-session-id'] ?? 'none'}` +
      (wwwAuth ? `\n[mcp ${rid}]     www-authenticate=${wwwAuth}` : '') +
      (res.statusCode >= 400 && body ? `\n[mcp ${rid}]     body=${body}` : '')
    );
  });
  next();
}

app.use(['/mcp', '/sse', '/messages'], traceMcp);

// Every MCP endpoint requires a valid OAuth access token.
app.use(['/mcp', '/sse', '/messages'], requireAuth);

function rejectForeignSession(res) {
  res.status(403).json({
    jsonrpc: '2.0',
    error: { code: -32000, message: 'Forbidden: session belongs to a different principal' },
    id: null,
  });
}

// One transport per active SSE connection, keyed by MCP session id.
const transports = new Map();

app.get('/sse', async (req, res) => {
  const transport = new SSEServerTransport('/messages', res);
  transport.principal = principalOf(req);
  transports.set(transport.sessionId, transport);

  res.on('close', () => {
    transports.delete(transport.sessionId);
  });

  const server = createServer();
  await server.connect(transport);
});

app.post('/messages', async (req, res) => {
  const sessionId = req.query.sessionId;
  const transport = transports.get(sessionId);
  if (!transport) {
    res.status(400).send('No active SSE session for the given sessionId');
    return;
  }
  if (transport.principal !== principalOf(req)) {
    rejectForeignSession(res);
    return;
  }
  await transport.handlePostMessage(req, res, req.body);
});

// Streamable HTTP transport (current MCP spec) on a single endpoint, for
// clients/scanners that expect one URL handling GET/POST/DELETE rather than
// the legacy two-endpoint SSE pair above.
const streamableTransports = new Map();

app.all('/mcp', async (req, res) => {
  const sessionId = req.headers['mcp-session-id'];
  let transport;

  if (sessionId && streamableTransports.has(sessionId)) {
    transport = streamableTransports.get(sessionId);
    if (transport.principal !== principalOf(req)) {
      console.log(`[mcp ${req.rid}]     reject: session ${sessionId} owned by ${transport.principal}, caller is ${principalOf(req)}`);
      rejectForeignSession(res);
      return;
    }
  } else if (!sessionId && req.method === 'POST' && isInitializeRequest(req.body)) {
    transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: () => randomUUID(),
      onsessioninitialized: (sid) => {
        streamableTransports.set(sid, transport);
      },
    });
    transport.principal = principalOf(req);
    transport.onclose = () => {
      if (transport.sessionId) {
        streamableTransports.delete(transport.sessionId);
      }
    };

    const server = createServer();
    await server.connect(transport);
  } else {
    const reason = sessionId
      ? `unknown session id ${sessionId} (${streamableTransports.size} active)`
      : req.method !== 'POST'
        ? `no session id on ${req.method}`
        : `no session id and body is not an initialize request (rpc=${describeRpc(req.body)})`;
    console.log(`[mcp ${req.rid}]     reject 400: ${reason}`);
    res.status(400).json({
      jsonrpc: '2.0',
      error: { code: -32000, message: 'Bad Request: no valid session ID or initialize request' },
      id: null,
    });
    return;
  }

  await transport.handleRequest(req, res, req.body);
});

app.listen(PORT, () => {
  console.log(`42c Bank MCP server listening on http://localhost:${PORT}`);
  console.log(`  Streamable HTTP: ALL  http://localhost:${PORT}/mcp`);
  console.log(`  Legacy SSE:      GET  http://localhost:${PORT}/sse`);
  console.log(`                   POST http://localhost:${PORT}/messages?sessionId=<id>`);
  console.log(`  OAuth metadata:  GET  http://localhost:${PORT}${RESOURCE_METADATA_PATH}`);
});
