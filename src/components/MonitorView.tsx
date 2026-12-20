import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronRight,
  Clock,
  FileCode2,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Block, ChainOverview, SignedTransaction } from '../types/blockchain.ts';
import { blockchainApi } from '../utils/api.ts';

interface MonitorViewProps {
  overview: ChainOverview;
  wsConnected: boolean;
  onNavigate: (
    tab: 'monitor' | 'explorer' | 'wallets' | 'contracts' | 'security' | 'network' | 'blueprint'
  ) => void;
}

type TxFilter = 'ALL' | 'CONFIRMED' | 'PENDING' | 'CONTRACTS' | 'TRANSFERS';

function shortHash(hash: string, lead = 10, tail = 6): string {
  if (!hash || hash.length <= lead + tail + 3) return hash;
  return `${hash.slice(0, lead)}...${hash.slice(-tail)}`;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function MonitorView({ overview, wsConnected, onNavigate }: MonitorViewProps) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<TxFilter>('ALL');
  const [selectedTx, setSelectedTx] = useState<SignedTransaction | null>(null);
  const [selectedBlock, setSelectedBlock] = useState<Block | null>(null);
  const [merkleProof, setMerkleProof] = useState<{
    loading: boolean;
    found?: boolean;
    blockIndex?: number;
    merkleRoot?: string;
    proof?: Array<{ sibling: string; position: 'left' | 'right' }>;
    verified?: boolean;
    error?: string;
  } | null>(null);

  const walletLabels = useMemo(() => {
    const map = new Map<string, string>();
    for (const w of overview.wallets) {
      map.set(w.address.toLowerCase(), w.label);
    }
    return map;
  }, [overview.wallets]);

  const filteredTransactions = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overview.recentTransactions.filter((tx) => {
      if (filter === 'CONFIRMED' && tx.status !== 'CONFIRMED') return false;
      if (filter === 'PENDING' && tx.status !== 'PENDING') return false;
      if (filter === 'CONTRACTS' && tx.type !== 'CONTRACT_DEPLOY' && tx.type !== 'CONTRACT_CALL') {
        return false;
      }
      if (filter === 'TRANSFERS' && tx.type !== 'TRANSFER' && tx.type !== 'FAUCET_MINT') {
        return false;
      }
      if (!q) return true;
      return (
        tx.hash.toLowerCase().includes(q) ||
        tx.from.toLowerCase().includes(q) ||
        tx.to.toLowerCase().includes(q) ||
        (tx.memo ?? '').toLowerCase().includes(q) ||
        (tx.method ?? '').toLowerCase().includes(q) ||
        (walletLabels.get(tx.from.toLowerCase()) ?? '').toLowerCase().includes(q)
      );
    });
  }, [overview.recentTransactions, filter, search, walletLabels]);

  const blockCadence = useMemo(() => {
    const chronological = overview.latestBlocks.slice(0, 8).reverse();
    const maxGas = Math.max(1, ...chronological.map((b) => b.gasUsed));
    return chronological.map((b) => ({
      index: b.index,
      txCount: b.transactions.length,
      gasUsed: b.gasUsed,
      pct: Math.max(12, Math.round((b.gasUsed / maxGas) * 100)),
    }));
  }, [overview.latestBlocks]);

  const handleInspectTx = async (tx: SignedTransaction) => {
    setSelectedBlock(null);
    setSelectedTx(tx);
    if (tx.status === 'CONFIRMED') {
      setMerkleProof({ loading: true });
      try {
        const proofRes = await blockchainApi.getMerkleProof(tx.hash);
        setMerkleProof({ loading: false, ...proofRes });
      } catch (err) {
        setMerkleProof({
          loading: false,
          error: err instanceof Error ? err.message : 'Unable to fetch Merkle proof.',
        });
      }
    } else {
      setMerkleProof(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Consortium Overview Strip */}
      <div className="flex flex-wrap items-end justify-between gap-4 pb-2 border-b border-[var(--vc-border)]">
        <div>
          <h2 className="font-display text-xl font-bold tracking-tight text-[var(--vc-ink-primary)]">
            {overview.networkName}
          </h2>
          <p className="text-xs text-[var(--vc-ink-muted)] mt-1">
            {overview.organization} · Chain ID{' '}
            <span className="font-mono tabular-nums text-[var(--vc-ink-secondary)]">
              {overview.chainId}
            </span>{' '}
            · Native Asset{' '}
            <span className="font-mono text-[var(--vc-ink-mono)]">{overview.tokenSymbol}</span> ·
            Gas Cap{' '}
            <span className="font-mono tabular-nums text-[var(--vc-ink-secondary)]">
              {overview.blockGasLimit.toLocaleString()}
            </span>
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span
            className={`inline-flex items-center gap-1.5 font-medium ${
              wsConnected
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            <span
              className={`w-2 h-2 rounded-full ${
                wsConnected ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
              aria-hidden="true"
            />
            {wsConnected ? 'Live WebSocket Stream' : 'Reconnecting Stream'}
          </span>
        </div>
      </div>

      {/* Primary Metric Strip — Flat steel-slate surface, crisp tabular numerals, hairline dividers */}
      <section className="vc-panel rounded-lg grid grid-cols-2 lg:grid-cols-5 divide-y lg:divide-y-0 lg:divide-x divide-[var(--vc-border)]">
        <div className="p-5">
          <p className="text-xs font-medium text-[var(--vc-ink-muted)]">Block Height</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[var(--vc-ink-primary)]">
            #{overview.blockHeight}
          </p>
          <p className="mt-1 text-xs text-[var(--vc-ink-secondary)]">
            Chain ID {overview.chainId} · {overview.policy.consensusMode}
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[var(--vc-ink-muted)]">Transactions</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[var(--vc-ink-primary)]">
            {overview.totalTransactions}
          </p>
          <p className="mt-1 text-xs text-[var(--vc-ink-secondary)] tabular-nums">
            {overview.pendingTransactions} pending in mempool
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[var(--vc-ink-muted)]">Smart Contracts</p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[var(--vc-ink-primary)]">
            {overview.deployedContracts}
          </p>
          <p className="mt-1 text-xs text-[var(--vc-ink-secondary)] tabular-nums">
            {overview.activeValidators} active PoA validators
          </p>
        </div>

        <div className="p-5">
          <p className="text-xs font-medium text-[var(--vc-ink-muted)]">Ledger Integrity</p>
          <div className="mt-1.5 flex items-center gap-2">
            {overview.integrity.valid ? (
              <ShieldCheck className="w-5 h-5 text-emerald-500 dark:text-emerald-400 shrink-0" />
            ) : (
              <ShieldAlert className="w-5 h-5 text-red-500 dark:text-red-400 shrink-0" />
            )}
            <span
              className={`text-lg font-semibold ${
                overview.integrity.valid
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-red-700 dark:text-red-400'
              }`}
            >
              {overview.integrity.valid ? 'Verified' : 'Tamper Alert'}
            </span>
          </div>
          <p className="mt-1 text-xs text-[var(--vc-ink-secondary)] tabular-nums">
            {overview.integrity.checkedSignatures} ECDSA sigs · {overview.integrity.checkedMerkleRoots} roots
          </p>
        </div>

        <div className="p-5 col-span-2 lg:col-span-1">
          <p className="text-xs font-medium text-[var(--vc-ink-muted)]">
            Blocked Access Attempts
          </p>
          <p className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[var(--vc-ink-primary)]">
            {overview.blockedAttempts}
          </p>
          <p className="mt-1 text-xs text-[var(--vc-ink-secondary)]">
            Feed: {wsConnected ? 'WebSocket live' : 'Reconnecting'}
          </p>
        </div>
      </section>

      {/* Main Split: Real-Time Transaction Ledger (left 7 cols) & Sealed Blocks + Validators (right 5 cols) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Real-Time Transaction Feed */}
        <section className="xl:col-span-7 vc-panel rounded-lg overflow-hidden">
          <div className="p-5 border-b border-[var(--vc-border)] space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
                  Real-Time Transaction Stream
                </h2>
                <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
                  Select any ledger entry to inspect its ECDSA signature and SHA-256 Merkle inclusion proof.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('explorer')}
                  className="px-3 py-2 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0"
                >
                  How It Works
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('wallets')}
                  className="px-3.5 py-2 text-xs font-semibold vc-btn-primary rounded-md whitespace-nowrap shrink-0"
                >
                  New Signed Transaction
                </button>
              </div>
            </div>

            {/* Search & Segmented Filter */}
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[var(--vc-ink-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search hash, address, label, or method..."
                  className="w-full pl-9 pr-3 py-2 text-xs vc-input rounded-md"
                />
              </div>

              <div className="flex items-center gap-1 p-1 bg-[var(--vc-surface-muted)] rounded-md border border-[var(--vc-border)] overflow-x-auto">
                {(
                  [
                    ['ALL', 'All'],
                    ['CONFIRMED', 'Confirmed'],
                    ['PENDING', 'Pending'],
                    ['CONTRACTS', 'Contracts'],
                    ['TRANSFERS', 'Transfers'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    className={`px-2.5 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 ${
                      filter === key
                        ? 'bg-[var(--vc-surface-hover)] text-[var(--vc-ink-primary)] border border-[var(--vc-border-strong)]'
                        : 'text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)] border border-transparent'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {filteredTransactions.length === 0 ? (
            <div className="p-10 text-center">
              <p className="text-sm font-medium text-[var(--vc-ink-primary)]">
                No matching transactions found
              </p>
              <p className="text-xs text-[var(--vc-ink-muted)] mt-1">
                Clear filters or sign a new transaction from the Wallets view.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[var(--vc-border)] bg-[var(--vc-surface-muted)] text-xs font-medium text-[var(--vc-ink-muted)]">
                    <th className="py-2.5 px-4">Transaction / Type</th>
                    <th className="py-2.5 px-4">From / To</th>
                    <th className="py-2.5 px-4 text-right">Amount</th>
                    <th className="py-2.5 px-4">Status</th>
                    <th className="py-2.5 px-4 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--vc-border)] text-xs">
                  {filteredTransactions.map((tx) => {
                    const isSelected = selectedTx?.hash === tx.hash;
                    return (
                      <tr
                        key={tx.hash}
                        onClick={() => handleInspectTx(tx)}
                        className={`cursor-pointer transition-colors ${
                          isSelected
                            ? 'bg-[var(--vc-surface-hover)]'
                            : 'hover:bg-[var(--vc-surface-hover)]/60'
                        }`}
                      >
                        <td className="py-3 px-4">
                          <div className="font-mono text-[var(--vc-ink-mono)] font-medium">
                            {shortHash(tx.hash, 12, 6)}
                          </div>
                          <div className="text-[var(--vc-ink-secondary)] mt-0.5">
                            {tx.type === 'CONTRACT_DEPLOY'
                              ? `Deploy ${tx.contractTemplate}`
                              : tx.type === 'CONTRACT_CALL'
                                ? `Call ${tx.method}()`
                                : tx.type === 'FAUCET_MINT'
                                  ? 'Treasury Allocation'
                                  : 'Value Transfer'}
                            {tx.blockIndex !== undefined ? ` · Block #${tx.blockIndex}` : ' · Mempool'}
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          <div className="text-[var(--vc-ink-primary)] truncate max-w-[190px]">
                            {walletLabels.get(tx.from.toLowerCase()) ?? shortHash(tx.from, 8, 4)}
                          </div>
                          <div className="text-[var(--vc-ink-muted)] font-mono truncate max-w-[190px] mt-0.5">
                            to {walletLabels.get(tx.to.toLowerCase()) ?? shortHash(tx.to, 8, 4)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--vc-ink-primary)] whitespace-nowrap">
                          {tx.amount > 0
                            ? `${tx.amount.toLocaleString()} ${overview.tokenSymbol}`
                            : `0 ${overview.tokenSymbol}`}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          {tx.status === 'CONFIRMED' && (
                            <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Confirmed
                            </span>
                          )}
                          {tx.status === 'PENDING' && (
                            <span className="inline-flex items-center gap-1.5 text-amber-700 dark:text-amber-400 font-medium">
                              <Clock className="w-3.5 h-3.5" />
                              Pending
                            </span>
                          )}
                          {tx.status === 'REJECTED' && (
                            <span className="inline-flex items-center gap-1.5 text-red-700 dark:text-red-400 font-medium">
                              <ShieldAlert className="w-3.5 h-3.5" />
                              Rejected
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-mono tabular-nums text-[var(--vc-ink-muted)] whitespace-nowrap">
                          {formatTime(tx.timestamp)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Column: Proof Inspector, Block Cadence, Sealed Blocks & Validator Quorum */}
        <div className="xl:col-span-5 space-y-8">
          {/* Inspector Panel when a Tx is selected */}
          {selectedTx && (
            <section className="vc-panel rounded-lg p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--vc-ink-primary)]">
                    Cryptographic Transaction Proof
                  </h3>
                  <p className="text-xs font-mono text-[var(--vc-ink-mono)] mt-0.5 break-all">
                    {selectedTx.hash}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedTx(null)}
                  aria-label="Close transaction inspector"
                  className="p-1.5 text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)] rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <dl className="grid grid-cols-2 gap-3 text-xs border-t border-[var(--vc-border)] pt-4">
                <div>
                  <dt className="text-[var(--vc-ink-muted)]">Nonce (Anti-Replay)</dt>
                  <dd className="font-mono tabular-nums text-[var(--vc-ink-primary)] mt-0.5">
                    #{selectedTx.nonce}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--vc-ink-muted)]">Compute Gas Used</dt>
                  <dd className="font-mono tabular-nums text-[var(--vc-ink-primary)] mt-0.5">
                    {selectedTx.gasUsed.toLocaleString()} gas
                  </dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[var(--vc-ink-muted)]">ECDSA P-256 Signature</dt>
                  <dd className="font-mono text-[11px] text-[var(--vc-ink-mono)] mt-1 break-all bg-[var(--vc-surface-muted)] p-2.5 rounded border border-[var(--vc-border)]">
                    {selectedTx.signature}
                  </dd>
                </div>
                {selectedTx.memo && (
                  <div className="col-span-2">
                    <dt className="text-[var(--vc-ink-muted)]">Memo</dt>
                    <dd className="text-[var(--vc-ink-primary)] mt-0.5">{selectedTx.memo}</dd>
                  </div>
                )}
                {selectedTx.error && (
                  <div className="col-span-2">
                    <dt className="text-red-500 dark:text-red-400 font-medium">Execution Revert</dt>
                    <dd className="text-red-600 dark:text-red-300 mt-0.5">{selectedTx.error}</dd>
                  </div>
                )}
              </dl>

              {merkleProof && (
                <div className="border-t border-[var(--vc-border)] pt-4 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-[var(--vc-ink-primary)]">
                      Merkle Inclusion Proof
                    </span>
                    {merkleProof.loading ? (
                      <span className="text-[var(--vc-ink-muted)]">Computing...</span>
                    ) : merkleProof.verified ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        Root Match Verified
                      </span>
                    ) : (
                      <span className="text-red-600 dark:text-red-400 font-medium">Unverified</span>
                    )}
                  </div>
                  {merkleProof.merkleRoot && (
                    <p className="font-mono text-[11px] text-[var(--vc-ink-secondary)] break-all">
                      Block #{merkleProof.blockIndex} Root: {merkleProof.merkleRoot}
                    </p>
                  )}
                  {merkleProof.proof && merkleProof.proof.length > 0 && (
                    <div className="space-y-1">
                      {merkleProof.proof.map((step, i) => (
                        <div
                          key={`${step.sibling}-${i}`}
                          className="font-mono text-[11px] text-[var(--vc-ink-muted)] flex items-center justify-between gap-2"
                        >
                          <span>
                            Level {i + 1} ({step.position})
                          </span>
                          <span className="truncate max-w-[240px] text-[var(--vc-ink-mono)]">
                            {step.sibling}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )}

          {selectedBlock && (
            <section className="vc-panel rounded-lg p-5 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--vc-ink-primary)]">
                    Block #{selectedBlock.index} Header
                  </h3>
                  <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
                    Sealed by {selectedBlock.validatorId} · {formatTime(selectedBlock.timestamp)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedBlock(null)}
                  aria-label="Close block inspector"
                  className="p-1.5 text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)] rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <dl className="space-y-2.5 text-xs border-t border-[var(--vc-border)] pt-3">
                <div>
                  <dt className="text-[var(--vc-ink-muted)]">Block SHA-256 Hash</dt>
                  <dd className="font-mono text-[11px] text-[var(--vc-ink-mono)] break-all mt-0.5">
                    {selectedBlock.hash}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--vc-ink-muted)]">Previous Hash</dt>
                  <dd className="font-mono text-[11px] text-[var(--vc-ink-secondary)] break-all mt-0.5">
                    {selectedBlock.previousHash}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--vc-ink-muted)]">Merkle Root</dt>
                  <dd className="font-mono text-[11px] text-[var(--vc-ink-secondary)] break-all mt-0.5">
                    {selectedBlock.merkleRoot}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--vc-ink-muted)]">Validator ECDSA Seal</dt>
                  <dd className="font-mono text-[11px] text-[var(--vc-ink-secondary)] break-all mt-0.5">
                    {selectedBlock.validatorSignature}
                  </dd>
                </div>
              </dl>
            </section>
          )}

          {/* Block Compute & Recent Sealed Blocks */}
          <section className="vc-panel rounded-lg overflow-hidden">
            <div className="p-5 border-b border-[var(--vc-border)] flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
                  Sealed Blocks
                </h2>
                <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
                  Proof-of-Authority round-robin validator finality
                </p>
              </div>
              <span className="text-xs font-mono tabular-nums text-[var(--vc-ink-muted)]">
                {overview.latestBlocks.length} blocks
              </span>
            </div>

            {/* Compact Real Block Gas Utilization Bars */}
            {blockCadence.length > 0 && (
              <div className="px-5 py-3.5 bg-[var(--vc-surface-muted)] border-b border-[var(--vc-border)]">
                <div className="flex items-center justify-between text-[11px] text-[var(--vc-ink-muted)] mb-2">
                  <span>Recent Block Compute Load</span>
                  <span className="font-mono tabular-nums">
                    Latest: {blockCadence[blockCadence.length - 1].gasUsed.toLocaleString()} gas
                  </span>
                </div>
                <div className="flex items-end gap-2 h-11">
                  {blockCadence.map((b) => (
                    <div
                      key={b.index}
                      className="flex-1 flex flex-col items-center gap-1"
                      title={`Block #${b.index}: ${b.txCount} tx, ${b.gasUsed.toLocaleString()} gas`}
                    >
                      <div className="w-full h-7 flex items-end">
                        <div
                          className="w-full rounded-xs bg-[var(--vc-accent)]/80"
                          style={{ height: `${b.pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-mono tabular-nums text-[var(--vc-ink-muted)]">
                        #{b.index}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="divide-y divide-[var(--vc-border)]">
              {overview.latestBlocks.slice(0, 7).map((block) => (
                <button
                  key={block.hash}
                  type="button"
                  onClick={() => {
                    setSelectedTx(null);
                    setSelectedBlock(block);
                  }}
                  className="w-full text-left px-5 py-3.5 hover:bg-[var(--vc-surface-hover)]/60 transition-colors flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-mono font-semibold tabular-nums text-[var(--vc-ink-primary)]">
                        Block #{block.index}
                      </span>
                      <span className="text-[var(--vc-ink-muted)]" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-[var(--vc-ink-secondary)] truncate">
                        {block.validatorId}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-[var(--vc-ink-mono)] mt-0.5 truncate">
                      {shortHash(block.hash, 18, 10)}
                    </p>
                  </div>
                  <div className="text-right shrink-0 flex items-center gap-3">
                    <div className="text-xs">
                      <div className="font-mono tabular-nums text-[var(--vc-ink-primary)]">
                        {block.transactions.length} tx
                      </div>
                      <div className="font-mono tabular-nums text-[11px] text-[var(--vc-ink-muted)]">
                        {formatTime(block.timestamp)}
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[var(--vc-ink-muted)]" />
                  </div>
                </button>
              ))}
            </div>
          </section>

          {/* Validator Quorum & Blueprint Shortcut */}
          <section className="vc-panel rounded-lg overflow-hidden">
            <div className="p-5 border-b border-[var(--vc-border)] flex items-center justify-between">
              <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
                Validator Quorum
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('network')}
                className="text-xs font-medium text-[var(--vc-accent)] hover:underline whitespace-nowrap shrink-0"
              >
                Manage Validators
              </button>
            </div>
            <div className="divide-y divide-[var(--vc-border)] text-xs">
              {overview.validators.map((val) => (
                <div
                  key={val.id}
                  className="px-5 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-medium text-[var(--vc-ink-primary)]">
                      {val.name}{' '}
                      <span className="text-[var(--vc-ink-muted)] font-normal">
                        · {val.region}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-[var(--vc-ink-mono)] mt-0.5">
                      {shortHash(val.address, 14, 6)}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-emerald-700 dark:text-emerald-400 font-medium">
                      {val.status === 'ACTIVE' ? 'Active' : 'Standby'}
                    </div>
                    <div className="font-mono tabular-nums text-[var(--vc-ink-muted)]">
                      {val.blocksSealed} sealed
                    </div>
                  </div>
                </div>
              ))}
            </div>
            <div className="px-5 py-3.5 bg-[var(--vc-surface-muted)] border-t border-[var(--vc-border)] flex items-center justify-between gap-3 text-xs">
              <span className="text-[var(--vc-ink-secondary)] flex items-center gap-1.5">
                <Lock className="w-3.5 h-3.5 text-[var(--vc-ink-muted)]" />
                Production Besu & Solidity source
              </span>
              <button
                type="button"
                onClick={() => onNavigate('blueprint')}
                className="font-medium text-[var(--vc-accent)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <FileCode2 className="w-3.5 h-3.5" />
                Open Build Guide
              </button>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
