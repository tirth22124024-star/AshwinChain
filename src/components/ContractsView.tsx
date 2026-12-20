import { useMemo, useState } from 'react';
import { Code2, FileCheck2, Play, Plus, ShieldCheck } from 'lucide-react';
import type {
  ChainOverview,
  ContractTemplate,
  SmartContractInstance,
  TransactionPayload,
} from '../types/blockchain.ts';
import { blockchainApi } from '../utils/api.ts';
import {
  computeTextSha256,
  signTransactionWithWallet,
  type LocalClientWallet,
} from '../utils/walletCrypto.ts';

interface ContractsViewProps {
  overview: ChainOverview;
  activeLocalWallet: LocalClientWallet | null;
  onOverviewUpdated: (overview: ChainOverview) => void;
  onNavigateWallets: () => void;
}

export function ContractsView({
  overview,
  activeLocalWallet,
  onOverviewUpdated,
  onNavigateWallets,
}: ContractsViewProps) {
  const [selectedAddress, setSelectedAddress] = useState<string>(
    overview.contracts[0]?.address ?? ''
  );
  const [showDeployForm, setShowDeployForm] = useState(false);

  const [template, setTemplate] = useState<ContractTemplate>('EscrowSettlement');
  const [contractName, setContractName] = useState('');
  const [escrowPayee, setEscrowPayee] = useState(overview.wallets[1]?.address ?? '');
  const [escrowAmount, setEscrowAmount] = useState('1500');
  const [assetSymbol, setAssetSymbol] = useState('VSEC');
  const [initialSupply, setInitialSupply] = useState('25000');
  const [requiredApprovals, setRequiredApprovals] = useState('2');

  const [method, setMethod] = useState('');
  const [argTo, setArgTo] = useState(overview.wallets[1]?.address ?? '');
  const [argAmount, setArgAmount] = useState('100');
  const [argDocId, setArgDocId] = useState('DOC-2026-01');
  const [argDocText, setArgDocText] = useState('');
  const [argDocHash, setArgDocHash] = useState('');
  const [argProposalId, setArgProposalId] = useState('PROP-101');
  const [argRole, setArgRole] = useState('OPERATOR');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  const selectedContract: SmartContractInstance | null = useMemo(() => {
    return (
      overview.contracts.find((c) => c.address === selectedAddress) ??
      overview.contracts[0] ??
      null
    );
  }, [overview.contracts, selectedAddress]);

  const availableMethods = useMemo(() => {
    if (!selectedContract) return [];
    if (selectedContract.template === 'EscrowSettlement') return ['fund', 'release', 'refund'];
    if (selectedContract.template === 'AssetRegistry') return ['notarize', 'mint', 'transfer'];
    return ['proposeRole', 'approve'];
  }, [selectedContract]);

  const effectiveMethod = availableMethods.includes(method)
    ? method
    : availableMethods[0] ?? '';

  const handleHashDocText = async () => {
    if (!argDocText.trim()) return;
    const digest = await computeTextSha256(argDocText.trim());
    setArgDocHash(digest);
  };

  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLocalWallet) {
      setFeedback({ type: 'error', message: 'Generate and select a local ECDSA wallet first.' });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const { nextNonce } = await blockchainApi.getNextNonce(activeLocalWallet.address);
      const args: Record<string, unknown> = {
        name: contractName.trim() || `${template} #${overview.contracts.length + 1}`,
      };
      if (template === 'EscrowSettlement') {
        args.payer = activeLocalWallet.address;
        args.payee = escrowPayee.trim();
        args.arbiter = overview.validators[0]?.address ?? activeLocalWallet.address;
        args.amount = Number(escrowAmount);
      } else if (template === 'AssetRegistry') {
        args.assetSymbol = assetSymbol.trim().toUpperCase();
        args.initialSupply = Number(initialSupply);
      } else {
        args.requiredApprovals = Number(requiredApprovals);
      }

      const payload: TransactionPayload = {
        from: activeLocalWallet.address,
        to: '0x0000000000000000000000000000000000000000',
        amount: 0,
        nonce: nextNonce,
        type: 'CONTRACT_DEPLOY',
        contractTemplate: template,
        args,
        memo: `Deploy ${args.name}`,
        timestamp: new Date().toISOString(),
      };

      const sig = await signTransactionWithWallet(activeLocalWallet, payload);
      const res = await blockchainApi.submitSignedTransaction(
        payload,
        sig,
        activeLocalWallet.publicKeyPem
      );
      onOverviewUpdated(res.overview);
      setShowDeployForm(false);
      setContractName('');
      setFeedback({
        type: 'success',
        message: `Signed contract deployment submitted (${res.transaction.hash.slice(0, 14)}...). Seal pending block in top bar to finalize on-chain state.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Contract deployment rejected.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExecuteMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeLocalWallet || !selectedContract) {
      setFeedback({
        type: 'error',
        message: 'Select an active wallet and deployed contract first.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      const { nextNonce } = await blockchainApi.getNextNonce(activeLocalWallet.address);
      const args: Record<string, unknown> = {};

      if (selectedContract.template === 'AssetRegistry') {
        if (effectiveMethod === 'mint' || effectiveMethod === 'transfer') {
          args.to = argTo.trim();
          args.amount = Number(argAmount);
        } else if (effectiveMethod === 'notarize') {
          args.docId = argDocId.trim();
          args.sha256Hash =
            argDocHash.trim() || (await computeTextSha256(argDocText.trim() || argDocId.trim()));
        }
      } else if (selectedContract.template === 'AccessControlPolicy') {
        args.proposalId = argProposalId.trim();
        if (effectiveMethod === 'proposeRole') {
          args.target = argTo.trim();
          args.role = argRole;
        }
      }

      const payload: TransactionPayload = {
        from: activeLocalWallet.address,
        to: selectedContract.address,
        amount: 0,
        nonce: nextNonce,
        type: 'CONTRACT_CALL',
        contractAddress: selectedContract.address,
        method: effectiveMethod,
        args,
        memo: `${selectedContract.name}.${effectiveMethod}()`,
        timestamp: new Date().toISOString(),
      };

      const sig = await signTransactionWithWallet(activeLocalWallet, payload);
      const res = await blockchainApi.submitSignedTransaction(
        payload,
        sig,
        activeLocalWallet.publicKeyPem
      );
      onOverviewUpdated(res.overview);
      setFeedback({
        type: 'success',
        message: `Signed invocation ${selectedContract.name}.${effectiveMethod}() broadcast (Nonce #${nextNonce}). Seal block to execute state transition.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Contract call rejected.',
      });
    } finally {
      setBusy(false);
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
            className="font-medium underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {!activeLocalWallet && (
        <div className="px-4 py-3 rounded-lg vc-panel text-xs text-[var(--vc-ink-secondary)] flex flex-wrap items-center justify-between gap-3">
          <span>
            You are inspecting on-chain contracts in read-only mode. Generate a local ECDSA wallet to deploy or invoke smart contracts.
          </span>
          <button
            type="button"
            onClick={onNavigateWallets}
            className="px-3.5 py-1.5 font-semibold vc-btn-primary rounded-md whitespace-nowrap shrink-0"
          >
            Open Wallet Vault
          </button>
        </div>
      )}

      {/* Deploy New Contract Drawer */}
      {showDeployForm && (
        <section className="vc-panel rounded-lg p-5 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
                Deploy Deterministic Smart Contract
              </h2>
              <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
                Signed deployment transaction recorded immutably on the private ledger.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDeployForm(false)}
              className="text-xs text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)]"
            >
              Cancel
            </button>
          </div>

          <form onSubmit={handleDeploy} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                  Contract Template
                </label>
                <select
                  value={template}
                  onChange={(e) => setTemplate(e.target.value as ContractTemplate)}
                  className="w-full px-3 py-2 text-xs vc-input rounded-md"
                >
                  <option value="EscrowSettlement">EscrowSettlement (Multi-party custody)</option>
                  <option value="AssetRegistry">AssetRegistry (Token & document notarization)</option>
                  <option value="AccessControlPolicy">AccessControlPolicy (Quorum RBAC)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                  Instance Name
                </label>
                <input
                  type="text"
                  required
                  value={contractName}
                  onChange={(e) => setContractName(e.target.value)}
                  placeholder="e.g., Supplier Escrow #04"
                  className="w-full px-3 py-2 text-xs vc-input rounded-md"
                />
              </div>
            </div>

            {template === 'EscrowSettlement' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                    Payee Address
                  </label>
                  <input
                    type="text"
                    required
                    value={escrowPayee}
                    onChange={(e) => setEscrowPayee(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono vc-input rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                    Escrow Settlement Amount ({overview.tokenSymbol})
                  </label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={escrowAmount}
                    onChange={(e) => setEscrowAmount(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums vc-input rounded-md"
                  />
                </div>
              </div>
            )}

            {template === 'AssetRegistry' && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                    Asset Symbol
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={8}
                    value={assetSymbol}
                    onChange={(e) => setAssetSymbol(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono vc-input rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                    Initial Supply
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={initialSupply}
                    onChange={(e) => setInitialSupply(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono tabular-nums vc-input rounded-md"
                  />
                </div>
              </div>
            )}

            {template === 'AccessControlPolicy' && (
              <div className="max-w-xs">
                <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                  Quorum Approvals Required (1–5)
                </label>
                <input
                  type="number"
                  required
                  min={1}
                  max={5}
                  value={requiredApprovals}
                  onChange={(e) => setRequiredApprovals(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums vc-input rounded-md"
                />
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy || !activeLocalWallet}
                className="px-4 py-2 text-xs font-semibold vc-btn-primary disabled:opacity-45 rounded-md whitespace-nowrap shrink-0"
              >
                {busy ? 'Signing...' : 'Sign & Deploy Contract'}
              </button>
            </div>
          </form>
        </section>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Left: Deployed Contracts Registry */}
        <section className="xl:col-span-4 vc-panel rounded-lg overflow-hidden">
          <div className="p-5 border-b border-[var(--vc-border)] flex items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
                Deployed Contracts
              </h2>
              <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
                {overview.contracts.length} active instances
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowDeployForm((v) => !v)}
              className="px-3 py-1.5 text-xs font-semibold vc-btn-primary rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" />
              Deploy
            </button>
          </div>

          <div className="divide-y divide-[var(--vc-border)]">
            {overview.contracts.map((c) => {
              const isSelected = selectedContract?.address === c.address;
              return (
                <button
                  key={c.address}
                  type="button"
                  onClick={() => setSelectedAddress(c.address)}
                  className={`w-full text-left p-4 transition-colors ${
                    isSelected
                      ? 'bg-[var(--vc-surface-hover)]'
                      : 'hover:bg-[var(--vc-surface-hover)]/60'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[var(--vc-ink-primary)] truncate">
                      {c.name}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-[var(--vc-ink-muted)] shrink-0">
                      {c.callCount} calls
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--vc-ink-secondary)] mt-1">
                    {c.template}
                  </div>
                  <div className="font-mono text-[11px] text-[var(--vc-ink-mono)] mt-0.5 truncate">
                    {c.address}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Right: Selected Contract State, Execution Form, and Event Logs */}
        {selectedContract && (
          <div className="xl:col-span-8 space-y-8">
            <section className="vc-panel rounded-lg divide-y divide-[var(--vc-border)]">
              <div className="p-5 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
                    {selectedContract.name}
                  </h2>
                  <p className="text-xs text-[var(--vc-ink-mono)] mt-0.5 font-mono">
                    {selectedContract.address} · {selectedContract.template}
                  </p>
                </div>
                <span className="text-xs text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5 font-medium">
                  <ShieldCheck className="w-4 h-4" />
                  Deterministic Sandbox Verified
                </span>
              </div>

              {/* Invoke Contract Method */}
              <form onSubmit={handleExecuteMethod} className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h3 className="text-xs font-semibold text-[var(--vc-ink-secondary)] flex items-center gap-1.5">
                    <Code2 className="w-4 h-4 text-[var(--vc-accent)]" />
                    Execute Contract Method
                  </h3>
                  <div className="flex items-center gap-1 p-1 bg-[var(--vc-surface-muted)] rounded-md border border-[var(--vc-border)]">
                    {availableMethods.map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMethod(m)}
                        className={`px-2.5 py-1 text-xs font-mono rounded transition-colors whitespace-nowrap shrink-0 ${
                          effectiveMethod === m
                            ? 'bg-[var(--vc-surface-hover)] text-[var(--vc-ink-primary)] border border-[var(--vc-border-strong)]'
                            : 'text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)] border border-transparent'
                        }`}
                      >
                        {m}()
                      </button>
                    ))}
                  </div>
                </div>

                {selectedContract.template === 'AssetRegistry' && effectiveMethod === 'notarize' && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                        Document ID
                      </label>
                      <input
                        type="text"
                        required
                        value={argDocId}
                        onChange={(e) => setArgDocId(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono vc-input rounded-md"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                        Document Text to Fingerprint (SHA-256)
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={argDocText}
                          onChange={(e) => setArgDocText(e.target.value)}
                          placeholder="Paste record text to hash locally..."
                          className="flex-1 px-3 py-2 text-xs vc-input rounded-md"
                        />
                        <button
                          type="button"
                          onClick={handleHashDocText}
                          className="px-3 py-2 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1"
                        >
                          <FileCheck2 className="w-3.5 h-3.5" />
                          Hash
                        </button>
                      </div>
                    </div>
                    {argDocHash && (
                      <div className="md:col-span-2 text-[11px] font-mono text-[var(--vc-ink-mono)] break-all">
                        SHA-256 Digest: {argDocHash}
                      </div>
                    )}
                  </div>
                )}

                {selectedContract.template === 'AssetRegistry' &&
                  (effectiveMethod === 'mint' || effectiveMethod === 'transfer') && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                          Target Address
                        </label>
                        <input
                          type="text"
                          required
                          value={argTo}
                          onChange={(e) => setArgTo(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-mono vc-input rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                          Token Units
                        </label>
                        <input
                          type="number"
                          required
                          min={1}
                          value={argAmount}
                          onChange={(e) => setArgAmount(e.target.value)}
                          className="w-full px-3 py-2 text-xs font-mono tabular-nums vc-input rounded-md"
                        />
                      </div>
                    </div>
                  )}

                {selectedContract.template === 'AccessControlPolicy' && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                        Proposal ID
                      </label>
                      <input
                        type="text"
                        required
                        value={argProposalId}
                        onChange={(e) => setArgProposalId(e.target.value)}
                        className="w-full px-3 py-2 text-xs font-mono vc-input rounded-md"
                      />
                    </div>
                    {effectiveMethod === 'proposeRole' && (
                      <>
                        <div>
                          <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                            Target Wallet
                          </label>
                          <input
                            type="text"
                            required
                            value={argTo}
                            onChange={(e) => setArgTo(e.target.value)}
                            className="w-full px-3 py-2 text-xs font-mono vc-input rounded-md"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                            Role
                          </label>
                          <select
                            value={argRole}
                            onChange={(e) => setArgRole(e.target.value)}
                            className="w-full px-3 py-2 text-xs vc-input rounded-md"
                          >
                            <option value="OPERATOR">OPERATOR</option>
                            <option value="VALIDATOR">VALIDATOR</option>
                            <option value="AUDITOR">AUDITOR</option>
                            <option value="ADMIN">ADMIN</option>
                          </select>
                        </div>
                      </>
                    )}
                  </div>
                )}

                {selectedContract.template === 'EscrowSettlement' && (
                  <p className="text-xs text-[var(--vc-ink-muted)]">
                    Escrow methods enforce strict caller identity checks: only designated payer can call <code className="font-mono text-[var(--vc-ink-mono)]">fund()</code>, payer or arbiter can call <code className="font-mono text-[var(--vc-ink-mono)]">release()</code>, and payee or arbiter can call <code className="font-mono text-[var(--vc-ink-mono)]">refund()</code>.
                  </p>
                )}

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={busy || !activeLocalWallet}
                    className="px-4 py-2 text-xs font-semibold vc-btn-primary disabled:opacity-45 rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    {busy ? 'Signing...' : `Sign & Call ${effectiveMethod}()`}
                  </button>
                </div>
              </form>

              {/* Live On-Chain State Snapshot */}
              <div className="p-5 space-y-2">
                <h3 className="text-xs font-semibold text-[var(--vc-ink-secondary)]">
                  Live On-Chain State Storage
                </h3>
                <pre className="p-4 text-[11px] font-mono bg-[var(--vc-surface-muted)] border border-[var(--vc-border)] rounded-md text-[var(--vc-ink-mono)] overflow-x-auto leading-relaxed">
                  {JSON.stringify(selectedContract.state, null, 2)}
                </pre>
              </div>

              {/* Emitted Contract Event Logs */}
              <div className="p-5 space-y-3">
                <h3 className="text-xs font-semibold text-[var(--vc-ink-secondary)]">
                  Emitted Event Logs ({selectedContract.events.length})
                </h3>
                <div className="divide-y divide-[var(--vc-border)] border border-[var(--vc-border)] rounded-md overflow-hidden">
                  {selectedContract.events.map((ev, idx) => (
                    <div
                      key={`${ev.txHash}-${idx}`}
                      className="p-3 text-xs bg-[var(--vc-surface-muted)]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono font-semibold text-[var(--vc-ink-primary)]">
                          {ev.event}
                        </span>
                        <span className="font-mono text-[11px] text-[var(--vc-ink-muted)]">
                          {new Date(ev.timestamp).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="font-mono text-[11px] text-[var(--vc-ink-mono)] mt-1 break-all">
                        {JSON.stringify(ev.args)}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
