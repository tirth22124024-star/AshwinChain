import crypto from 'node:crypto';
import type { AuthStatus, WalletRole } from '../src/types/blockchain.ts';

interface SessionRecord {
  tokenId: string;
  role: WalletRole;
  operatorName: string;
  createdAt: number;
  expiresAt: number;
}

interface StoredPasscodeHash {
  saltHex: string;
  hashHex: string;
  operatorName: string;
  claimedAt: string;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 8; // 8 hours

export class SecurityManager {
  private readonly signingKey: Buffer;
  private claimedAdmin: StoredPasscodeHash | null = null;
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly rateBuckets = new Map<string, number[]>();

  constructor() {
    const envSecret = process.env.SESSION_SECRET?.trim();
    this.signingKey = envSecret
      ? crypto.createHash('sha256').update(envSecret).digest()
      : crypto.randomBytes(32);
  }

  private getEnvPasscode(): string {
    return (process.env.BLOCKCHAIN_ADMIN_PASSCODE ?? '').trim();
  }

  public isConfiguredViaEnv(): boolean {
    return this.getEnvPasscode().length > 0;
  }

  public isClaimed(): boolean {
    return this.isConfiguredViaEnv() || this.claimedAdmin !== null;
  }

  public claimFirstRunAdmin(passcode: string, operatorName: string): { ok: true; token: string; status: AuthStatus } | { ok: false; error: string } {
    if (this.isConfiguredViaEnv()) {
      return { ok: false, error: 'Admin passcode is already managed via server environment configuration.' };
    }
    if (this.claimedAdmin !== null) {
      return { ok: false, error: 'First-run admin setup is already locked. Sign in with your configured passcode.' };
    }
    const cleanPass = passcode.trim();
    const cleanName = operatorName.trim().slice(0, 48) || 'Tirth Patel';
    if (cleanPass.length < 8 || cleanPass.length > 128) {
      return { ok: false, error: 'Admin passcode must be between 8 and 128 characters.' };
    }

    const salt = crypto.randomBytes(16);
    const derived = crypto.scryptSync(cleanPass, salt, 64);
    this.claimedAdmin = {
      saltHex: salt.toString('hex'),
      hashHex: derived.toString('hex'),
      operatorName: cleanName,
      claimedAt: new Date().toISOString(),
    };

    const token = this.issueSession('ADMIN', cleanName);
    return {
      ok: true,
      token,
      status: {
        configuredViaEnv: false,
        claimed: true,
        authenticated: true,
        role: 'ADMIN',
        operatorName: cleanName,
      },
    };
  }

  public login(passcode: string, operatorName?: string): { ok: true; token: string; status: AuthStatus } | { ok: false; error: string } {
    const cleanPass = passcode.trim();
    if (!cleanPass) {
      return { ok: false, error: 'Passcode is required.' };
    }

    const envPasscode = this.getEnvPasscode();
    if (envPasscode.length > 0) {
      const a = crypto.createHash('sha256').update(cleanPass).digest();
      const b = crypto.createHash('sha256').update(envPasscode).digest();
      if (!crypto.timingSafeEqual(a, b)) {
        return { ok: false, error: 'Invalid administrator passcode.' };
      }
      const name = operatorName?.trim().slice(0, 48) || 'Environment Admin';
      const token = this.issueSession('ADMIN', name);
      return {
        ok: true,
        token,
        status: {
          configuredViaEnv: true,
          claimed: true,
          authenticated: true,
          role: 'ADMIN',
          operatorName: name,
        },
      };
    }

    if (!this.claimedAdmin) {
      return { ok: false, error: 'No admin passcode configured yet. Complete the first-run setup first.' };
    }

    const salt = Buffer.from(this.claimedAdmin.saltHex, 'hex');
    const expected = Buffer.from(this.claimedAdmin.hashHex, 'hex');
    const candidate = crypto.scryptSync(cleanPass, salt, 64);

    if (candidate.length !== expected.length || !crypto.timingSafeEqual(candidate, expected)) {
      return { ok: false, error: 'Invalid administrator passcode.' };
    }

    const name = operatorName?.trim().slice(0, 48) || this.claimedAdmin.operatorName;
    const token = this.issueSession('ADMIN', name);
    return {
      ok: true,
      token,
      status: {
        configuredViaEnv: false,
        claimed: true,
        authenticated: true,
        role: 'ADMIN',
        operatorName: name,
      },
    };
  }

  private issueSession(role: WalletRole, operatorName: string): string {
    const tokenId = crypto.randomBytes(24).toString('hex');
    const now = Date.now();
    const record: SessionRecord = {
      tokenId,
      role,
      operatorName,
      createdAt: now,
      expiresAt: now + SESSION_TTL_MS,
    };
    this.sessions.set(tokenId, record);

    const signature = crypto
      .createHmac('sha256', this.signingKey)
      .update(tokenId)
      .digest('hex');

    return `${tokenId}.${signature}`;
  }

  public verifyBearerToken(authHeader: string | undefined): SessionRecord | null {
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return null;
    }
    const raw = authHeader.slice('Bearer '.length).trim();
    const parts = raw.split('.');
    if (parts.length !== 2) {
      return null;
    }
    const [tokenId, providedSig] = parts;
    if (!tokenId || !providedSig || !/^[a-f0-9]+$/i.test(tokenId) || !/^[a-f0-9]+$/i.test(providedSig)) {
      return null;
    }

    const expectedSig = crypto
      .createHmac('sha256', this.signingKey)
      .update(tokenId)
      .digest('hex');

    const a = Buffer.from(providedSig, 'hex');
    const b = Buffer.from(expectedSig, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }

    const session = this.sessions.get(tokenId);
    if (!session) {
      return null;
    }
    if (Date.now() > session.expiresAt) {
      this.sessions.delete(tokenId);
      return null;
    }
    return session;
  }

  public revokeBearerToken(authHeader: string | undefined): void {
    const session = this.verifyBearerToken(authHeader);
    if (session) {
      this.sessions.delete(session.tokenId);
    }
  }

  public getAuthStatus(authHeader: string | undefined): AuthStatus {
    const session = this.verifyBearerToken(authHeader);
    return {
      configuredViaEnv: this.isConfiguredViaEnv(),
      claimed: this.isClaimed(),
      authenticated: session !== null,
      role: session ? session.role : null,
      operatorName: session ? session.operatorName : null,
    };
  }

  public checkRateLimit(bucketKey: string, maxPerMinute: number): { allowed: boolean; remaining: number } {
    const now = Date.now();
    const windowStart = now - 60_000;
    const history = (this.rateBuckets.get(bucketKey) ?? []).filter((ts) => ts > windowStart);
    if (history.length >= maxPerMinute) {
      this.rateBuckets.set(bucketKey, history);
      return { allowed: false, remaining: 0 };
    }
    history.push(now);
    this.rateBuckets.set(bucketKey, history);
    return { allowed: true, remaining: Math.max(0, maxPerMinute - history.length) };
  }
}
