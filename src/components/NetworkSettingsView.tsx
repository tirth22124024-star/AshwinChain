import { useEffect, useState } from 'react';
import {
  Download,
  Edit3,
  FileSpreadsheet,
  Plus,
  Save,
  Server,
  ShieldCheck,
} from 'lucide-react';
import type { AuthStatus, ChainOverview } from '../types/blockchain.ts';
import { blockchainApi } from '../utils/api.ts';
import type { UserThemePreferences } from '../utils/themePreferences.ts';
import { ThemeCustomizerPanel } from './ThemeCustomizerPanel.tsx';

interface NetworkSettingsViewProps {
  overview: ChainOverview;
  authStatus: AuthStatus;
  authToken: string | null;
  themePrefs: UserThemePreferences;
  onThemePrefsChange: (next: UserThemePreferences) => void;
  onOverviewUpdated: (overview: ChainOverview) => void;
  onNavigateSecurity: () => void;
}

export function NetworkSettingsView({
  overview,
  authStatus,
  authToken,
  themePrefs,
  onThemePrefsChange,
  onOverviewUpdated,
  onNavigateSecurity,
}: NetworkSettingsViewProps) {
  const [networkName, setNetworkName] = useState(overview.networkName);
  const [organization, setOrganization] = useState(overview.organization);
  const [tokenSymbol, setTokenSymbol] = useState(overview.tokenSymbol);
  const [blockGasLimit, setBlockGasLimit] = useState(String(overview.blockGasLimit));
  const [savingConfig, setSavingConfig] = useState(false);

  // Add validator form
  const [valName, setValName] = useState('');
  const [valRegion, setValRegion] = useState('ap-south-1');
  const [addingValidator, setAddingValidator] = useState(false);

  // Wallet rename inline editor
  const [editingWalletAddr, setEditingWalletAddr] = useState<string | null>(null);
  const [editingWalletLabel, setEditingWalletLabel] = useState('');
  const [savingWallet, setSavingWallet] = useState(false);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null
  );

  useEffect(() => {
    setNetworkName(overview.networkName);
    setOrganization(overview.organization);
    setTokenSymbol(overview.tokenSymbol);
    setBlockGasLimit(String(overview.blockGasLimit));
  }, [
    overview.networkName,
    overview.organization,
    overview.tokenSymbol,
    overview.blockGasLimit,
  ]);

  const handleSaveNetworkConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSavingConfig(true);
    try {
      const res = await blockchainApi.updateNetworkConfig(
        {
          networkName: networkName.trim(),
          organization: organization.trim(),
          tokenSymbol: tokenSymbol.trim().toUpperCase(),
          blockGasLimit: Number(blockGasLimit),
        },
        authToken
      );
      onOverviewUpdated(res.overview);
      setFeedback({
        type: 'success',
        message: `Updated network identity to "${res.overview.networkName}" (${res.overview.tokenSymbol}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to save network configuration.',
      });
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddValidator = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setAddingValidator(true);
    try {
      const res = await blockchainApi.addValidator(valName.trim(), valRegion.trim(), authToken);
      onOverviewUpdated(res.overview);
      setValName('');
      setFeedback({
        type: 'success',
        message: `Provisioned new PoA validator node "${valName.trim()}" in ${valRegion.trim()} with fresh ECDSA P-256 credentials.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to add validator node.',
      });
    } finally {
      setAddingValidator(false);
    }
  };

  const handleToggleValidator = async (id: string, nextStatus: 'ACTIVE' | 'STANDBY') => {
    setFeedback(null);
    try {
      const res = await blockchainApi.updateValidatorStatus(id, nextStatus, authToken);
      onOverviewUpdated(res.overview);
      setFeedback({
        type: 'success',
        message: `Validator ${id} transitioned to ${nextStatus}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to update validator status.',
      });
    }
  };

  const handleSaveWalletLabel = async (address: string) => {
    if (!editingWalletLabel.trim()) return;
    setSavingWallet(true);
    setFeedback(null);
    try {
      const res = await blockchainApi.updateWalletPermissions(
        address,
        { label: editingWalletLabel.trim() },
        authToken
      );
      onOverviewUpdated(res.overview);
      setEditingWalletAddr(null);
      setFeedback({
        type: 'success',
        message: `Renamed wallet to "${res.wallet.label}".`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to rename wallet.',
      });
    } finally {
      setSavingWallet(false);
    }
  };

  const handleDownloadLedgerJson = () => {
    const payload = JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        network: overview.networkName,
        organization: overview.organization,
        chainId: overview.chainId,
        tokenSymbol: overview.tokenSymbol,
        integrity: overview.integrity,
        validators: overview.validators,
        blocks: overview.latestBlocks.slice().reverse(),
        contracts: overview.contracts,
      },
      null,
      2
    );
    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ashwinchain-audit-snapshot-chain-${overview.chainId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadTransactionsCsv = () => {
    const headers = [
      'Hash',
      'Block',
      'Type',
      'Status',
      'From',
      'To',
      `Amount (${overview.tokenSymbol})`,
      'Nonce',
      'GasUsed',
      'Timestamp',
      'Memo',
    ];
    const escapeCsv = (val: unknown) => {
      const str = String(val ?? '');
      return `"${str.replace(/"/g, '""')}"`;
    };
    const rows = overview.recentTransactions.map((tx) =>
      [
        tx.hash,
        tx.blockIndex ?? 'MEMPOOL',
        tx.type,
        tx.status,
        tx.from,
        tx.to,
        tx.amount,
        tx.nonce,
        tx.gasUsed,
        tx.timestamp,
        tx.memo ?? '',
      ]
        .map(escapeCsv)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ashwinchain-transactions-chain-${overview.chainId}.csv`;
    a.click();
    URL.revokeObjectURL(url);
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

      {/* Customer Personal Display & Font Color Customizer (No Admin Login Needed) */}
      <section className="vc-panel rounded-lg p-6">
        <ThemeCustomizerPanel prefs={themePrefs} onChange={onThemePrefsChange} />
      </section>

      {!authStatus.authenticated && (
        <div className="px-4 py-3 rounded-lg vc-panel text-xs text-[var(--vc-ink-secondary)] flex flex-wrap items-center justify-between gap-3">
          <span>
            Editing network parameters, provisioning validator nodes, and renaming wallets require an authenticated Administrator session.
          </span>
          <button
            type="button"
            onClick={onNavigateSecurity}
            className="px-3.5 py-1.5 font-semibold vc-btn-primary rounded-md whitespace-nowrap shrink-0"
          >
            Sign In as Admin
          </button>
        </div>
      )}

      {/* Row 1: Network Identity Editor & Compliance Audit Exports */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        <section className="xl:col-span-7 vc-panel rounded-lg p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
              Edit Private Blockchain Parameters
            </h2>
            <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
              Customize your consortium branding, native ledger token ticker, and per-block compute ceiling live across all connected sessions.
            </p>
          </div>

          <form onSubmit={handleSaveNetworkConfig} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                  Network Name
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={64}
                  disabled={!authStatus.authenticated}
                  value={networkName}
                  onChange={(e) => setNetworkName(e.target.value)}
                  className="w-full px-3 py-2 text-xs vc-input rounded-md disabled:opacity-55"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                  Consortium / Owner Organization
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={64}
                  disabled={!authStatus.authenticated}
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  className="w-full px-3 py-2 text-xs vc-input rounded-md disabled:opacity-55"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                  Native Asset Symbol (2–8 chars)
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={8}
                  disabled={!authStatus.authenticated}
                  value={tokenSymbol}
                  onChange={(e) => setTokenSymbol(e.target.value.toUpperCase())}
                  className="w-full px-3 py-2 text-xs font-mono vc-input rounded-md disabled:opacity-55"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--vc-ink-secondary)] mb-1.5">
                  Block Gas Limit
                </label>
                <input
                  type="number"
                  required
                  min={1000000}
                  max={100000000}
                  step={500000}
                  disabled={!authStatus.authenticated}
                  value={blockGasLimit}
                  onChange={(e) => setBlockGasLimit(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-mono tabular-nums vc-input rounded-md disabled:opacity-55"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[var(--vc-border)]">
              <span className="text-xs font-mono text-[var(--vc-ink-muted)]">
                Immutable Chain ID: {overview.chainId} · {overview.policy.consensusMode}
              </span>
              <button
                type="submit"
                disabled={!authStatus.authenticated || savingConfig}
                className="px-4 py-2 text-xs font-semibold vc-btn-primary disabled:opacity-45 rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                {savingConfig ? 'Saving...' : 'Save Network Settings'}
              </button>
            </div>
          </form>
        </section>

        <section className="xl:col-span-5 vc-panel rounded-lg p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
              Customer Audit & Compliance Exports
            </h2>
            <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
              Download verifiable cryptographic proof snapshots and accounting CSV reports for external stakeholders.
            </p>
          </div>

          <div className="space-y-3">
            <button
              type="button"
              onClick={handleDownloadLedgerJson}
              className="w-full p-4 rounded-md bg-[var(--vc-surface-muted)] border border-[var(--vc-border)] hover:border-[var(--vc-border-strong)] transition-colors flex items-center justify-between gap-4 text-left"
            >
              <div>
                <div className="text-xs font-semibold text-[var(--vc-ink-primary)]">
                  Download Full Cryptographic Ledger (JSON)
                </div>
                <div className="text-[11px] text-[var(--vc-ink-muted)] mt-0.5">
                  Includes all {overview.latestBlocks.length} blocks, Merkle roots, ECDSA validator seals, and contract states.
                </div>
              </div>
              <Download className="w-4 h-4 text-[var(--vc-accent)] shrink-0" />
            </button>

            <button
              type="button"
              onClick={handleDownloadTransactionsCsv}
              className="w-full p-4 rounded-md bg-[var(--vc-surface-muted)] border border-[var(--vc-border)] hover:border-[var(--vc-border-strong)] transition-colors flex items-center justify-between gap-4 text-left"
            >
              <div>
                <div className="text-xs font-semibold text-[var(--vc-ink-primary)]">
                  Export Transaction Ledger (CSV Spreadsheet)
                </div>
                <div className="text-[11px] text-[var(--vc-ink-muted)] mt-0.5">
                  {overview.recentTransactions.length} transactions formatted for Excel, accounting, and compliance review.
                </div>
              </div>
              <FileSpreadsheet className="w-4 h-4 text-[var(--vc-accent)] shrink-0" />
            </button>
          </div>

          <div className="pt-3 border-t border-[var(--vc-border)] text-xs text-[var(--vc-ink-secondary)] flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            <span>
              Total Circulating Supply:{' '}
              <strong className="font-mono tabular-nums text-[var(--vc-ink-primary)]">
                {overview.totalSupply.toLocaleString()} {overview.tokenSymbol}
              </strong>
            </span>
          </div>
        </section>
      </div>

      {/* Row 2: Provision & Manage PoA Validator Nodes */}
      <section className="vc-panel rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[var(--vc-border)] flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--vc-ink-primary)] flex items-center gap-2">
              <Server className="w-4 h-4 text-[var(--vc-accent)]" />
              Proof-of-Authority Validator Nodes ({overview.validators.length})
            </h2>
            <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
              Add new sealing nodes or rotate validators between Active and Standby without halting the ledger.
            </p>
          </div>

          <form onSubmit={handleAddValidator} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              required
              minLength={3}
              maxLength={40}
              disabled={!authStatus.authenticated}
              value={valName}
              onChange={(e) => setValName(e.target.value)}
              placeholder="New validator name (e.g., Mumbai Node)"
              className="w-52 px-3 py-2 text-xs vc-input rounded-md disabled:opacity-55"
            />
            <select
              disabled={!authStatus.authenticated}
              value={valRegion}
              onChange={(e) => setValRegion(e.target.value)}
              className="px-3 py-2 text-xs vc-input rounded-md disabled:opacity-55"
            >
              <option value="ap-south-1">ap-south-1 (Mumbai)</option>
              <option value="eu-central-1">eu-central-1 (Frankfurt)</option>
              <option value="us-east-1">us-east-1 (Virginia)</option>
              <option value="ap-southeast-1">ap-southeast-1 (Singapore)</option>
              <option value="eu-west-2">eu-west-2 (London)</option>
            </select>
            <button
              type="submit"
              disabled={!authStatus.authenticated || addingValidator}
              className="px-3.5 py-2 text-xs font-semibold vc-btn-primary disabled:opacity-45 rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              {addingValidator ? 'Provisioning...' : 'Add Validator'}
            </button>
          </form>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-muted)] font-medium">
                <th className="py-2.5 px-4">Validator Node</th>
                <th className="py-2.5 px-4">Region</th>
                <th className="py-2.5 px-4">Signing Address</th>
                <th className="py-2.5 px-4 text-right">Blocks Sealed</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--vc-border)]">
              {overview.validators.map((v) => (
                <tr key={v.id} className="hover:bg-[var(--vc-surface-hover)]/60">
                  <td className="py-3 px-4">
                    <div className="font-medium text-[var(--vc-ink-primary)]">{v.name}</div>
                    <div className="font-mono text-[11px] text-[var(--vc-ink-muted)]">{v.id}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-[var(--vc-ink-secondary)]">{v.region}</td>
                  <td className="py-3 px-4 font-mono text-[11px] text-[var(--vc-ink-mono)]">
                    {v.address.slice(0, 14)}...{v.address.slice(-6)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--vc-ink-primary)]">
                    {v.blocksSealed}
                  </td>
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={
                        v.status === 'ACTIVE'
                          ? 'text-emerald-700 dark:text-emerald-400 font-medium'
                          : 'text-amber-700 dark:text-amber-400 font-medium'
                      }
                    >
                      {v.status === 'ACTIVE' ? 'Active Sealer' : 'Standby'}
                    </span>
                  </td>
                  <td className="py-3 px-4 text-right whitespace-nowrap">
                    <button
                      type="button"
                      disabled={!authStatus.authenticated}
                      onClick={() =>
                        handleToggleValidator(v.id, v.status === 'ACTIVE' ? 'STANDBY' : 'ACTIVE')
                      }
                      className="px-3 py-1.5 text-xs font-medium vc-btn-secondary rounded disabled:opacity-40"
                    >
                      {v.status === 'ACTIVE' ? 'Set Standby' : 'Activate'}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Row 3: Wallet Directory Label Editor */}
      <section className="vc-panel rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[var(--vc-border)]">
          <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
            Customize Ledger Wallet Labels
          </h2>
          <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
            Assign human-readable customer or department names to on-chain wallet addresses for clear auditing.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-[var(--vc-ink-muted)] font-medium">
                <th className="py-2.5 px-4">Display Label</th>
                <th className="py-2.5 px-4">Address</th>
                <th className="py-2.5 px-4">Role</th>
                <th className="py-2.5 px-4 text-right">Edit</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--vc-border)]">
              {overview.wallets.map((w) => {
                const isEditing = editingWalletAddr === w.address;
                return (
                  <tr key={w.address} className="hover:bg-[var(--vc-surface-hover)]/60">
                    <td className="py-3 px-4">
                      {isEditing ? (
                        <input
                          type="text"
                          value={editingWalletLabel}
                          onChange={(e) => setEditingWalletLabel(e.target.value)}
                          maxLength={48}
                          className="w-64 px-2.5 py-1 text-xs vc-input rounded"
                        />
                      ) : (
                        <span className="font-medium text-[var(--vc-ink-primary)]">{w.label}</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-[11px] text-[var(--vc-ink-mono)]">
                      {w.address}
                    </td>
                    <td className="py-3 px-4 text-[var(--vc-ink-secondary)]">{w.role}</td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      {isEditing ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={savingWallet}
                            onClick={() => handleSaveWalletLabel(w.address)}
                            className="px-2.5 py-1 text-xs font-semibold vc-btn-primary rounded"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingWalletAddr(null)}
                            className="px-2.5 py-1 text-xs font-medium vc-btn-secondary rounded"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={!authStatus.authenticated}
                          onClick={() => {
                            setEditingWalletAddr(w.address);
                            setEditingWalletLabel(w.label);
                          }}
                          className="px-2.5 py-1 text-xs font-medium vc-btn-secondary rounded disabled:opacity-40 inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3 h-3" />
                          Rename
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
