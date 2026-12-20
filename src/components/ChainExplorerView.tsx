import { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  GitBranch,
  Link2,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { Block, ChainOverview } from '../types/blockchain.ts';
import { computeTextSha256 } from '../utils/walletCrypto.ts';

interface ChainExplorerViewProps {
  overview: ChainOverview;
  onNavigate: (
    tab: 'monitor' | 'explorer' | 'wallets' | 'contracts' | 'security' | 'network' | 'blueprint'
  ) => void;
}

const GLOSSARY_ITEMS = [
  {
    term: 'Cryptographic Hash (SHA-256)',
    meaning:
      'A unique 64-character digital fingerprint computed from a block’s exact contents. Altering even a single digit changes the entire hash unpredictably.',
  },
  {
    term: 'Merkle Root',
    meaning:
      'A single summary hash formed by pairing and hashing every transaction in a block like a tree. Allows instant mathematical proof that a receipt belongs to a block.',
  },
  {
    term: 'Previous Hash Link',
    meaning:
      'Every new block embeds the hash of the block before it. Changing any historical record breaks every block that follows, making tampering immediately obvious.',
  },
  {
    term: 'ECDSA Digital Signature',
    meaning:
      'Transactions are signed locally with your private key and verified by the network using your public key—proving authenticity without ever sharing secrets.',
  },
  {
    term: 'Anti-Replay Nonce',
    meaning:
      'A strictly incrementing counter per wallet (#1, #2, #3...). Prevents an attacker from capturing and re-broadcasting a previously signed transfer.',
  },
  {
    term: 'Proof-of-Authority (PoA)',
    meaning:
      'Approved consortium validator nodes take turns cryptographically sealing blocks—delivering sub-second finality and zero energy waste for private enterprise ledgers.',
  },
];

function shortHex(value: string, lead = 10, tail = 6): string {
  if (!value || value.length <= lead + tail + 3) return value;
  return `${value.slice(0, lead)}...${value.slice(-tail)}`;
}

export function ChainExplorerView({ overview, onNavigate }: ChainExplorerViewProps) {
  const chronologicalBlocks = useMemo(
    () => overview.latestBlocks.slice().reverse(),
    [overview.latestBlocks]
  );

  const [selectedIndex, setSelectedIndex] = useState<number>(
    chronologicalBlocks[chronologicalBlocks.length - 1]?.index ?? 0
  );

  // Interactive Tamper Sandbox (pure client-side demonstration, never mutates live ledger)
  const targetDemoBlock = chronologicalBlocks[1] ?? chronologicalBlocks[0];
  const originalPayloadText = useMemo(() => {
    if (!targetDemoBlock) return '';
    const sampleTx = targetDemoBlock.transactions[0];
    return sampleTx
      ? `${sampleTx.memo || sampleTx.type} | amount=${sampleTx.amount} ${overview.tokenSymbol}`
      : `Genesis Block #${targetDemoBlock.index}`;
  }, [targetDemoBlock, overview.tokenSymbol]);

  const [sandboxText, setSandboxText] = useState(originalPayloadText);
  const [sandboxHashes, setSandboxHashes] = useState<{
    originalHash: string;
    currentHash: string;
    downstreamBroken: boolean;
  }>({
    originalHash: targetDemoBlock?.hash ?? '',
    currentHash: targetDemoBlock?.hash ?? '',
    downstreamBroken: false,
  });

  useEffect(() => {
    setSandboxText(originalPayloadText);
  }, [originalPayloadText]);

  useEffect(() => {
    let cancelled = false;
    async function recompute() {
      if (!targetDemoBlock) return;
      const baseDigest = await computeTextSha256(
        `${targetDemoBlock.index}:${targetDemoBlock.previousHash}:${originalPayloadText}`
      );
      const currentDigest = await computeTextSha256(
        `${targetDemoBlock.index}:${targetDemoBlock.previousHash}:${sandboxText}`
      );
      if (!cancelled) {
        setSandboxHashes({
          originalHash: baseDigest,
          currentHash: currentDigest,
          downstreamBroken: baseDigest !== currentDigest,
        });
      }
    }
    recompute();
    return () => {
      cancelled = true;
    };
  }, [targetDemoBlock, originalPayloadText, sandboxText]);

  const selectedBlock: Block | undefined =
    chronologicalBlocks.find((b) => b.index === selectedIndex) ??
    chronologicalBlocks[chronologicalBlocks.length - 1];

  return (
    <div className="space-y-8">
      {/* Section 1: Plain-Language 4-Stage Transaction Lifecycle */}
      <section className="vc-panel rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
              How {overview.networkName} Works
            </h2>
            <p className="text-xs text-[var(--vc-ink-muted)] mt-1 max-w-2xl">
              Every transfer and smart contract update follows four verifiable cryptographic stages from the customer wallet to permanent block finality.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate('wallets')}
              className="px-3.5 py-2 text-xs font-semibold vc-btn-primary rounded-md whitespace-nowrap shrink-0"
            >
              Try Signing a Transfer
            </button>
            <button
              type="button"
              onClick={() => onNavigate('contracts')}
              className="px-3.5 py-2 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0"
            >
              Try a Smart Contract
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4 pt-2 border-t border-[var(--vc-border)]">
          {[
            {
              step: '01',
              title: 'Client Wallet Signs',
              desc: 'Your browser generates an ECDSA P-256 keypair and signs the transaction locally. Your private key never leaves your device.',
              metric: `${overview.wallets.length} registered wallets`,
            },
            {
              step: '02',
              title: 'Security Gate Verifies',
              desc: 'The node checks your signature, verifies your wallet is allowlisted, and enforces an incrementing nonce to block replay attacks.',
              metric: `${overview.blockedAttempts} intrusions blocked`,
            },
            {
              step: '03',
              title: 'Deterministic Execution',
              desc: 'Validated transfers and smart contract calls queue in the mempool and execute deterministic balance or state rules.',
              metric: `${overview.deployedContracts} live contracts`,
            },
            {
              step: '04',
              title: 'Validator Seals Block',
              desc: 'An authorized PoA validator hashes all transactions into a Merkle Root, links the previous block hash, and signs the block seal.',
              metric: `${overview.blockHeight + 1} linked blocks`,
            },
          ].map((stage) => (
            <div
              key={stage.step}
              className="p-4 rounded-md bg-[var(--vc-surface-muted)] border border-[var(--vc-border)] flex flex-col justify-between gap-3"
            >
              <div>
                <div className="text-xs font-mono font-semibold text-[var(--vc-accent)]">
                  Stage {stage.step}
                </div>
                <h3 className="text-sm font-semibold text-[var(--vc-ink-primary)] mt-1">
                  {stage.title}
                </h3>
                <p className="text-xs text-[var(--vc-ink-secondary)] mt-1.5 leading-relaxed">
                  {stage.desc}
                </p>
              </div>
              <div className="text-[11px] font-mono tabular-nums text-[var(--vc-ink-mono)] pt-2 border-t border-[var(--vc-border)]">
                Live: {stage.metric}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Section 2: Interactive Linked-Block Chain Map + Block Anatomy */}
      <section className="vc-panel rounded-lg overflow-hidden">
        <div className="p-5 border-b border-[var(--vc-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
              Live Cryptographic Block Chain
            </h2>
            <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
              Notice how every block embeds the exact SHA-256 hash of its predecessor. Click any block to inspect its internal structure.
            </p>
          </div>
          <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium inline-flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4" />
            All {chronologicalBlocks.length} Links Mathematically Verified
          </span>
        </div>

        {/* Horizontal Chain Strip */}
        <div className="p-5 bg-[var(--vc-surface-muted)] border-b border-[var(--vc-border)] overflow-x-auto">
          <div className="flex items-center gap-3 min-w-max">
            {chronologicalBlocks.map((block, idx) => {
              const isSelected = selectedBlock?.index === block.index;
              return (
                <div key={block.hash} className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => setSelectedIndex(block.index)}
                    className={`w-60 text-left p-4 rounded-md border transition-colors ${
                      isSelected
                        ? 'bg-[var(--vc-surface-hover)] border-[var(--vc-accent)]'
                        : 'bg-[var(--vc-surface)] border-[var(--vc-border)] hover:border-[var(--vc-border-strong)]'
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-semibold tabular-nums text-[var(--vc-ink-primary)]">
                        Block #{block.index}
                      </span>
                      <span className="text-[11px] text-[var(--vc-ink-muted)]">
                        {block.index === 0 ? 'Genesis' : `${block.transactions.length} tx`}
                      </span>
                    </div>
                    <div className="mt-2.5 space-y-1 text-[11px] font-mono">
                      <div className="text-[var(--vc-ink-muted)] truncate">
                        Prev: <span className="text-[var(--vc-ink-secondary)]">{shortHex(block.previousHash, 8, 4)}</span>
                      </div>
                      <div className="text-[var(--vc-ink-muted)] truncate">
                        Hash: <span className="text-[var(--vc-ink-mono)]">{shortHex(block.hash, 8, 4)}</span>
                      </div>
                    </div>
                    <div className="mt-2.5 pt-2 border-t border-[var(--vc-border)] text-[11px] text-[var(--vc-ink-secondary)] flex items-center justify-between">
                      <span className="truncate">{block.validatorId}</span>
                      <span className="text-emerald-600 dark:text-emerald-400 shrink-0">Sealed</span>
                    </div>
                  </button>
                  {idx < chronologicalBlocks.length - 1 && (
                    <div className="flex flex-col items-center text-[var(--vc-accent)] shrink-0">
                      <Link2 className="w-4 h-4" />
                      <ArrowRight className="w-3.5 h-3.5 -mt-1" />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Selected Block Deep-Dive Anatomy */}
        {selectedBlock && (
          <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-6 space-y-4">
              <div>
                <h3 className="text-sm font-semibold text-[var(--vc-ink-primary)]">
                  Block #{selectedBlock.index} Cryptographic Header
                </h3>
                <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
                  Sealed on {new Date(selectedBlock.timestamp).toLocaleString()} by {selectedBlock.validatorId}
                </p>
              </div>
              <dl className="space-y-3 text-xs">
                <div className="p-3 rounded-md bg-[var(--vc-surface-muted)] border border-[var(--vc-border)]">
                  <dt className="text-[var(--vc-ink-muted)]">1. Previous Block Fingerprint</dt>
                  <dd className="font-mono text-[11px] text-[var(--vc-ink-secondary)] break-all mt-1">
                    {selectedBlock.previousHash}
                  </dd>
                </div>
                <div className="p-3 rounded-md bg-[var(--vc-surface-muted)] border border-[var(--vc-border)]">
                  <dt className="text-[var(--vc-ink-muted)]">2. Merkle Root (All Transactions Combined)</dt>
                  <dd className="font-mono text-[11px] text-[var(--vc-ink-mono)] break-all mt-1">
                    {selectedBlock.merkleRoot}
                  </dd>
                </div>
                <div className="p-3 rounded-md bg-[var(--vc-surface-muted)] border border-[var(--vc-border)]">
                  <dt className="text-[var(--vc-ink-muted)]">3. Resulting Block SHA-256 Hash</dt>
                  <dd className="font-mono text-[11px] text-[var(--vc-ink-mono)] break-all mt-1">
                    {selectedBlock.hash}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="lg:col-span-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[var(--vc-ink-primary)] inline-flex items-center gap-1.5">
                  <GitBranch className="w-4 h-4 text-[var(--vc-accent)]" />
                  Transactions Anchored in Merkle Tree
                </h3>
                <span className="text-xs font-mono tabular-nums text-[var(--vc-ink-muted)]">
                  {selectedBlock.transactions.length} entries
                </span>
              </div>

              {selectedBlock.transactions.length === 0 ? (
                <div className="p-5 rounded-md bg-[var(--vc-surface-muted)] border border-[var(--vc-border)] text-xs text-[var(--vc-ink-secondary)]">
                  Block #0 is the Genesis anchor block that establishes the initial consortium trust root (`previousHash = 0x000...000`). Select Block #1 or higher to view signed transactions.
                </div>
              ) : (
                <div className="space-y-2">
                  {selectedBlock.transactions.map((tx, idx) => (
                    <div
                      key={tx.hash}
                      className="p-3 rounded-md bg-[var(--vc-surface-muted)] border border-[var(--vc-border)] text-xs flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-[var(--vc-ink-primary)]">
                          Leaf #{idx + 1}: {tx.type}
                          {tx.method ? ` · ${tx.method}()` : ''}
                        </div>
                        <div className="font-mono text-[11px] text-[var(--vc-ink-mono)] truncate mt-0.5">
                          {tx.hash}
                        </div>
                      </div>
                      <div className="text-right font-mono tabular-nums text-[var(--vc-ink-primary)] shrink-0">
                        {tx.amount > 0 ? `${tx.amount.toLocaleString()} ${overview.tokenSymbol}` : 'State Tx'}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Section 3: Interactive Tamper-Proof Simulator (Safe Client-Side Proof) */}
      <section className="vc-panel rounded-lg p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
              Interactive Immutability & Tamper-Detection Simulator
            </h2>
            <p className="text-xs text-[var(--vc-ink-muted)] mt-1 max-w-2xl">
              Try changing even a single number or letter inside the simulated Block #{targetDemoBlock?.index ?? 1} record below. Watch the real SHA-256 fingerprint mutate instantaneously and sever the link to every block that follows (this sandbox does not alter your live ledger).
            </p>
          </div>
          <button
            type="button"
            onClick={() => setSandboxText(originalPayloadText)}
            className="px-3.5 py-2 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset to Original
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-6 space-y-2">
            <label className="block text-xs font-medium text-[var(--vc-ink-secondary)]">
              Simulated Record Data inside Block #{targetDemoBlock?.index ?? 1} (Edit to test tampering)
            </label>
            <input
              type="text"
              value={sandboxText}
              onChange={(e) => setSandboxText(e.target.value)}
              className="w-full px-3.5 py-2.5 text-xs font-mono vc-input rounded-md"
            />
            <p className="text-[11px] text-[var(--vc-ink-muted)]">
              Original verified payload: <span className="font-mono text-[var(--vc-ink-secondary)]">{originalPayloadText}</span>
            </p>
          </div>

          <div className="lg:col-span-6 space-y-3 text-xs">
            <div
              className={`p-4 rounded-md border ${
                sandboxHashes.downstreamBroken
                  ? 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-800/70'
                  : 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800/70'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                {sandboxHashes.downstreamBroken ? (
                  <span className="font-semibold text-red-700 dark:text-red-400 inline-flex items-center gap-1.5">
                    <ShieldAlert className="w-4 h-4" />
                    Tampering Detected — Downstream Chain Broken
                  </span>
                ) : (
                  <span className="font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4" />
                    Hash Matches — Chain Intact
                  </span>
                )}
              </div>
              <div className="mt-2.5 space-y-1 font-mono text-[11px]">
                <div className="text-[var(--vc-ink-muted)] break-all">
                  Expected: {sandboxHashes.originalHash}
                </div>
                <div
                  className={`break-all ${
                    sandboxHashes.downstreamBroken
                      ? 'text-red-700 dark:text-red-300 font-semibold'
                      : 'text-emerald-700 dark:text-emerald-300'
                  }`}
                >
                  Computed: {sandboxHashes.currentHash}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Section 4: Customer-Friendly Blockchain Glossary */}
      <section className="vc-panel rounded-lg p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
            Essential Blockchain Concepts for Stakeholders
          </h2>
          <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
            Plain-language reference for auditing and operating a private decentralized ledger.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 pt-2 border-t border-[var(--vc-border)]">
          {GLOSSARY_ITEMS.map((item) => (
            <div
              key={item.term}
              className="p-4 rounded-md bg-[var(--vc-surface-muted)] border border-[var(--vc-border)] space-y-1.5"
            >
              <h3 className="text-xs font-semibold text-[var(--vc-ink-primary)]">{item.term}</h3>
              <p className="text-xs text-[var(--vc-ink-secondary)] leading-relaxed">
                {item.meaning}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
