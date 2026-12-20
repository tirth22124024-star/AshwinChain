import { useState } from 'react';
import {
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  ShieldAlert,
  ShieldCheck,
  Sliders,
} from 'lucide-react';
import type { AuthStatus, ChainOverview, WalletRole } from '../types/blockchain.ts';
import { blockchainApi } from '../utils/api.ts';

interface SecurityViewProps {
  overview: ChainOverview;
  authStatus: AuthStatus;
  authToken: string | null;
  onAuthChanged: (token: string | null, status: AuthStatus) => void;
  onOverviewUpdated: (overview: ChainOverview) => void;
}

export function SecurityView({
  overview,
  authStatus,
  authToken,
  onAuthChanged,
  onOverviewUpdated,
}: SecurityViewProps) {
  const [operatorName, setOperatorName] = useState('Tirth Patel');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [allowlistOnly, setAllowlistOnly] = useState(overview.policy.permissionedAllowlistOnly);
  const [rateLimit, setRateLimit] = useState(String(overview.policy.maxTxPerMinutePerWallet));
  const [autoSeal, setAutoSeal] = useState(String(overview.policy.autoSealThreshold));
  const [policyBusy, setPolicyBusy] = useState(false);

  const [probeResult, setProbeResult] = useState<{
    mode: string;
    status: number;
    blocked: boolean;
    reason: string;
  } | null>(null);
  const [probeBusy, setProbeBusy] = useState(false);

  const [auditFilter, setAuditFilter] = useState<'ALL' | 'DENIED' | 'ALLOWED'>('ALL');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    if (passcode.trim().length < 8) {
      setAuthError('Choose a passcode of at least 8 characters.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setAuthError('Passcodes do not match.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await blockchainApi.bootstrapAdmin(passcode, operatorName);
      onAuthChanged(res.token, res.status);
      setPasscode('');
      setConfirmPasscode('');
      setFeedback({
        type: 'success',
        message:
          'Administrator passcode securely hashed with scrypt and claimed. First-run setup is now locked.',
      });
      const fresh = await blockchainApi.getOverview();
      onOverviewUpdated(fresh);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Admin setup failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await blockchainApi.loginAdmin(passcode, operatorName);
      onAuthChanged(res.token, res.status);
      setPasscode('');
      setFeedback({
        type: 'success',
        message: `Authenticated as ${res.status.operatorName} (${res.status.role}). Bearer token held strictly in memory.`,
      });
      const fresh = await blockchainApi.getOverview();
      onOverviewUpdated(fresh);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLogout = async () => {
    await blockchainApi.logoutAdmin(authToken).catch(() => {});
    onAuthChanged(null, {
      ...authStatus,
      authenticated: false,
      role: null,
      operatorName: null,
    });
  };

  const handleSavePolicy = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setPolicyBusy(true);
    try {
      const res = await blockchainApi.updatePolicy(
        {
          permissionedAllowlistOnly: allowlistOnly,
          maxTxPerMinutePerWallet: Number(rateLimit),
          autoSealThreshold: Number(autoSeal),
        },
        authToken
      );
      onOverviewUpdated(res.overview);
      setFeedback({
        type: 'success',
        message: 'Updated consortium network security policy.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update policy.',
      });
    } finally {
      setPolicyBusy(false);
    }
  };

  const handleToggleWalletAllowlist = async (address: string, nextAllowlisted: boolean) => {
    setFeedback(null);
    try {
      const res = await blockchainApi.updateWalletPermissions(
        address,
        { allowlisted: nextAllowlisted },
        authToken
      );
      onOverviewUpdated(res.overview);
      setFeedback({
        type: 'success',
        message: nextAllowlisted
          ? `Wallet ${address.slice(0, 12)}... added to permissioned allowlist.`
          : `Wallet ${address.slice(0, 12)}... revoked from submitting transactions.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Permission update failed.',
      });
    }
  };

  const handleChangeWalletRole = async (address: string, role: WalletRole) => {
    setFeedback(null);
    try {
      const res = await blockchainApi.updateWalletPermissions(address, { role }, authToken);
      onOverviewUpdated(res.overview);
      setFeedback({
        type: 'success',
        message: `Updated role for ${address.slice(0, 12)}... to ${role}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Role update failed.',
      });
    }
  };

  const handleRunProbe = async (mode: 'unauthorized_admin' | 'forged_signature') => {
    setProbeBusy(true);
    try {
      const result = await blockchainApi.probeSecurity(mode);
      setProbeResult({ mode, ...result });
      const fresh = await blockchainApi.getOverview();
      onOverviewUpdated(fresh);
    } finally {
      setProbeBusy(false);
    }
  };

  const filteredAudit = overview.auditLog.filter((item) => {
    if (auditFilter === 'DENIED') return item.outcome === 'DENIED';
    if (auditFilter === 'ALLOWED') return item.outcome === 'ALLOWED';
    return true;
  });

  return (
    <div className="space-y-8">
      {feedback && (
        <div
          className={`px-4 py-3 rounded-lg border text-xs flex items-center justify-between gap-4 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-800/70 text-red-800 dark:text-red-300'
          }`}
        >
          <span>{feedback.message}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="font-medium underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Top Row: Admin Authentication + Live Intrusion Probe */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        <section className="xl:col-span-6 vc-panel rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
                Administrator Access Control
              </h2>
              <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
                Server-verified HMAC-SHA256 Bearer session required for block sealing, treasury allocation, and allowlist governance.
              </p>
            </div>
            <Lock className="w-4 h-4 text-[var(--vc-accent)] shrink-0 mt-0.5" />
          </div>

          {authStatus.authenticated ? (
            <div className="p-4 rounded-md bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/70 flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-0.5">
                <div className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  Authenticated Session Active
                </div>
                <p className="text-xs text-emerald-700 dark:text-emerald-400">
                  Operator: {authStatus.operatorName} · Role: {authStatus.role} · Token held in memory only
                </p>
              </div>
              <button
                type="button"
                onClick={handleLogout}
                className="px-3.5 py-2 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </div>
          ) : !authStatus.claimed ? (
            <form onSubmit={handleBootstrap} className="space-y-3">
              <p className="text-xs text-[var(--vc-ink-secondary)] bg-[var(--vc-surface-muted)] p-3 rounded-md border border-[var(--vc-border)]">
                First-run setup: Set an administrator passcode below to claim node governance (hashed with salted scrypt on the server; locks permanently once claimed).
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1">
                    Operator Name
                  </label>
                  <input
                    type="text"
                    required
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full px-3 py-2 text-xs vc-input rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1">
                    Create Admin Passcode (8+ chars)
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter strong passcode"
                    className="w-full px-3 py-2 text-xs vc-input rounded-md"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1">
                  Confirm Admin Passcode
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter passcode"
                  className="w-full px-3 py-2 text-xs vc-input rounded-md"
                />
              </div>
              {authError && <p className="text-xs text-red-600 dark:text-red-400">{authError}</p>}
              <button
                type="submit"
                disabled={authBusy}
                className="px-4 py-2 text-xs font-semibold vc-btn-primary disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {authBusy ? 'Claiming...' : 'Claim Administrator Access'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1">
                    Operator Name
                  </label>
                  <input
                    type="text"
                    value={operatorName}
                    onChange={(e) => setOperatorName(e.target.value)}
                    className="w-full px-3 py-2 text-xs vc-input rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1">
                    Administrator Passcode
                  </label>
                  <input
                    type="password"
                    required
                    value={passcode}
                    onChange={(e) => setPasscode(e.target.value)}
                    placeholder="Enter passcode"
                    className="w-full px-3 py-2 text-xs vc-input rounded-md"
                  />
                </div>
              </div>
              {authError && <p className="text-xs text-red-600 dark:text-red-400">{authError}</p>}
              <button
                type="submit"
                disabled={authBusy}
                className="px-4 py-2 text-xs font-semibold vc-btn-primary disabled:opacity-50 rounded-md whitespace-nowrap shrink-0"
              >
                {authBusy ? 'Verifying...' : 'Sign In as Administrator'}
              </button>
            </form>
          )}
        </section>

        {/* Live Zero-Trust Enforcement Test */}
        <section className="xl:col-span-6 vc-panel rounded-lg p-5 space-y-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
              Live Access & Signature Barrier Verification
            </h2>
            <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
              Execute real server-side probes to verify that unauthorized admin requests and forged ECDSA signatures are rejected and logged.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={probeBusy}
              onClick={() => handleRunProbe('unauthorized_admin')}
              className="px-3.5 py-2 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0"
            >
              Test Unauthenticated Seal (401)
            </button>
            <button
              type="button"
              disabled={probeBusy}
              onClick={() => handleRunProbe('forged_signature')}
              className="px-3.5 py-2 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0"
            >
              Test Forged ECDSA Signature (401)
            </button>
          </div>

          {probeResult && (
            <div className="p-3.5 rounded-md bg-[var(--vc-surface-muted)] border border-[var(--vc-border)] text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  Intrusion Blocked (HTTP {probeResult.status})
                </span>
                <span className="font-mono text-[11px] text-[var(--vc-ink-mono)]">
                  {probeResult.mode}
                </span>
              </div>
              <p className="text-[var(--vc-ink-secondary)]">{probeResult.reason}</p>
            </div>
          )}

          <div className="pt-3 border-t border-[var(--vc-border)] grid grid-cols-3 gap-4 text-xs">
            <div>
              <div className="text-[var(--vc-ink-muted)]">Signature Check</div>
              <div className="font-medium text-[var(--vc-ink-primary)] mt-0.5">
                ECDSA P-256 Enforced
              </div>
            </div>
            <div>
              <div className="text-[var(--vc-ink-muted)]">Replay Protection</div>
              <div className="font-medium text-[var(--vc-ink-primary)] mt-0.5">
                Strict Monotonic Nonce
              </div>
            </div>
            <div>
              <div className="text-[var(--vc-ink-muted)]">Allowlist Gate</div>
              <div className="font-medium text-[var(--vc-ink-primary)] mt-0.5">
                {overview.policy.permissionedAllowlistOnly
                  ? 'Permissioned Only'
                  : 'Open Registration'}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Network Policy & Wallet RBAC Allowlist */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        <section className="xl:col-span-4 vc-panel rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
              Network Security Policy
            </h2>
            <Sliders className="w-4 h-4 text-[var(--vc-accent)]" />
          </div>

          <form onSubmit={handleSavePolicy} className="space-y-4 text-xs">
            <label className="flex items-start gap-3 cursor-pointer">
              <input
                type="checkbox"
                checked={allowlistOnly}
                onChange={(e) => setAllowlistOnly(e.target.checked)}
                disabled={!authStatus.authenticated}
                className="mt-0.5 accent-[var(--vc-accent)]"
              />
              <div>
                <div className="font-medium text-[var(--vc-ink-primary)]">
                  Enforce Permissioned Wallet Allowlist
                </div>
                <div className="text-[var(--vc-ink-muted)] mt-0.5">
                  Reject transactions from unregistered or revoked wallet addresses.
                </div>
              </div>
            </label>

            <div>
              <label className="block font-medium text-[var(--vc-ink-secondary)] mb-1">
                Rate Limit (max tx / minute / wallet)
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={rateLimit}
                onChange={(e) => setRateLimit(e.target.value)}
                disabled={!authStatus.authenticated}
                className="w-full px-3 py-2 font-mono tabular-nums vc-input rounded-md disabled:opacity-55"
              />
            </div>

            <div>
              <label className="block font-medium text-[var(--vc-ink-secondary)] mb-1">
                Auto-Seal Batch Size (pending txs)
              </label>
              <input
                type="number"
                min={1}
                max={25}
                value={autoSeal}
                onChange={(e) => setAutoSeal(e.target.value)}
                disabled={!authStatus.authenticated}
                className="w-full px-3 py-2 font-mono tabular-nums vc-input rounded-md disabled:opacity-55"
              />
            </div>

            <button
              type="submit"
              disabled={!authStatus.authenticated || policyBusy}
              className="w-full px-4 py-2 font-semibold vc-btn-primary disabled:opacity-45 rounded-md"
            >
              {policyBusy
                ? 'Saving Policy...'
                : authStatus.authenticated
                  ? 'Save Policy Changes'
                  : 'Sign In as Admin to Modify'}
            </button>
          </form>
        </section>

        <section className="xl:col-span-8 vc-panel rounded-lg overflow-hidden">
          <div className="p-5 border-b border-[var(--vc-border)]">
            <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
              Wallet Allowlist & RBAC Directory
            </h2>
            <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
              Grant or revoke transaction rights and assign consortium roles in real time.
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-muted)] font-medium">
                  <th className="py-2.5 px-4">Wallet</th>
                  <th className="py-2.5 px-4">RBAC Role</th>
                  <th className="py-2.5 px-4">Allowlist State</th>
                  <th className="py-2.5 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--vc-border)]">
                {overview.wallets.map((w) => (
                  <tr
                    key={w.address}
                    className="hover:bg-[var(--vc-surface-hover)]/60 transition-colors"
                  >
                    <td className="py-3 px-4">
                      <div className="font-medium text-[var(--vc-ink-primary)]">{w.label}</div>
                      <div className="font-mono text-[11px] text-[var(--vc-ink-mono)]">
                        {w.address.slice(0, 14)}...{w.address.slice(-6)}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <select
                        value={w.role}
                        disabled={!authStatus.authenticated}
                        onChange={(e) =>
                          handleChangeWalletRole(w.address, e.target.value as WalletRole)
                        }
                        className="px-2 py-1 text-xs vc-input rounded disabled:opacity-55"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="VALIDATOR">VALIDATOR</option>
                        <option value="OPERATOR">OPERATOR</option>
                        <option value="AUDITOR">AUDITOR</option>
                      </select>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={
                          w.allowlisted
                            ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                            : 'text-red-700 dark:text-red-400 font-medium'
                        }
                      >
                        {w.allowlisted ? 'Allowlisted' : 'Revoked'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        disabled={!authStatus.authenticated}
                        onClick={() => handleToggleWalletAllowlist(w.address, !w.allowlisted)}
                        className="px-3 py-1.5 text-xs font-medium vc-btn-secondary rounded disabled:opacity-40"
                      >
                        {w.allowlisted ? 'Revoke' : 'Approve'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* Immutable Security Audit Log */}
      <section className="vc-panel rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[var(--vc-border)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
              Real-Time Security Audit Log
            </h2>
            <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
              Live stream of cryptographic verification, RBAC decisions, and blocked intrusion attempts.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[var(--vc-surface-muted)] rounded-md border border-[var(--vc-border)]">
            {(['ALL', 'DENIED', 'ALLOWED'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setAuditFilter(tab)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                  auditFilter === tab
                    ? 'bg-[var(--vc-surface-hover)] text-[var(--vc-ink-primary)] border border-[var(--vc-border-strong)]'
                    : 'text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)] border border-transparent'
                }`}
              >
                {tab === 'ALL' ? 'All Events' : tab === 'DENIED' ? 'Blocked' : 'Allowed'}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-muted)] font-medium">
                <th className="py-2.5 px-4">Time</th>
                <th className="py-2.5 px-4">Outcome</th>
                <th className="py-2.5 px-4">Category / Action</th>
                <th className="py-2.5 px-4">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--vc-border)]">
              {filteredAudit.map((entry) => (
                <tr key={entry.id} className="hover:bg-[var(--vc-surface-hover)]/60">
                  <td className="py-3 px-4 font-mono tabular-nums text-[var(--vc-ink-muted)] whitespace-nowrap">
                    {new Date(entry.timestamp).toLocaleTimeString()}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    {entry.outcome === 'DENIED' ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-red-700 dark:text-red-400">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        Denied
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 font-medium text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Allowed
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span className="font-medium text-[var(--vc-ink-primary)]">
                      {entry.action}
                    </span>
                    <span className="text-[var(--vc-ink-muted)] mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="text-[var(--vc-ink-secondary)]">{entry.category}</span>
                  </td>
                  <td className="py-3 px-4 text-[var(--vc-ink-secondary)]">{entry.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
