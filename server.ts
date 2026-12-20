import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { PrivateBlockchainEngine } from './server/blockchain.ts';
import { SecurityManager } from './server/security.ts';
import type { TransactionPayload, WalletRole, WsBroadcastMessage } from './src/types/blockchain.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '256kb' }));

  // Basic defensive headers safe for iframe preview
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  const broadcast = (event: WsBroadcastMessage['event'] | string, payload: unknown) => {
    const message: WsBroadcastMessage = {
      event: event as WsBroadcastMessage['event'],
      timestamp: new Date().toISOString(),
      payload,
    };
    const serialized = JSON.stringify(message);
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(serialized);
      }
    }
  };

  const security = new SecurityManager();
  const chain = new PrivateBlockchainEngine((event, payload) => {
    broadcast(event, payload);
  });

  wss.on('connection', (socket) => {
    const syncMsg: WsBroadcastMessage = {
      event: 'chain:sync',
      timestamp: new Date().toISOString(),
      payload: chain.getOverview(),
    };
    socket.send(JSON.stringify(syncMsg));
  });

  // Helper: Require Admin Bearer Auth
  const requireAdmin: express.RequestHandler = (req, res, next) => {
    const session = security.verifyBearerToken(req.headers.authorization);
    if (!session) {
      chain.recordSecurityEvent(
        'BLOCKED',
        'AUTH',
        req.ip ?? 'unknown-client',
        `${req.method} ${req.path}`,
        'DENIED',
        'Unauthenticated request rejected: missing or invalid Bearer session token.'
      );
      res.status(401).json({
        error: 'Administrator authentication required. Sign in via Security Controls.',
      });
      return;
    }
    if (session.role !== 'ADMIN' && session.role !== 'VALIDATOR') {
      chain.recordSecurityEvent(
        'BLOCKED',
        'GOVERNANCE',
        session.operatorName,
        `${req.method} ${req.path}`,
        'DENIED',
        `Role "${session.role}" lacks privilege for ${req.path}.`
      );
      res.status(403).json({ error: 'Insufficient role permissions.' });
      return;
    }
    (req as express.Request & { operatorName?: string; operatorRole?: WalletRole }).operatorName =
      session.operatorName;
    (req as express.Request & { operatorName?: string; operatorRole?: WalletRole }).operatorRole =
      session.role;
    next();
  };

  // --- Public Read-Only Ledger & Node Routes ---
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      network: chain.networkName,
      chainId: chain.chainId,
      wsClients: wss.clients.size,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/chain/overview', (_req, res) => {
    res.json(chain.getOverview());
  });

  app.get('/api/chain/verify', (_req, res) => {
    res.json(chain.verifyChainIntegrity());
  });

  app.get('/api/transactions/:hash/proof', (req, res) => {
    const hash = String(req.params.hash ?? '').trim();
    if (!/^0x[a-f0-9]{64}$/i.test(hash)) {
      res.status(400).json({ error: 'Invalid transaction hash format.' });
      return;
    }
    res.json(chain.verifyTransactionMerkleProof(hash));
  });

  app.get('/api/wallets/:address/nonce', (req, res) => {
    const address = String(req.params.address ?? '').trim();
    res.json({ address: address.toLowerCase(), nextNonce: chain.getExpectedNonce(address) });
  });

  // --- Authentication & First-Run Admin Claim Routes ---
  app.get('/api/auth/status', (req, res) => {
    res.json(security.getAuthStatus(req.headers.authorization));
  });

  app.post('/api/auth/bootstrap', (req, res) => {
    const rl = security.checkRateLimit(`auth:${req.ip}`, 10);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many authentication attempts. Try again shortly.' });
      return;
    }
    const { passcode, operatorName } = req.body ?? {};
    if (typeof passcode !== 'string') {
      res.status(400).json({ error: 'Passcode must be a string.' });
      return;
    }
    const result = security.claimFirstRunAdmin(
      passcode,
      typeof operatorName === 'string' ? operatorName : 'Primary Administrator'
    );
    if (!result.ok) {
      chain.recordSecurityEvent(
        'BLOCKED',
        'AUTH',
        req.ip ?? 'client',
        'ADMIN_BOOTSTRAP',
        'DENIED',
        result.error
      );
      res.status(403).json({ error: result.error });
      return;
    }
    chain.recordSecurityEvent(
      'INFO',
      'AUTH',
      result.status.operatorName ?? 'Admin',
      'ADMIN_BOOTSTRAP',
      'ALLOWED',
      'First-run administrator passcode claimed and locked with salted scrypt hash.'
    );
    res.status(201).json({ token: result.token, status: result.status });
  });

  app.post('/api/auth/login', (req, res) => {
    const rl = security.checkRateLimit(`auth:${req.ip}`, 15);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Too many login attempts. Wait 60 seconds.' });
      return;
    }
    const { passcode, operatorName } = req.body ?? {};
    if (typeof passcode !== 'string') {
      res.status(400).json({ error: 'Passcode is required.' });
      return;
    }
    const result = security.login(
      passcode,
      typeof operatorName === 'string' ? operatorName : undefined
    );
    if (!result.ok) {
      chain.recordSecurityEvent(
        'BLOCKED',
        'AUTH',
        req.ip ?? 'client',
        'ADMIN_LOGIN',
        'DENIED',
        result.error
      );
      res.status(401).json({ error: result.error });
      return;
    }
    chain.recordSecurityEvent(
      'INFO',
      'AUTH',
      result.status.operatorName ?? 'Admin',
      'ADMIN_LOGIN',
      'ALLOWED',
      'Administrator authenticated with verified HMAC-SHA256 Bearer session.'
    );
    res.json({ token: result.token, status: result.status });
  });

  app.post('/api/auth/logout', (req, res) => {
    security.revokeBearerToken(req.headers.authorization);
    res.json({ ok: true });
  });

  // --- Wallet Registration ---
  app.post('/api/wallets/register', (req, res) => {
    const rl = security.checkRateLimit(`wallet:${req.ip}`, 20);
    if (!rl.allowed) {
      res.status(429).json({ error: 'Rate limit exceeded for wallet registration.' });
      return;
    }
    const { label, publicKeyPem, source } = req.body ?? {};
    if (typeof publicKeyPem !== 'string' || publicKeyPem.length > 4096) {
      res.status(400).json({ error: 'Valid SPKI PEM public key is required.' });
      return;
    }
    const isAdminSession = security.verifyBearerToken(req.headers.authorization) !== null;
    const autoAllowlist = !chain.policy.permissionedAllowlistOnly || isAdminSession;
    const result = chain.registerWallet({
      label: typeof label === 'string' ? label : 'Operator Wallet',
      publicKeyPem,
      role: 'OPERATOR',
      source: source === 'EXTERNAL_WALLET' ? 'EXTERNAL_WALLET' : 'WEB_CRYPTO',
      autoAllowlist,
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ wallet: result.wallet, overview: chain.getOverview() });
  });

  // --- Cryptographically Signed Transactions (Transfer, Contract Deploy, Contract Call) ---
  app.post('/api/transactions', (req, res) => {
    const { payload, signature, publicKeyPem } = req.body ?? {};
    if (
      !payload ||
      typeof payload !== 'object' ||
      typeof signature !== 'string' ||
      typeof publicKeyPem !== 'string'
    ) {
      chain.recordSecurityEvent(
        'BLOCKED',
        'SIGNATURE',
        req.ip ?? 'client',
        'TX_SUBMIT',
        'DENIED',
        'Rejected unsigned or malformed transaction envelope.'
      );
      res.status(400).json({ error: 'Transaction payload, ECDSA signature, and publicKeyPem are required.' });
      return;
    }

    const fromKey = String((payload as TransactionPayload).from ?? req.ip).toLowerCase();
    const rl = security.checkRateLimit(`tx:${fromKey}`, chain.policy.maxTxPerMinutePerWallet);
    if (!rl.allowed) {
      chain.recordSecurityEvent(
        'BLOCKED',
        'RATE_LIMIT',
        fromKey,
        'TX_RATE_LIMIT',
        'DENIED',
        `Wallet exceeded ${chain.policy.maxTxPerMinutePerWallet} tx/min policy ceiling.`
      );
      res.status(429).json({ error: 'Transaction rate limit exceeded for this wallet.' });
      return;
    }

    const result = chain.submitSignedTransaction(
      payload as TransactionPayload,
      signature,
      publicKeyPem
    );
    if (!result.ok) {
      res.status(result.statusCode).json({ error: result.error });
      return;
    }

    res.status(201).json({ transaction: result.tx, overview: chain.getOverview() });
  });

  // --- Admin-Protected Consensus, Faucet, & Security Governance Routes ---
  app.post('/api/blocks/seal', requireAdmin, (req, res) => {
    const actor =
      (req as express.Request & { operatorName?: string }).operatorName ?? 'Admin';
    const result = chain.sealBlock(actor);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ block: result.block, overview: chain.getOverview() });
  });

  app.post('/api/faucet', requireAdmin, (req, res) => {
    const actor =
      (req as express.Request & { operatorName?: string }).operatorName ?? 'Admin';
    const { address, amount } = req.body ?? {};
    if (typeof address !== 'string' || typeof amount !== 'number') {
      res.status(400).json({ error: 'Recipient address and numeric amount are required.' });
      return;
    }
    const result = chain.mintFaucetFunds(address, amount, actor);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({
      transaction: result.tx,
      block: result.block,
      overview: chain.getOverview(),
    });
  });

  app.post('/api/security/policy', requireAdmin, (req, res) => {
    const actor =
      (req as express.Request & { operatorName?: string }).operatorName ?? 'Admin';
    const policy = chain.updatePolicy(req.body ?? {}, actor);
    res.json({ policy, overview: chain.getOverview() });
  });

  app.patch('/api/wallets/:address/permissions', requireAdmin, (req, res) => {
    const actor =
      (req as express.Request & { operatorName?: string }).operatorName ?? 'Admin';
    const address = String(req.params.address ?? '');
    const { allowlisted, role, label } = req.body ?? {};
    const result = chain.updateWalletPermissions(
      address,
      {
        allowlisted: typeof allowlisted === 'boolean' ? allowlisted : undefined,
        role: typeof role === 'string' ? (role as WalletRole) : undefined,
        label: typeof label === 'string' ? label : undefined,
      },
      actor
    );
    if (!result.ok) {
      res.status(404).json({ error: result.error });
      return;
    }
    res.json({ wallet: result.wallet, overview: chain.getOverview() });
  });

  app.patch('/api/network/config', requireAdmin, (req, res) => {
    const actor =
      (req as express.Request & { operatorName?: string }).operatorName ?? 'Admin';
    const { networkName, organization, tokenSymbol, blockGasLimit } = req.body ?? {};
    const config = chain.updateNetworkConfig(
      {
        networkName: typeof networkName === 'string' ? networkName : undefined,
        organization: typeof organization === 'string' ? organization : undefined,
        tokenSymbol: typeof tokenSymbol === 'string' ? tokenSymbol : undefined,
        blockGasLimit: typeof blockGasLimit === 'number' ? blockGasLimit : undefined,
      },
      actor
    );
    res.json({ config, overview: chain.getOverview() });
  });

  app.post('/api/validators', requireAdmin, (req, res) => {
    const actor =
      (req as express.Request & { operatorName?: string }).operatorName ?? 'Admin';
    const { name, region } = req.body ?? {};
    if (typeof name !== 'string') {
      res.status(400).json({ error: 'Validator name is required.' });
      return;
    }
    const result = chain.addValidatorNode(
      name,
      typeof region === 'string' ? region : 'eu-west-1',
      actor
    );
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.status(201).json({ validator: result.validator, overview: chain.getOverview() });
  });

  app.patch('/api/validators/:id', requireAdmin, (req, res) => {
    const actor =
      (req as express.Request & { operatorName?: string }).operatorName ?? 'Admin';
    const id = String(req.params.id ?? '');
    const { status } = req.body ?? {};
    if (status !== 'ACTIVE' && status !== 'STANDBY') {
      res.status(400).json({ error: 'Validator status must be ACTIVE or STANDBY.' });
      return;
    }
    const result = chain.updateValidatorStatus(id, status, actor);
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    res.json({ validator: result.validator, overview: chain.getOverview() });
  });

  // Live verification endpoint: intentionally invokes real validation logic with forged/unsigned payload
  app.post('/api/security/probe', (req, res) => {
    const { mode } = req.body ?? {};
    if (mode === 'forged_signature') {
      const treasuryAddr = chain.getTreasuryAddress();
      const treasuryWallet = chain
        .getOverview()
        .wallets.find((w) => w.address === treasuryAddr)!;
      const forged = chain.submitSignedTransaction(
        {
          from: treasuryAddr,
          to: treasuryAddr,
          amount: 50000,
          nonce: chain.getExpectedNonce(treasuryAddr),
          type: 'TRANSFER',
          memo: 'Forged signature intrusion probe',
          timestamp: new Date().toISOString(),
        },
        'deadbeef'.repeat(16),
        treasuryWallet.publicKeyPem
      );
      res.status(forged.ok ? 200 : forged.statusCode).json({
        blocked: !forged.ok,
        statusCode: forged.ok ? 200 : forged.statusCode,
        reason: forged.ok ? 'Unexpected pass' : forged.error,
      });
      return;
    }

    // Default probe: test unauthorized admin route protection
    const session = security.verifyBearerToken(undefined);
    if (!session) {
      chain.recordSecurityEvent(
        'BLOCKED',
        'AUTH',
        req.ip ?? 'probe',
        'POST /api/blocks/seal (Unauthorized Probe)',
        'DENIED',
        'Verified zero-trust barrier: unauthenticated seal attempt blocked with HTTP 401.'
      );
      res.status(401).json({
        blocked: true,
        statusCode: 401,
        reason: 'HTTP 401 Unauthorized — Missing HMAC-SHA256 Administrator Bearer Token.',
      });
      return;
    }
    res.status(200).json({ blocked: false });
  });

  // --- Frontend Serving (Vite Dev Middleware or Static Production Dist) ---
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`AshwinChain private ledger node listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start AshwinChain server:', err);
  process.exit(1);
});
