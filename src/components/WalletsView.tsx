import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Send,
  ShieldCheck,
  Wallet,
} from 'lucide-react';
import type { AuthStatus, ChainOverview, TransactionPayload } from '../types/blockchain.ts';
import { blockchainApi } from '../utils/api.ts';
import {
  exportEncryptedKeystore,
  generateBrowserEcWallet,
  getInjectedEthereum,
  signTransactionWithWallet,
  type LocalClientWallet,
} from '../utils/walletCrypto.ts';

interface WalletsViewProps {
  overview: ChainOverview;
  localWallets: LocalClientWallet[];
  activeWalletAddress: string | null;
  authStatus: AuthStatus;
  authToken: string | null;
  onWalletCreated: (wallet: LocalClientWallet, updatedOverview: ChainOverview) => void;
  onSelectActiveWallet: (address: string) => void;
  onOverviewUpdated: (overview: ChainOverview) => void;
  onNavigateSecurity: () => void;
}

export function WalletsView({
  overview,
  localWallets,
  activeWalletAddress,
  authStatus,
  authToken,
  onWalletCreated,
  onSelectActiveWallet,
  onOverviewUpdated,
  onNavigateSecurity,
}: WalletsViewProps) {
  const [newLabel, setNewLabel] = useState('');
  const [creatingWallet, setCreatingWallet] = useState(false);
  const [externalAddress, setExternalAddress] = useState<string | null>(null);
  const [externalNote, setExternalNote] = useState<string | null>(null);

  const [recipient, setRecipient] = useState('');
  const [amount, setAmount] = useState('250');
  const [memo, setMemo] = useState('Private settlement transfer');
  const [submittingTx, setSubmittingTx] = useState(false);

  const [keystorePass, setKeystorePass] = useState('');
  const [exportingKeystore, setExportingKeystore] = useState(false);

  const [faucetAmount, setFaucetAmount] = useState('5000');
  const [mintingFaucet, setMintingFaucet] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );
  const [copiedAddr, setCopiedAddr] = useState<string | null>(null);

  const activeLocalWallet = useMemo(
    () =>
      localWallets.find((w) => w.address.toLowerCase() === activeWalletAddress?.toLowerCase()) ??
      null,
    [localWallets, activeWalletAddress]
  );

  const activeLedgerRecord = useMemo(
    () =>
      overview.wallets.find(
        (w) => w.address.toLowerCase() === activeWalletAddress?.toLowerCase()
      ) ?? null,
    [overview.wallets, activeWalletAddress]
  );

  const handleCopy = async (text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedAddr(text);
    setTimeout(() => setCopiedAddr(null), 1600);
  };

  const handleCreateWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setCreatingWallet(true);
    try {
      const label = newLabel.trim() || `Tirth Vault ${localWallets.length + 1}`;
      const local = await generateBrowserEcWallet(label);
      const res = await blockchainApi.registerWallet(
        {
          label: local.label,
          publicKeyPem: local.publicKeyPem,
          source: 'WEB_CRYPTO',
        },
        authToken
      );
      onWalletCreated(local, res.overview);
      setNewLabel('');
      setFeedback({
        type: 'success',
        message: res.wallet.allowlisted
          ? `Created & allowlisted ECDSA P-256 wallet "${local.label}". Private key remains in browser memory only.`
          : `Created wallet "${local.label}". An Administrator must approve it in Security Controls before it can transact under Permissioned Allowlist mode.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Failed to create wallet.',
      });
    } finally {
      setCreatingWallet(false);
    }
  };

  const handleConnectExternalWallet = async () => {
    setExternalNote(null);
    const provider = getInjectedEthereum();
    if (!provider) {
      setExternalNote(
        'No EIP-1193 browser wallet (MetaMask / Rabby) detected in this browser. Use the built-in Web Crypto ECDSA Vault below for real cryptographic signing.'
      );
      return;
    }
    try {
      const accounts = (await provider.request({ method: 'eth_requestAccounts' })) as string[];
      if (accounts && accounts.length > 0) {
        setExternalAddress(accounts[0]);
        setExternalNote(
          `Connected EIP-1193 account ${accounts[0].slice(0, 10)}...${accounts[0].slice(-6)} for read/audit identity.`
        );
      }
    } catch (err) {
      setExternalNote(
        err instanceof Error ? err.message : 'External wallet connection rejected.'
      );
    }
  };

  const handleRequestFaucet = async () => {
    if (!activeLocalWallet) return;
    setFeedback(null);
    setMintingFaucet(true);
    try {
      const parsed = Number(faucetAmount);
      const res = await blockchainApi.requestFaucet(
        activeLocalWallet.address,
        parsed,
        authToken
      );
      onOverviewUpdated(res.overview);
      setFeedback({
        type: 'success',
        message: `Allocated ${parsed.toLocaleString()} ${overview.tokenSymbol} from Genesis Treasury to ${activeLocalWallet.label} (confirmed in Block #${res.block.index}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Treasury allocation failed.',
      });
    } finally {
      setMintingFaucet(false);
    }
  };

  const handleSignAndSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLocalWallet) {
      setFeedback({ type: 'error', message: 'Create or select a local ECDSA wallet first.' });
      return;
    }
    setFeedback(null);
    setSubmittingTx(true);
    try {
      const toAddress = recipient.trim();
      const parsedAmount = Number(amount);
      const { nextNonce } = await blockchainApi.getNextNonce(activeLocalWallet.address);

      const payload: TransactionPayload = {
        from: activeLocalWallet.address,
        to: toAddress,
        amount: parsedAmount,
        nonce: nextNonce,
        type: 'TRANSFER',
        memo: memo.trim().slice(0, 120),
        timestamp: new Date().toISOString(),
      };

      const signature = await signTransactionWithWallet(activeLocalWallet, payload);
      const res = await blockchainApi.submitSignedTransaction(
        payload,
        signature,
        activeLocalWallet.publicKeyPem
      );

      onOverviewUpdated(res.overview);
      setFeedback({
        type: 'success',
        message: `Signed locally with ECDSA P-256 and broadcast transaction ${res.transaction.hash.slice(0, 14)}... (Nonce #${nextNonce}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Transaction rejected by node.',
      });
    } finally {
      setSubmittingTx(false);
    }
  };

  const handleExportKeystore = async () => {
    if (!activeLocalWallet) return;
    if (keystorePass.trim().length < 8) {
      setFeedback({
        type: 'error',
        message: 'Enter an encryption passphrase of at least 8 characters to export keystore.',
      });
      return;
    }
    setExportingKeystore(true);
    try {
      const json = await exportEncryptedKeystore(activeLocalWallet, keystorePass.trim());
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ashwinchain-keystore-${activeLocalWallet.address.slice(2, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setKeystorePass('');
      setFeedback({
        type: 'success',
        message: 'Exported AES-256-GCM + PBKDF2 encrypted keystore JSON.',
      });
    } finally {
      setExportingKeystore(false);
    }
  };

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
            className="text-xs font-medium underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Left: Browser Non-Custodial Wallet Custody & Key Generation */}
        <section className="xl:col-span-5 vc-panel rounded-lg divide-y divide-[var(--vc-border)]">
          <div className="p-5 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
                  Non-Custodial Client Vault
                </h2>
                <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
                  Keys are generated locally via Web Crypto ECDSA P-256. Private keys are never transmitted to the server.
                </p>
              </div>
              <button
                type="button"
                onClick={handleConnectExternalWallet}
                className="px-3 py-1.5 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0"
              >
                {externalAddress ? 'MetaMask Linked' : 'Connect MetaMask'}
              </button>
            </div>

            {externalNote && (
              <p className="text-xs text-[var(--vc-ink-secondary)] bg-[var(--vc-surface-muted)] p-3 rounded-md border border-[var(--vc-border)]">
                {externalNote}
              </p>
            )}

            <form onSubmit={handleCreateWallet} className="flex items-center gap-2">
              <input
                type="text"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
                placeholder="Wallet label (e.g., Tirth Signer)"
                className="flex-1 px-3 py-2 text-xs vc-input rounded-md"
              />
              <button
                type="submit"
                disabled={creatingWallet}
                className="px-4 py-2 text-xs font-semibold vc-btn-primary disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {creatingWallet ? 'Generating...' : 'Generate Keypair'}
              </button>
            </form>
          </div>

          {/* Local Browser Wallets List */}
          <div className="p-5 space-y-3">
            <h3 className="text-xs font-semibold text-[var(--vc-ink-secondary)]">
              Active Browser Signing Wallets ({localWallets.length})
            </h3>
            {localWallets.length === 0 ? (
              <div className="py-6 text-center text-xs text-[var(--vc-ink-muted)]">
                No local browser wallet generated yet. Generate an ECDSA P-256 keypair above to sign transfers and smart contract calls.
              </div>
            ) : (
              <div className="space-y-2">
                {localWallets.map((w) => {
                  const ledger = overview.wallets.find(
                    (lw) => lw.address.toLowerCase() === w.address.toLowerCase()
                  );
                  const isActive =
                    activeWalletAddress?.toLowerCase() === w.address.toLowerCase();
                  return (
                    <div
                      key={w.address}
                      onClick={() => onSelectActiveWallet(w.address)}
                      className={`p-3.5 rounded-md border cursor-pointer transition-colors ${
                        isActive
                          ? 'border-[var(--vc-accent)] bg-[var(--vc-surface-hover)]'
                          : 'border-[var(--vc-border)] hover:bg-[var(--vc-surface-hover)]/60'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold text-[var(--vc-ink-primary)]">
                          {w.label}
                        </span>
                        <span className="text-xs font-mono tabular-nums font-semibold text-[var(--vc-ink-primary)]">
                          {(ledger?.balance ?? 0).toLocaleString()} {overview.tokenSymbol}
                        </span>
                      </div>
                      <div className="mt-1 flex items-center justify-between gap-2 text-[11px] text-[var(--vc-ink-mono)]">
                        <span className="font-mono truncate">{w.address}</span>
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            handleCopy(w.address);
                          }}
                          className="p-1 text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)]"
                          aria-label="Copy address"
                        >
                          {copiedAddr === w.address ? (
                            <Check className="w-3.5 h-3.5 text-emerald-500" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                      <div className="mt-1.5 text-[11px] text-[var(--vc-ink-muted)]">
                        Role: {ledger?.role ?? 'OPERATOR'} ·{' '}
                        <span
                          className={
                            ledger?.allowlisted
                              ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                              : 'text-amber-700 dark:text-amber-400 font-medium'
                          }
                        >
                          {ledger?.allowlisted ? 'Allowlisted' : 'Pending Approval'}
                        </span>{' '}
                        · Nonce #{ledger?.nonce ?? 0}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Encrypted Keystore Backup & Treasury Allocation */}
          {activeLocalWallet && (
            <div className="p-5 space-y-4">
              <div className="space-y-2">
                <h3 className="text-xs font-semibold text-[var(--vc-ink-secondary)]">
                  Admin Treasury Allocation
                </h3>
                {authStatus.authenticated ? (
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={1}
                      max={100000}
                      value={faucetAmount}
                      onChange={(e) => setFaucetAmount(e.target.value)}
                      className="w-32 px-3 py-2 text-xs font-mono tabular-nums vc-input rounded-md"
                    />
                    <button
                      type="button"
                      disabled={mintingFaucet}
                      onClick={handleRequestFaucet}
                      className="px-3.5 py-2 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0"
                    >
                      {mintingFaucet ? 'Allocating...' : 'Fund Active Wallet'}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-[var(--vc-ink-muted)]">
                    Sign in as Administrator in{' '}
                    <button
                      type="button"
                      onClick={onNavigateSecurity}
                      className="text-[var(--vc-accent)] font-medium hover:underline"
                    >
                      Security Controls
                    </button>{' '}
                    to approve new wallets and allocate VLT from the Genesis Treasury.
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-[var(--vc-border)] space-y-2">
                <h3 className="text-xs font-semibold text-[var(--vc-ink-secondary)]">
                  Export Encrypted Keystore (AES-256-GCM)
                </h3>
                <div className="flex items-center gap-2">
                  <input
                    type="password"
                    value={keystorePass}
                    onChange={(e) => setKeystorePass(e.target.value)}
                    placeholder="Backup passphrase (8+ chars)"
                    className="flex-1 px-3 py-2 text-xs vc-input rounded-md"
                  />
                  <button
                    type="button"
                    disabled={exportingKeystore}
                    onClick={handleExportKeystore}
                    className="px-3.5 py-2 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export JSON
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Right: Signed Transaction Composer + Full Ledger Directory */}
        <div className="xl:col-span-7 space-y-8">
          <section className="vc-panel rounded-lg p-5 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
                  Sign & Broadcast Transfer
                </h2>
                <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
                  Transactions are canonically serialized and signed locally with ECDSA P-256 before broadcast.
                </p>
              </div>
              {activeLedgerRecord && (
                <div className="text-right text-xs shrink-0">
                  <div className="text-[var(--vc-ink-muted)]">Available</div>
                  <div className="font-mono font-semibold tabular-nums text-[var(--vc-ink-primary)]">
                    {activeLedgerRecord.balance.toLocaleString()} {overview.tokenSymbol}
                  </div>
                </div>
              )}
            </div>

            {!activeLocalWallet ? (
              <div className="p-6 bg-[var(--vc-surface-muted)] rounded-md border border-[var(--vc-border)] text-xs text-[var(--vc-ink-secondary)] flex items-center gap-3">
                <Wallet className="w-4 h-4 text-[var(--vc-accent)] shrink-0" />
                Generate a browser ECDSA wallet on the left to sign and broadcast private ledger transfers.
              </div>
            ) : (
              <form onSubmit={handleSignAndSend} className="space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                      Recipient Address
                    </label>
                    <input
                      type="text"
                      required
                      value={recipient}
                      onChange={(e) => setRecipient(e.target.value)}
                      placeholder="0x..."
                      className="w-full px-3 py-2 text-xs font-mono vc-input rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                      Quick Select Counterparty
                    </label>
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) setRecipient(e.target.value);
                      }}
                      className="w-full px-3 py-2 text-xs vc-input rounded-md"
                    >
                      <option value="">Choose registered ledger wallet...</option>
                      {overview.wallets
                        .filter(
                          (w) => w.address.toLowerCase() !== activeLocalWallet.address.toLowerCase()
                        )
                        .map((w) => (
                          <option key={w.address} value={w.address}>
                            {w.label} ({w.address.slice(0, 10)}...)
                          </option>
                        ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                      Amount ({overview.tokenSymbol})
                    </label>
                    <input
                      type="number"
                      required
                      min={0.01}
                      step="any"
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono tabular-nums vc-input rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                      Settlement Memo
                    </label>
                    <input
                      type="text"
                      value={memo}
                      onChange={(e) => setMemo(e.target.value)}
                      maxLength={120}
                      className="w-full px-3 py-2 text-xs vc-input rounded-md"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--vc-border)]">
                  <span className="text-xs text-[var(--vc-ink-muted)] inline-flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />
                    Signed by {activeLocalWallet.label} · Anti-replay nonce auto-synced
                  </span>
                  <button
                    type="submit"
                    disabled={submittingTx}
                    className="px-4 py-2 text-xs font-semibold vc-btn-primary disabled:opacity-50 rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {submittingTx ? 'Signing & Sending...' : 'Sign & Broadcast'}
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Registered Consortium Wallets Table */}
          <section className="vc-panel rounded-lg overflow-hidden">
            <div className="p-5 border-b border-[var(--vc-border)] flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
                  Registered Ledger Wallets
                </h2>
                <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
                  All public identities anchored on Chain ID {overview.chainId}
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[var(--vc-ink-muted)]">
                {overview.wallets.length} accounts
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-muted)] font-medium">
                    <th className="py-2.5 px-4">Identity</th>
                    <th className="py-2.5 px-4">Role / Access</th>
                    <th className="py-2.5 px-4 text-right">Nonce</th>
                    <th className="py-2.5 px-4 text-right">Balance</th>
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
                        <div className="font-mono text-[11px] text-[var(--vc-ink-mono)] mt-0.5">
                          {w.address}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="text-[var(--vc-ink-secondary)] font-medium">{w.role}</span>
                        <span className="mx-1.5 text-[var(--vc-ink-muted)]" aria-hidden="true">
                          ·
                        </span>
                        <span
                          className={
                            w.allowlisted
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-red-700 dark:text-red-400'
                          }
                        >
                          {w.allowlisted ? 'Allowlisted' : 'Revoked'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--vc-ink-muted)]">
                        {w.nonce}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-[var(--vc-ink-primary)] whitespace-nowrap">
                        {w.balance.toLocaleString()} {overview.tokenSymbol}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
