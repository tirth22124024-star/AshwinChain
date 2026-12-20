import crypto from 'node:crypto';
import type {
  Block,
  ChainIntegrityReport,
  ChainOverview,
  ContractEvent,
  ContractTemplate,
  SecurityAuditEvent,
  SecurityPolicy,
  SignedTransaction,
  SmartContractInstance,
  TransactionPayload,
  ValidatorNode,
  WalletRecord,
  WalletRole,
} from '../src/types/blockchain.ts';
import {
  isValidHexAddress,
  normalizeAddress,
  serializeCanonicalTransaction,
} from '../src/utils/canonical.ts';

interface InternalKeypair {
  address: string;
  publicKeyPem: string;
  privateKeyPem: string;
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function deriveAddressFromPublicKeyPem(publicKeyPem: string): string {
  const keyObj = crypto.createPublicKey(publicKeyPem);
  const spkiDer = keyObj.export({ format: 'der', type: 'spki' });
  const digest = crypto.createHash('sha256').update(spkiDer).digest('hex');
  return `0x${digest.slice(-40)}`;
}

export function generateServerEcKeypair(): InternalKeypair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
  });
  const publicKeyPem = publicKey.export({ format: 'pem', type: 'spki' }).toString();
  const privateKeyPem = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
  const address = deriveAddressFromPublicKeyPem(publicKeyPem);
  return { address, publicKeyPem, privateKeyPem };
}

export function signCanonicalMessage(message: string, privateKeyPem: string): string {
  const sig = crypto.sign('sha256', Buffer.from(message, 'utf8'), {
    key: privateKeyPem,
    dsaEncoding: 'ieee-p1363',
  });
  return sig.toString('hex');
}

export function verifyCanonicalSignature(
  message: string,
  signatureHex: string,
  publicKeyPem: string
): boolean {
  try {
    if (!/^[a-f0-9]+$/i.test(signatureHex) || signatureHex.length < 64) {
      return false;
    }
    const sigBuf = Buffer.from(signatureHex, 'hex');
    const dataBuf = Buffer.from(message, 'utf8');
    // Web Crypto ECDSA P-256 produces 64-byte IEEE P1363 signatures; also allow DER fallback.
    if (sigBuf.length === 64) {
      const okP1363 = crypto.verify(
        'sha256',
        dataBuf,
        { key: publicKeyPem, dsaEncoding: 'ieee-p1363' },
        sigBuf
      );
      if (okP1363) return true;
    }
    return crypto.verify('sha256', dataBuf, publicKeyPem, sigBuf);
  } catch {
    return false;
  }
}

export function computeMerkleRoot(hashes: string[]): string {
  if (hashes.length === 0) {
    return sha256Hex('EMPTY_MERKLE_TREE');
  }
  let level = [...hashes];
  while (level.length > 1) {
    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = level[i + 1] ?? left;
      next.push(sha256Hex(`${left}:${right}`));
    }
    level = next;
  }
  return level[0];
}

export interface MerkleProofStep {
  sibling: string;
  position: 'left' | 'right';
}

export function buildMerkleProof(hashes: string[], targetHash: string): MerkleProofStep[] | null {
  let idx = hashes.indexOf(targetHash);
  if (idx === -1) return null;
  const proof: MerkleProofStep[] = [];
  let level = [...hashes];
  while (level.length > 1) {
    const isRightNode = idx % 2 === 1;
    const siblingIdx = isRightNode ? idx - 1 : idx + 1;
    const sibling = level[siblingIdx] ?? level[idx];
    proof.push({ sibling, position: isRightNode ? 'left' : 'right' });

    const next: string[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = level[i + 1] ?? left;
      next.push(sha256Hex(`${left}:${right}`));
    }
    level = next;
    idx = Math.floor(idx / 2);
  }
  return proof;
}

export class PrivateBlockchainEngine {
  public networkName = 'AshwinChain Consortium Mainnet';
  public organization = 'Tirth Patel Private Ledger';
  public tokenSymbol = 'VLT';
  public blockGasLimit = 30000000;
  public readonly chainId = 7419;

  private readonly blocks: Block[] = [];
  private mempool: SignedTransaction[] = [];
  private readonly wallets = new Map<string, WalletRecord>();
  private readonly contracts = new Map<string, SmartContractInstance>();
  private readonly validatorKeys = new Map<string, InternalKeypair>();
  private readonly validators: ValidatorNode[] = [];
  private readonly auditLog: SecurityAuditEvent[] = [];
  private readonly systemKeys = new Map<string, InternalKeypair>();

  private validatorRoundRobin = 0;
  private blockedAttempts = 0;

  public policy: SecurityPolicy = {
    permissionedAllowlistOnly: true,
    requireSignedTransactions: true,
    maxTxPerMinutePerWallet: 20,
    consensusMode: 'PoA-IBFT',
    autoSealThreshold: 4,
  };

  private readonly onBroadcast: (event: string, payload: unknown) => void;

  constructor(onBroadcast: (event: string, payload: unknown) => void) {
    this.onBroadcast = onBroadcast;
    this.initializeGenesisNetwork();
  }

  private addAudit(
    severity: SecurityAuditEvent['severity'],
    category: SecurityAuditEvent['category'],
    actor: string,
    action: string,
    outcome: SecurityAuditEvent['outcome'],
    detail: string
  ): SecurityAuditEvent {
    const entry: SecurityAuditEvent = {
      id: `aud_${crypto.randomBytes(6).toString('hex')}`,
      timestamp: new Date().toISOString(),
      severity,
      category,
      actor,
      action,
      outcome,
      detail,
    };
    this.auditLog.unshift(entry);
    if (this.auditLog.length > 150) {
      this.auditLog.length = 150;
    }
    if (outcome === 'DENIED') {
      this.blockedAttempts += 1;
      this.onBroadcast('security:alert', entry);
    }
    return entry;
  }

  public recordSecurityEvent(
    severity: SecurityAuditEvent['severity'],
    category: SecurityAuditEvent['category'],
    actor: string,
    action: string,
    outcome: SecurityAuditEvent['outcome'],
    detail: string
  ): SecurityAuditEvent {
    return this.addAudit(severity, category, actor, action, outcome, detail);
  }

  private initializeGenesisNetwork(): void {
    const validatorSpecs = [
      { id: 'val-eu-central', name: 'Validator Alpha', region: 'eu-central-1' },
      { id: 'val-us-east', name: 'Validator Beta', region: 'us-east-1' },
      { id: 'val-ap-south', name: 'Validator Gamma', region: 'ap-southeast-1' },
    ];

    for (const spec of validatorSpecs) {
      const kp = generateServerEcKeypair();
      this.validatorKeys.set(spec.id, kp);
      this.validators.push({
        id: spec.id,
        name: spec.name,
        region: spec.region,
        address: kp.address,
        publicKeyPem: kp.publicKeyPem,
        status: 'ACTIVE',
        blocksSealed: 0,
        lastSealedAt: null,
      });
      this.wallets.set(kp.address, {
        address: kp.address,
        label: spec.name,
        publicKeyPem: kp.publicKeyPem,
        role: 'VALIDATOR',
        allowlisted: true,
        nonce: 0,
        balance: 50000,
        createdAt: new Date().toISOString(),
        source: 'GENESIS',
      });
    }

    // Create Genesis Treasury & Institutional Counterparty Wallets
    const treasury = generateServerEcKeypair();
    const settlementDesk = generateServerEcKeypair();
    const complianceAuditor = generateServerEcKeypair();

    this.systemKeys.set('treasury', treasury);
    this.systemKeys.set('settlement', settlementDesk);
    this.systemKeys.set('auditor', complianceAuditor);

    this.wallets.set(treasury.address, {
      address: treasury.address,
      label: 'Tirth Patel · Genesis Treasury',
      publicKeyPem: treasury.publicKeyPem,
      role: 'ADMIN',
      allowlisted: true,
      nonce: 0,
      balance: 1000000,
      createdAt: new Date().toISOString(),
      source: 'GENESIS',
    });

    this.wallets.set(settlementDesk.address, {
      address: settlementDesk.address,
      label: 'Institutional Settlement Desk',
      publicKeyPem: settlementDesk.publicKeyPem,
      role: 'OPERATOR',
      allowlisted: true,
      nonce: 0,
      balance: 250000,
      createdAt: new Date().toISOString(),
      source: 'GENESIS',
    });

    this.wallets.set(complianceAuditor.address, {
      address: complianceAuditor.address,
      label: 'Compliance Read-Only Node',
      publicKeyPem: complianceAuditor.publicKeyPem,
      role: 'AUDITOR',
      allowlisted: true,
      nonce: 0,
      balance: 10000,
      createdAt: new Date().toISOString(),
      source: 'GENESIS',
    });

    // Block 0: Genesis Block
    const genesisTimestamp = new Date(Date.now() - 1000 * 60 * 12).toISOString();
    const genesisBlock = this.createSignedBlock(0, '0'.repeat(64), [], genesisTimestamp);
    this.blocks.push(genesisBlock);

    // Seed Block 1 with verified on-chain smart contracts & an institutional settlement tx
    this.submitSystemSignedTx(treasury, {
      from: treasury.address,
      to: '0x0000000000000000000000000000000000000000',
      amount: 0,
      nonce: 1,
      type: 'CONTRACT_DEPLOY',
      contractTemplate: 'EscrowSettlement',
      memo: 'Deploy Series-A Trade Escrow Contract',
      args: {
        name: 'Trade Settlement Escrow #01',
        payer: treasury.address,
        payee: settlementDesk.address,
        arbiter: complianceAuditor.address,
        amount: 25000,
        memo: 'Cross-border custody settlement',
      },
      timestamp: new Date(Date.now() - 1000 * 60 * 8).toISOString(),
    });

    this.submitSystemSignedTx(treasury, {
      from: treasury.address,
      to: '0x0000000000000000000000000000000000000000',
      amount: 0,
      nonce: 2,
      type: 'CONTRACT_DEPLOY',
      contractTemplate: 'AssetRegistry',
      memo: 'Deploy Tokenized Treasury Bond Registry',
      args: {
        name: 'Private Bond Registry',
        assetSymbol: 'VBOND',
        initialSupply: 500000,
      },
      timestamp: new Date(Date.now() - 1000 * 60 * 7).toISOString(),
    });

    this.submitSystemSignedTx(treasury, {
      from: treasury.address,
      to: settlementDesk.address,
      amount: 12500,
      nonce: 3,
      type: 'TRANSFER',
      memo: 'Initial liquidity channel allocation',
      timestamp: new Date(Date.now() - 1000 * 60 * 6).toISOString(),
    });

    this.sealBlock('system:genesis');

    // Seed Block 2 with an AccessControlPolicy contract and document notarization
    const assetContract = Array.from(this.contracts.values()).find(
      (c) => c.template === 'AssetRegistry'
    );
    if (assetContract) {
      this.submitSystemSignedTx(treasury, {
        from: treasury.address,
        to: assetContract.address,
        amount: 0,
        nonce: 4,
        type: 'CONTRACT_CALL',
        contractAddress: assetContract.address,
        method: 'notarize',
        args: {
          docId: 'AUDIT-2026-Q4',
          sha256Hash: sha256Hex('AshwinChain-ISO27001-Attestation-2026'),
        },
        memo: 'Notarize compliance attestation digest',
        timestamp: new Date(Date.now() - 1000 * 60 * 3).toISOString(),
      });
    }

    this.submitSystemSignedTx(treasury, {
      from: treasury.address,
      to: '0x0000000000000000000000000000000000000000',
      amount: 0,
      nonce: 5,
      type: 'CONTRACT_DEPLOY',
      contractTemplate: 'AccessControlPolicy',
      memo: 'Deploy Consortium Quorum Governance Policy',
      args: {
        name: 'Validator Quorum Policy',
        requiredApprovals: 2,
      },
      timestamp: new Date(Date.now() - 1000 * 60 * 2).toISOString(),
    });

    this.sealBlock('system:genesis');

    this.addAudit(
      'INFO',
      'CONSENSUS',
      'val-eu-central',
      'NETWORK_BOOTSTRAP',
      'ALLOWED',
      'Initialized AshwinChain PoA-IBFT consortium with 3 ECDSA P-256 validators and genesis smart contracts.'
    );
  }

  private submitSystemSignedTx(keypair: InternalKeypair, payload: TransactionPayload): void {
    const canonical = serializeCanonicalTransaction(payload);
    const signature = signCanonicalMessage(canonical, keypair.privateKeyPem);
    this.submitSignedTransaction(payload, signature, keypair.publicKeyPem, true);
  }

  private computeBlockHash(
    index: number,
    timestamp: string,
    previousHash: string,
    merkleRoot: string,
    validatorAddress: string
  ): string {
    return sha256Hex(
      JSON.stringify({ index, timestamp, previousHash, merkleRoot, validatorAddress })
    );
  }

  private createSignedBlock(
    index: number,
    previousHash: string,
    transactions: SignedTransaction[],
    timestampOverride?: string
  ): Block {
    const activePool = this.validators.filter((v) => v.status === 'ACTIVE');
    const pool = activePool.length > 0 ? activePool : this.validators;
    const validator = pool[this.validatorRoundRobin % pool.length];
    this.validatorRoundRobin += 1;
    const validatorKp = this.validatorKeys.get(validator.id)!;

    const timestamp = timestampOverride ?? new Date().toISOString();
    const txHashes = transactions.map((t) => t.hash);
    const merkleRoot = computeMerkleRoot(txHashes);
    const hash = this.computeBlockHash(
      index,
      timestamp,
      previousHash,
      merkleRoot,
      validator.address
    );
    const validatorSignature = signCanonicalMessage(hash, validatorKp.privateKeyPem);
    const gasUsed = transactions.reduce((sum, tx) => sum + tx.gasUsed, 0);

    validator.blocksSealed += 1;
    validator.lastSealedAt = timestamp;

    return {
      index,
      timestamp,
      previousHash,
      merkleRoot,
      hash,
      validatorId: validator.id,
      validatorAddress: validator.address,
      validatorSignature,
      transactions,
      gasUsed,
    };
  }

  public getTreasuryAddress(): string {
    return this.systemKeys.get('treasury')!.address;
  }

  public registerWallet(input: {
    label: string;
    publicKeyPem: string;
    role?: WalletRole;
    source: 'WEB_CRYPTO' | 'EXTERNAL_WALLET';
    autoAllowlist?: boolean;
  }): { ok: true; wallet: WalletRecord } | { ok: false; error: string } {
    let derivedAddress: string;
    try {
      derivedAddress = deriveAddressFromPublicKeyPem(input.publicKeyPem);
    } catch {
      this.addAudit(
        'BLOCKED',
        'SIGNATURE',
        'unverified-client',
        'WALLET_REGISTER',
        'DENIED',
        'Rejected wallet registration with malformed SPKI ECDSA public key.'
      );
      return { ok: false, error: 'Invalid ECDSA P-256 public key (SPKI PEM expected).' };
    }

    const existing = this.wallets.get(derivedAddress);
    if (existing) {
      return { ok: true, wallet: existing };
    }

    const cleanLabel = input.label.trim().slice(0, 48) || `Wallet ${derivedAddress.slice(0, 8)}`;
    const wallet: WalletRecord = {
      address: derivedAddress,
      label: cleanLabel,
      publicKeyPem: input.publicKeyPem,
      role: input.role ?? 'OPERATOR',
      allowlisted: input.autoAllowlist ?? true,
      nonce: 0,
      balance: 0,
      createdAt: new Date().toISOString(),
      source: input.source,
    };

    this.wallets.set(derivedAddress, wallet);
    this.addAudit(
      'INFO',
      'ALLOWLIST',
      derivedAddress,
      'WALLET_REGISTERED',
      'ALLOWED',
      `Registered ${wallet.source} ECDSA wallet "${wallet.label}" (${derivedAddress.slice(0, 12)}...) with allowlist=${wallet.allowlisted}.`
    );
    this.onBroadcast('wallet:registered', wallet);
    return { ok: true, wallet };
  }

  public mintFaucetFunds(
    targetAddress: string,
    amount: number,
    actorLabel: string
  ): { ok: true; tx: SignedTransaction; block: Block } | { ok: false; error: string } {
    const normalized = normalizeAddress(targetAddress);
    if (!isValidHexAddress(normalized)) {
      return { ok: false, error: 'Invalid recipient address format.' };
    }
    const recipient = this.wallets.get(normalized);
    if (!recipient) {
      return { ok: false, error: 'Recipient wallet must be registered on the private ledger first.' };
    }
    if (!Number.isFinite(amount) || amount <= 0 || amount > 100000) {
      return { ok: false, error: 'Faucet mint amount must be between 1 and 100,000 VLT.' };
    }

    const treasuryKp = this.systemKeys.get('treasury')!;
    const treasuryWallet = this.wallets.get(treasuryKp.address)!;
    const nextNonce = this.getExpectedNonce(treasuryWallet.address);

    const payload: TransactionPayload = {
      from: treasuryWallet.address,
      to: recipient.address,
      amount: Math.round(amount * 100) / 100,
      nonce: nextNonce,
      type: 'FAUCET_MINT',
      memo: `Treasury allocation authorized by ${actorLabel}`,
      timestamp: new Date().toISOString(),
    };

    const canonical = serializeCanonicalTransaction(payload);
    const signature = signCanonicalMessage(canonical, treasuryKp.privateKeyPem);
    const submitRes = this.submitSignedTransaction(payload, signature, treasuryKp.publicKeyPem, false);
    if (!submitRes.ok) {
      return { ok: false, error: submitRes.error };
    }
    const sealed = this.sealBlock(actorLabel);
    if (!sealed.ok) {
      return { ok: false, error: sealed.error };
    }
    return { ok: true, tx: submitRes.tx, block: sealed.block };
  }

  public getExpectedNonce(address: string): number {
    const norm = normalizeAddress(address);
    const wallet = this.wallets.get(norm);
    const confirmedNonce = wallet ? wallet.nonce : 0;
    const pendingFromSender = this.mempool.filter((t) => normalizeAddress(t.from) === norm);
    return confirmedNonce + pendingFromSender.length + 1;
  }

  public submitSignedTransaction(
    payload: TransactionPayload,
    signatureHex: string,
    publicKeyPem: string,
    silent = false
  ): { ok: true; tx: SignedTransaction } | { ok: false; error: string; statusCode: number } {
    const fromAddr = normalizeAddress(payload.from);
    const toAddr = normalizeAddress(payload.to);

    if (!isValidHexAddress(fromAddr) || !isValidHexAddress(toAddr)) {
      return { ok: false, error: 'Malformed sender or recipient hex address.', statusCode: 400 };
    }
    if (!Number.isFinite(payload.amount) || payload.amount < 0 || payload.amount > 10_000_000) {
      return { ok: false, error: 'Transaction amount out of allowed numeric bounds.', statusCode: 400 };
    }
    if (!Number.isInteger(payload.nonce) || payload.nonce <= 0) {
      return { ok: false, error: 'Transaction nonce must be a positive integer.', statusCode: 400 };
    }

    // 1. Verify public key matches sender address
    let derivedFromKey: string;
    try {
      derivedFromKey = deriveAddressFromPublicKeyPem(publicKeyPem);
    } catch {
      this.addAudit(
        'BLOCKED',
        'SIGNATURE',
        fromAddr,
        'TX_SUBMIT',
        'DENIED',
        'Rejected transaction: malformed ECDSA public key.'
      );
      return { ok: false, error: 'Malformed sender public key.', statusCode: 401 };
    }

    if (derivedFromKey !== fromAddr) {
      this.addAudit(
        'BLOCKED',
        'SIGNATURE',
        fromAddr,
        'TX_SUBMIT',
        'DENIED',
        `Address spoofing blocked: public key derives to ${derivedFromKey.slice(0, 12)}... instead of ${fromAddr.slice(0, 12)}...`
      );
      return { ok: false, error: 'Public key does not match sender address.', statusCode: 403 };
    }

    // 2. Verify ECDSA P-256 signature over canonical transaction payload
    const normalizedPayload: TransactionPayload = {
      ...payload,
      from: fromAddr,
      to: toAddr,
    };
    const canonical = serializeCanonicalTransaction(normalizedPayload);
    if (this.policy.requireSignedTransactions) {
      const validSig = verifyCanonicalSignature(canonical, signatureHex, publicKeyPem);
      if (!validSig) {
        this.addAudit(
          'BLOCKED',
          'SIGNATURE',
          fromAddr,
          'TX_SIGNATURE_CHECK',
          'DENIED',
          'Cryptographic ECDSA P-256 signature verification failed. Transaction dropped.'
        );
        return { ok: false, error: 'Invalid ECDSA cryptographic signature.', statusCode: 401 };
      }
    }

    // 3. Permissioned network allowlist check
    const senderWallet = this.wallets.get(fromAddr);
    if (!senderWallet) {
      this.addAudit(
        'BLOCKED',
        'ALLOWLIST',
        fromAddr,
        'TX_ALLOWLIST_CHECK',
        'DENIED',
        'Unregistered wallet attempted to submit a transaction on permissioned ledger.'
      );
      return { ok: false, error: 'Sender wallet is not registered on this private network.', statusCode: 403 };
    }

    if (this.policy.permissionedAllowlistOnly && !senderWallet.allowlisted) {
      this.addAudit(
        'BLOCKED',
        'ALLOWLIST',
        fromAddr,
        'TX_ALLOWLIST_CHECK',
        'DENIED',
        `Wallet "${senderWallet.label}" is revoked/not allowlisted under active permissioned policy.`
      );
      return { ok: false, error: 'Sender wallet is currently revoked from the network allowlist.', statusCode: 403 };
    }

    if (senderWallet.role === 'AUDITOR' && payload.type !== 'TRANSFER') {
      this.addAudit(
        'BLOCKED',
        'GOVERNANCE',
        fromAddr,
        'RBAC_CONTRACT_CHECK',
        'DENIED',
        `Auditor-role wallet "${senderWallet.label}" attempted contract mutation (${payload.type}).`
      );
      return { ok: false, error: 'Auditor role wallets cannot deploy or mutate smart contracts.', statusCode: 403 };
    }

    // 4. Replay-attack protection: strict monotonic nonce
    const expectedNonce = this.getExpectedNonce(fromAddr);
    if (payload.nonce !== expectedNonce) {
      this.addAudit(
        'BLOCKED',
        'REPLAY',
        fromAddr,
        'TX_NONCE_CHECK',
        'DENIED',
        `Replay/out-of-order nonce rejected: received nonce ${payload.nonce}, expected ${expectedNonce}.`
      );
      return {
        ok: false,
        error: `Nonce mismatch (anti-replay): expected ${expectedNonce}, received ${payload.nonce}.`,
        statusCode: 409,
      };
    }

    // 5. Balance sufficiency check (including pending mempool spend)
    const pendingSpend = this.mempool
      .filter((t) => normalizeAddress(t.from) === fromAddr)
      .reduce((sum, t) => sum + t.amount, 0);
    if (payload.type === 'TRANSFER' || payload.type === 'FAUCET_MINT') {
      if (payload.amount <= 0) {
        return { ok: false, error: 'Transfer amount must be greater than zero.', statusCode: 400 };
      }
      if (senderWallet.balance - pendingSpend < payload.amount) {
        return {
          ok: false,
          error: `Insufficient balance: available ${(senderWallet.balance - pendingSpend).toLocaleString()} VLT.`,
          statusCode: 400,
        };
      }
    }

    const gasUsed =
      payload.type === 'CONTRACT_DEPLOY'
        ? 142000
        : payload.type === 'CONTRACT_CALL'
          ? 64500
          : 21000;

    const hash = `0x${sha256Hex(`${canonical}:${signatureHex}`)}`;
    const tx: SignedTransaction = {
      ...normalizedPayload,
      hash,
      signature: signatureHex,
      publicKeyPem,
      status: 'PENDING',
      gasUsed,
    };

    this.mempool.push(tx);

    if (!silent) {
      this.onBroadcast('tx:submitted', tx);
      // Auto-seal if mempool reaches configured batch threshold
      if (this.mempool.length >= this.policy.autoSealThreshold) {
        this.sealBlock('consensus:auto-seal');
      }
    }

    return { ok: true, tx };
  }

  private executeContractDeployment(tx: SignedTransaction): { ok: true; events: ContractEvent[] } | { ok: false; error: string } {
    const template = tx.contractTemplate;
    if (!template || !['EscrowSettlement', 'AssetRegistry', 'AccessControlPolicy'].includes(template)) {
      return { ok: false, error: 'Unsupported smart contract template.' };
    }

    const args = (tx.args ?? {}) as Record<string, unknown>;
    const contractAddress = `0x${sha256Hex(`${tx.from}:${tx.nonce}:${tx.hash}`).slice(-40)}`;
    const name = String(args.name ?? `${template} Contract`).slice(0, 64);

    let initialState: Record<string, unknown> = {};

    if (template === 'EscrowSettlement') {
      const payer = normalizeAddress(String(args.payer ?? tx.from));
      const payee = normalizeAddress(String(args.payee ?? tx.from));
      const arbiter = normalizeAddress(String(args.arbiter ?? this.validators[0].address));
      const amount = Number(args.amount ?? 1000);
      if (!isValidHexAddress(payer) || !isValidHexAddress(payee) || !isValidHexAddress(arbiter)) {
        return { ok: false, error: 'Escrow participants must be valid 0x addresses.' };
      }
      if (!Number.isFinite(amount) || amount <= 0) {
        return { ok: false, error: 'Escrow amount must be a positive number.' };
      }
      initialState = {
        payer,
        payee,
        arbiter,
        amount,
        status: 'CREATED',
        memo: String(args.memo ?? 'Private escrow agreement').slice(0, 120),
      };
    } else if (template === 'AssetRegistry') {
      const assetSymbol = String(args.assetSymbol ?? 'PRIV').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'PRIV';
      const initialSupply = Math.max(0, Number(args.initialSupply ?? 10000));
      initialState = {
        owner: tx.from,
        assetSymbol,
        totalSupply: initialSupply,
        balances: {
          [tx.from]: initialSupply,
        },
        documents: [],
      };
    } else if (template === 'AccessControlPolicy') {
      const requiredApprovals = Math.min(5, Math.max(1, Math.floor(Number(args.requiredApprovals ?? 2))));
      initialState = {
        admin: tx.from,
        requiredApprovals,
        roles: {
          [tx.from]: 'ADMIN',
        },
        proposals: {},
      };
    }

    const deployEvent: ContractEvent = {
      contractAddress,
      event: 'ContractDeployed',
      args: { name, template, creator: tx.from },
      txHash: tx.hash,
      timestamp: tx.timestamp,
    };

    const instance: SmartContractInstance = {
      address: contractAddress,
      name,
      template,
      creator: tx.from,
      deployedAt: tx.timestamp,
      deployTxHash: tx.hash,
      state: initialState,
      callCount: 0,
      events: [deployEvent],
    };

    this.contracts.set(contractAddress, instance);
    tx.deployedContractAddress = contractAddress;
    this.onBroadcast('contract:deployed', instance);
    return { ok: true, events: [deployEvent] };
  }

  private executeContractCall(tx: SignedTransaction): { ok: true; events: ContractEvent[] } | { ok: false; error: string } {
    const targetAddr = normalizeAddress(tx.contractAddress ?? tx.to);
    const contract = this.contracts.get(targetAddr);
    if (!contract) {
      return { ok: false, error: `Smart contract not found at ${targetAddr}.` };
    }

    const method = String(tx.method ?? '');
    const args = (tx.args ?? {}) as Record<string, unknown>;
    const caller = normalizeAddress(tx.from);
    const events: ContractEvent[] = [];

    if (contract.template === 'EscrowSettlement') {
      const state = contract.state as {
        payer: string;
        payee: string;
        arbiter: string;
        amount: number;
        status: string;
        memo: string;
      };

      if (method === 'fund') {
        if (caller !== state.payer) return { ok: false, error: 'Only designated payer can fund escrow.' };
        if (state.status !== 'CREATED') return { ok: false, error: `Escrow cannot be funded from state ${state.status}.` };
        const payerWallet = this.wallets.get(state.payer);
        if (!payerWallet || payerWallet.balance < state.amount) {
          return { ok: false, error: 'Payer has insufficient VLT balance to lock escrow.' };
        }
        payerWallet.balance -= state.amount;
        state.status = 'FUNDED';
        events.push({
          contractAddress: contract.address,
          event: 'EscrowFunded',
          args: { payer: caller, amount: state.amount },
          txHash: tx.hash,
          timestamp: tx.timestamp,
        });
      } else if (method === 'release') {
        if (caller !== state.payer && caller !== state.arbiter) {
          return { ok: false, error: 'Only payer or arbiter can release escrowed funds.' };
        }
        if (state.status !== 'FUNDED') return { ok: false, error: 'Escrow must be FUNDED before release.' };
        const payeeWallet = this.wallets.get(state.payee);
        if (payeeWallet) {
          payeeWallet.balance += state.amount;
        }
        state.status = 'RELEASED';
        events.push({
          contractAddress: contract.address,
          event: 'EscrowReleased',
          args: { releasedBy: caller, payee: state.payee, amount: state.amount },
          txHash: tx.hash,
          timestamp: tx.timestamp,
        });
      } else if (method === 'refund') {
        if (caller !== state.payee && caller !== state.arbiter) {
          return { ok: false, error: 'Only payee or arbiter can refund escrowed funds.' };
        }
        if (state.status !== 'FUNDED') return { ok: false, error: 'Escrow must be FUNDED before refund.' };
        const payerWallet = this.wallets.get(state.payer);
        if (payerWallet) {
          payerWallet.balance += state.amount;
        }
        state.status = 'REFUNDED';
        events.push({
          contractAddress: contract.address,
          event: 'EscrowRefunded',
          args: { refundedBy: caller, payer: state.payer, amount: state.amount },
          txHash: tx.hash,
          timestamp: tx.timestamp,
        });
      } else {
        return { ok: false, error: `Unknown EscrowSettlement method "${method}".` };
      }
    } else if (contract.template === 'AssetRegistry') {
      const state = contract.state as {
        owner: string;
        assetSymbol: string;
        totalSupply: number;
        balances: Record<string, number>;
        documents: Array<{ id: string; hash: string; owner: string; timestamp: string }>;
      };

      if (method === 'mint') {
        if (caller !== state.owner) return { ok: false, error: 'Only asset owner can mint new units.' };
        const to = normalizeAddress(String(args.to ?? ''));
        const amt = Number(args.amount ?? 0);
        if (!isValidHexAddress(to) || !Number.isFinite(amt) || amt <= 0) {
          return { ok: false, error: 'Valid recipient address and positive mint amount required.' };
        }
        state.balances[to] = (state.balances[to] ?? 0) + amt;
        state.totalSupply += amt;
        events.push({
          contractAddress: contract.address,
          event: 'AssetMinted',
          args: { to, amount: amt, symbol: state.assetSymbol },
          txHash: tx.hash,
          timestamp: tx.timestamp,
        });
      } else if (method === 'transfer') {
        const to = normalizeAddress(String(args.to ?? ''));
        const amt = Number(args.amount ?? 0);
        if (!isValidHexAddress(to) || !Number.isFinite(amt) || amt <= 0) {
          return { ok: false, error: 'Valid recipient address and positive transfer amount required.' };
        }
        const callerBal = state.balances[caller] ?? 0;
        if (callerBal < amt) {
          return { ok: false, error: `Insufficient ${state.assetSymbol} token balance (${callerBal}).` };
        }
        state.balances[caller] = callerBal - amt;
        state.balances[to] = (state.balances[to] ?? 0) + amt;
        events.push({
          contractAddress: contract.address,
          event: 'AssetTransferred',
          args: { from: caller, to, amount: amt, symbol: state.assetSymbol },
          txHash: tx.hash,
          timestamp: tx.timestamp,
        });
      } else if (method === 'notarize') {
        const docId = String(args.docId ?? '').trim().slice(0, 48);
        const sha256Hash = String(args.sha256Hash ?? '').trim().slice(0, 128);
        if (!docId || !sha256Hash) {
          return { ok: false, error: 'Document ID and SHA-256 digest are required for notarization.' };
        }
        state.documents.unshift({
          id: docId,
          hash: sha256Hash,
          owner: caller,
          timestamp: tx.timestamp,
        });
        events.push({
          contractAddress: contract.address,
          event: 'DocumentNotarized',
          args: { docId, sha256Hash, owner: caller },
          txHash: tx.hash,
          timestamp: tx.timestamp,
        });
      } else {
        return { ok: false, error: `Unknown AssetRegistry method "${method}".` };
      }
    } else if (contract.template === 'AccessControlPolicy') {
      const state = contract.state as {
        admin: string;
        requiredApprovals: number;
        roles: Record<string, string>;
        proposals: Record<string, { target: string; role: string; approvals: string[]; executed: boolean }>;
      };

      if (method === 'proposeRole') {
        const proposalId = String(args.proposalId ?? `PROP-${Date.now().toString(36).toUpperCase()}`).slice(0, 32);
        const target = normalizeAddress(String(args.target ?? ''));
        const role = String(args.role ?? 'OPERATOR').toUpperCase();
        if (!isValidHexAddress(target) || !['ADMIN', 'VALIDATOR', 'OPERATOR', 'AUDITOR'].includes(role)) {
          return { ok: false, error: 'Valid target address and role (ADMIN, VALIDATOR, OPERATOR, AUDITOR) required.' };
        }
        if (state.proposals[proposalId]) {
          return { ok: false, error: `Proposal ${proposalId} already exists.` };
        }
        const executed = state.requiredApprovals <= 1;
        state.proposals[proposalId] = {
          target,
          role,
          approvals: [caller],
          executed,
        };
        if (executed) {
          state.roles[target] = role;
        }
        events.push({
          contractAddress: contract.address,
          event: executed ? 'RoleGranted' : 'RoleProposed',
          args: { proposalId, target, role, proposer: caller, approvals: 1, required: state.requiredApprovals },
          txHash: tx.hash,
          timestamp: tx.timestamp,
        });
      } else if (method === 'approve') {
        const proposalId = String(args.proposalId ?? '');
        const prop = state.proposals[proposalId];
        if (!prop) return { ok: false, error: `Proposal "${proposalId}" not found.` };
        if (prop.executed) return { ok: false, error: `Proposal "${proposalId}" is already executed.` };
        if (prop.approvals.includes(caller)) {
          return { ok: false, error: 'Wallet has already approved this proposal.' };
        }
        prop.approvals.push(caller);
        if (prop.approvals.length >= state.requiredApprovals) {
          prop.executed = true;
          state.roles[prop.target] = prop.role;
        }
        events.push({
          contractAddress: contract.address,
          event: prop.executed ? 'RoleGranted' : 'ProposalApproved',
          args: { proposalId, approver: caller, approvals: prop.approvals.length, executed: prop.executed },
          txHash: tx.hash,
          timestamp: tx.timestamp,
        });
      } else {
        return { ok: false, error: `Unknown AccessControlPolicy method "${method}".` };
      }
    }

    contract.callCount += 1;
    contract.events = [...events, ...contract.events].slice(0, 50);
    this.onBroadcast('contract:executed', { contract, events });
    return { ok: true, events };
  }

  public sealBlock(triggeredBy: string): { ok: true; block: Block } | { ok: false; error: string } {
    if (this.mempool.length === 0) {
      return { ok: false, error: 'Mempool is empty. Submit a signed transaction or smart contract call first.' };
    }

    const batch = [...this.mempool];
    this.mempool = [];
    const nextIndex = this.blocks.length;
    const processedTxs: SignedTransaction[] = [];

    for (const tx of batch) {
      const sender = this.wallets.get(normalizeAddress(tx.from));
      if (!sender) {
        tx.status = 'REJECTED';
        tx.error = 'Sender wallet missing at execution time.';
        processedTxs.push(tx);
        continue;
      }

      if (tx.type === 'TRANSFER' || tx.type === 'FAUCET_MINT') {
        if (sender.balance < tx.amount) {
          tx.status = 'REJECTED';
          tx.error = 'Insufficient balance at block execution.';
        } else {
          sender.balance = Math.round((sender.balance - tx.amount) * 100) / 100;
          const recipient = this.wallets.get(normalizeAddress(tx.to));
          if (recipient) {
            recipient.balance = Math.round((recipient.balance + tx.amount) * 100) / 100;
          } else {
            // Auto-create passive balance entry for unregistered recipient address
            this.wallets.set(normalizeAddress(tx.to), {
              address: normalizeAddress(tx.to),
              label: `External ${tx.to.slice(0, 8)}`,
              publicKeyPem: '',
              role: 'AUDITOR',
              allowlisted: false,
              nonce: 0,
              balance: tx.amount,
              createdAt: tx.timestamp,
              source: 'EXTERNAL_WALLET',
            });
          }
          tx.status = 'CONFIRMED';
        }
      } else if (tx.type === 'CONTRACT_DEPLOY') {
        const res = this.executeContractDeployment(tx);
        if (res.ok) {
          tx.status = 'CONFIRMED';
          tx.events = res.events;
        } else {
          tx.status = 'REJECTED';
          tx.error = res.error;
        }
      } else if (tx.type === 'CONTRACT_CALL') {
        const res = this.executeContractCall(tx);
        if (res.ok) {
          tx.status = 'CONFIRMED';
          tx.events = res.events;
        } else {
          tx.status = 'REJECTED';
          tx.error = res.error;
        }
      }

      sender.nonce = Math.max(sender.nonce, tx.nonce);
      tx.blockIndex = nextIndex;
      processedTxs.push(tx);
    }

    const previousBlock = this.blocks[this.blocks.length - 1];
    const block = this.createSignedBlock(nextIndex, previousBlock.hash, processedTxs);
    this.blocks.push(block);

    if (triggeredBy !== 'system:genesis') {
      this.addAudit(
        'INFO',
        'CONSENSUS',
        triggeredBy,
        'BLOCK_SEALED',
        'ALLOWED',
        `Validator ${block.validatorId} sealed Block #${block.index} (${block.transactions.length} tx, Merkle ${block.merkleRoot.slice(0, 12)}...).`
      );
      this.onBroadcast('block:sealed', block);
    }

    return { ok: true, block };
  }

  public verifyChainIntegrity(): ChainIntegrityReport {
    const issues: string[] = [];
    let checkedSignatures = 0;
    let checkedMerkleRoots = 0;

    for (let i = 0; i < this.blocks.length; i++) {
      const block = this.blocks[i];
      if (i > 0) {
        const prev = this.blocks[i - 1];
        if (block.previousHash !== prev.hash) {
          issues.push(`Block #${block.index} previousHash mismatch.`);
        }
      }

      const recomputedMerkle = computeMerkleRoot(block.transactions.map((t) => t.hash));
      checkedMerkleRoots += 1;
      if (recomputedMerkle !== block.merkleRoot) {
        issues.push(`Block #${block.index} Merkle root tampered.`);
      }

      const recomputedHash = this.computeBlockHash(
        block.index,
        block.timestamp,
        block.previousHash,
        block.merkleRoot,
        block.validatorAddress
      );
      if (recomputedHash !== block.hash) {
        issues.push(`Block #${block.index} header SHA-256 hash mismatch.`);
      }

      const validator = this.validators.find((v) => v.id === block.validatorId);
      if (!validator || !verifyCanonicalSignature(block.hash, block.validatorSignature, validator.publicKeyPem)) {
        issues.push(`Block #${block.index} validator ECDSA seal invalid.`);
      } else {
        checkedSignatures += 1;
      }

      for (const tx of block.transactions) {
        const canonical = serializeCanonicalTransaction(tx);
        if (!verifyCanonicalSignature(canonical, tx.signature, tx.publicKeyPem)) {
          issues.push(`Transaction ${tx.hash.slice(0, 12)}... in Block #${block.index} failed signature check.`);
        } else {
          checkedSignatures += 1;
        }
      }
    }

    return {
      valid: issues.length === 0,
      checkedBlocks: this.blocks.length,
      checkedSignatures,
      checkedMerkleRoots,
      issues,
      verifiedAt: new Date().toISOString(),
    };
  }

  public verifyTransactionMerkleProof(txHash: string): {
    found: boolean;
    blockIndex?: number;
    merkleRoot?: string;
    proof?: MerkleProofStep[];
    verified?: boolean;
  } {
    for (const block of this.blocks) {
      const hashes = block.transactions.map((t) => t.hash);
      if (hashes.includes(txHash)) {
        const proof = buildMerkleProof(hashes, txHash);
        if (!proof) return { found: false };
        let computed = txHash;
        for (const step of proof) {
          computed =
            step.position === 'left'
              ? sha256Hex(`${step.sibling}:${computed}`)
              : sha256Hex(`${computed}:${step.sibling}`);
        }
        return {
          found: true,
          blockIndex: block.index,
          merkleRoot: block.merkleRoot,
          proof,
          verified: computed === block.merkleRoot,
        };
      }
    }
    return { found: false };
  }

  public updatePolicy(
    patch: Partial<SecurityPolicy>,
    actor: string
  ): SecurityPolicy {
    if (typeof patch.permissionedAllowlistOnly === 'boolean') {
      this.policy.permissionedAllowlistOnly = patch.permissionedAllowlistOnly;
    }
    if (typeof patch.requireSignedTransactions === 'boolean') {
      // Never allow disabling signature verification on production-safe ledger, or allow toggling only with explicit audit
      this.policy.requireSignedTransactions = true;
    }
    if (
      typeof patch.maxTxPerMinutePerWallet === 'number' &&
      patch.maxTxPerMinutePerWallet >= 1 &&
      patch.maxTxPerMinutePerWallet <= 200
    ) {
      this.policy.maxTxPerMinutePerWallet = Math.floor(patch.maxTxPerMinutePerWallet);
    }
    if (
      typeof patch.autoSealThreshold === 'number' &&
      patch.autoSealThreshold >= 1 &&
      patch.autoSealThreshold <= 25
    ) {
      this.policy.autoSealThreshold = Math.floor(patch.autoSealThreshold);
    }

    this.addAudit(
      'INFO',
      'GOVERNANCE',
      actor,
      'POLICY_UPDATED',
      'ALLOWED',
      `Updated network policy: allowlistOnly=${this.policy.permissionedAllowlistOnly}, rateLimit=${this.policy.maxTxPerMinutePerWallet}/min, autoSeal=${this.policy.autoSealThreshold}.`
    );
    this.onBroadcast('policy:updated', this.policy);
    return this.policy;
  }

  public updateWalletPermissions(
    address: string,
    updates: { allowlisted?: boolean; role?: WalletRole; label?: string },
    actor: string
  ): { ok: true; wallet: WalletRecord } | { ok: false; error: string } {
    const norm = normalizeAddress(address);
    const wallet = this.wallets.get(norm);
    if (!wallet) {
      return { ok: false, error: 'Wallet not found.' };
    }
    if (typeof updates.allowlisted === 'boolean') {
      wallet.allowlisted = updates.allowlisted;
    }
    if (updates.role && ['ADMIN', 'VALIDATOR', 'OPERATOR', 'AUDITOR'].includes(updates.role)) {
      wallet.role = updates.role;
    }
    if (typeof updates.label === 'string' && updates.label.trim().length > 0) {
      wallet.label = updates.label.trim().slice(0, 48);
    }

    this.addAudit(
      wallet.allowlisted ? 'INFO' : 'WARNING',
      'ALLOWLIST',
      actor,
      'WALLET_PERMISSION_UPDATED',
      'ALLOWED',
      `Updated ${wallet.label} (${norm.slice(0, 10)}...): role=${wallet.role}, allowlisted=${wallet.allowlisted}.`
    );
    this.onBroadcast('wallet:registered', wallet);
    return { ok: true, wallet };
  }

  public updateNetworkConfig(
    patch: {
      networkName?: string;
      organization?: string;
      tokenSymbol?: string;
      blockGasLimit?: number;
    },
    actor: string
  ): { networkName: string; organization: string; tokenSymbol: string; blockGasLimit: number } {
    if (typeof patch.networkName === 'string' && patch.networkName.trim().length >= 3) {
      this.networkName = patch.networkName.trim().slice(0, 64);
    }
    if (typeof patch.organization === 'string' && patch.organization.trim().length >= 2) {
      this.organization = patch.organization.trim().slice(0, 64);
    }
    if (typeof patch.tokenSymbol === 'string') {
      const cleaned = patch.tokenSymbol
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .slice(0, 8);
      if (cleaned.length >= 2) {
        this.tokenSymbol = cleaned;
      }
    }
    if (
      typeof patch.blockGasLimit === 'number' &&
      Number.isFinite(patch.blockGasLimit) &&
      patch.blockGasLimit >= 1000000 &&
      patch.blockGasLimit <= 100000000
    ) {
      this.blockGasLimit = Math.floor(patch.blockGasLimit);
    }

    this.addAudit(
      'INFO',
      'GOVERNANCE',
      actor,
      'NETWORK_CONFIG_UPDATED',
      'ALLOWED',
      `Updated network configuration: "${this.networkName}" (${this.tokenSymbol}), organization="${this.organization}", gasLimit=${this.blockGasLimit.toLocaleString()}.`
    );
    this.onBroadcast('policy:updated', {
      networkName: this.networkName,
      organization: this.organization,
      tokenSymbol: this.tokenSymbol,
      blockGasLimit: this.blockGasLimit,
    });

    return {
      networkName: this.networkName,
      organization: this.organization,
      tokenSymbol: this.tokenSymbol,
      blockGasLimit: this.blockGasLimit,
    };
  }

  public addValidatorNode(
    name: string,
    region: string,
    actor: string
  ): { ok: true; validator: ValidatorNode } | { ok: false; error: string } {
    const cleanName = name.trim().slice(0, 40);
    const cleanRegion = region.trim().slice(0, 32) || 'eu-west-1';
    if (cleanName.length < 3) {
      return { ok: false, error: 'Validator name must be at least 3 characters.' };
    }
    if (this.validators.length >= 12) {
      return { ok: false, error: 'Maximum of 12 consortium validators reached.' };
    }

    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 18);
    const id = `val-${slug || 'node'}-${crypto.randomBytes(2).toString('hex')}`;
    const kp = generateServerEcKeypair();
    this.validatorKeys.set(id, kp);

    const node: ValidatorNode = {
      id,
      name: cleanName,
      region: cleanRegion,
      address: kp.address,
      publicKeyPem: kp.publicKeyPem,
      status: 'ACTIVE',
      blocksSealed: 0,
      lastSealedAt: null,
    };
    this.validators.push(node);

    this.wallets.set(kp.address, {
      address: kp.address,
      label: cleanName,
      publicKeyPem: kp.publicKeyPem,
      role: 'VALIDATOR',
      allowlisted: true,
      nonce: 0,
      balance: 25000,
      createdAt: new Date().toISOString(),
      source: 'GENESIS',
    });

    this.addAudit(
      'INFO',
      'CONSENSUS',
      actor,
      'VALIDATOR_ADDED',
      'ALLOWED',
      `Provisioned PoA validator "${cleanName}" (${id}) in ${cleanRegion} with fresh ECDSA P-256 keypair.`
    );
    this.onBroadcast('policy:updated', { validatorAdded: node.id });
    return { ok: true, validator: node };
  }

  public updateValidatorStatus(
    validatorId: string,
    status: 'ACTIVE' | 'STANDBY',
    actor: string
  ): { ok: true; validator: ValidatorNode } | { ok: false; error: string } {
    const validator = this.validators.find((v) => v.id === validatorId);
    if (!validator) {
      return { ok: false, error: 'Validator node not found.' };
    }
    const activeCount = this.validators.filter((v) => v.status === 'ACTIVE').length;
    if (status === 'STANDBY' && validator.status === 'ACTIVE' && activeCount <= 1) {
      return {
        ok: false,
        error: 'Cannot place the last active validator into standby; at least 1 active sealer is required.',
      };
    }

    validator.status = status;
    this.addAudit(
      status === 'STANDBY' ? 'WARNING' : 'INFO',
      'CONSENSUS',
      actor,
      'VALIDATOR_STATUS_UPDATED',
      'ALLOWED',
      `Changed validator "${validator.name}" (${validator.id}) status to ${status}.`
    );
    this.onBroadcast('policy:updated', { validatorId, status });
    return { ok: true, validator };
  }

  public getOverview(): ChainOverview {
    const allConfirmedTxs = this.blocks
      .slice()
      .reverse()
      .flatMap((b) => b.transactions);

    const recentTransactions = [...this.mempool.slice().reverse(), ...allConfirmedTxs].slice(0, 60);
    const walletList = Array.from(this.wallets.values()).sort((a, b) => b.balance - a.balance);
    const totalSupply = walletList.reduce((sum, w) => sum + w.balance, 0);

    return {
      networkName: this.networkName,
      organization: this.organization,
      tokenSymbol: this.tokenSymbol,
      blockGasLimit: this.blockGasLimit,
      chainId: this.chainId,
      blockHeight: this.blocks.length - 1,
      totalTransactions: allConfirmedTxs.length,
      pendingTransactions: this.mempool.length,
      activeValidators: this.validators.filter((v) => v.status === 'ACTIVE').length,
      deployedContracts: this.contracts.size,
      totalSupply: Math.round(totalSupply * 100) / 100,
      blockedAttempts: this.blockedAttempts,
      integrity: this.verifyChainIntegrity(),
      policy: { ...this.policy },
      latestBlocks: this.blocks.slice().reverse().slice(0, 25),
      mempool: [...this.mempool],
      recentTransactions,
      wallets: walletList,
      validators: this.validators,
      contracts: Array.from(this.contracts.values()).reverse(),
      auditLog: this.auditLog.slice(0, 80),
    };
  }
}
