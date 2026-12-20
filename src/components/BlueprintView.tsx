import { useState } from 'react';
import { Check, Copy, Download, ShieldCheck } from 'lucide-react';
import { BLUEPRINT_STEPS } from '../data/blueprintGuide.ts';

export function BlueprintView() {
  const [activeIndex, setActiveIndex] = useState(0);
  const [completedSteps, setCompletedSteps] = useState<Record<string, boolean>>({});
  const [copiedFile, setCopiedFile] = useState<string | null>(null);

  const step = BLUEPRINT_STEPS[activeIndex];

  const toggleCompleted = (num: string) => {
    setCompletedSteps((prev) => ({ ...prev, [num]: !prev[num] }));
  };

  const handleCopy = async (filename: string, code: string) => {
    await navigator.clipboard.writeText(code);
    setCopiedFile(filename);
    setTimeout(() => setCopiedFile(null), 1800);
  };

  const handleDownload = (filename: string, code: string) => {
    const blob = new Blob([code], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename.split('/').pop() ?? filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const completedCount = Object.values(completedSteps).filter(Boolean).length;

  return (
    <div className="space-y-6">
      <div className="vc-panel rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-[var(--vc-ink-primary)]">
            Production Private Blockchain Implementation Guide
          </h2>
          <p className="text-xs text-[var(--vc-ink-muted)] mt-0.5">
            Step-by-step architecture, Hyperledger Besu QBFT configs, audited Solidity RBAC smart contracts, WebSocket indexer, and non-custodial wallet code.
          </p>
        </div>
        <div className="text-xs font-mono tabular-nums text-[var(--vc-ink-mono)]">
          Checklist Progress: {completedCount} / {BLUEPRINT_STEPS.length} steps
        </div>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-8 items-start">
        {/* Left Step Navigator */}
        <aside className="xl:col-span-4 vc-panel rounded-lg overflow-hidden divide-y divide-[var(--vc-border)]">
          {BLUEPRINT_STEPS.map((item, idx) => {
            const isActive = idx === activeIndex;
            const isDone = Boolean(completedSteps[item.number]);
            return (
              <button
                key={item.number}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className={`w-full text-left px-4 py-3.5 transition-colors flex items-start gap-3 ${
                  isActive
                    ? 'bg-[var(--vc-surface-hover)]'
                    : 'hover:bg-[var(--vc-surface-hover)]/60'
                }`}
              >
                <span
                  className={`font-mono text-xs font-semibold tabular-nums mt-0.5 shrink-0 ${
                    isDone
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : isActive
                        ? 'text-[var(--vc-accent)]'
                        : 'text-[var(--vc-ink-muted)]'
                  }`}
                >
                  {item.number}.
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-[var(--vc-ink-primary)] leading-snug">
                    {item.title}
                  </div>
                  <div className="text-[11px] text-[var(--vc-ink-muted)] mt-0.5">
                    {item.phase} · {item.duration}
                    {isDone ? ' · Completed' : ''}
                  </div>
                </div>
              </button>
            );
          })}
        </aside>

        {/* Right Detailed Step & Copyable Production Code */}
        <article className="xl:col-span-8 vc-panel rounded-lg divide-y divide-[var(--vc-border)]">
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="text-xs font-medium text-[var(--vc-ink-mono)]">
                  Step {step.number} · {step.phase} · {step.duration}
                </p>
                <h3 className="text-lg font-semibold text-[var(--vc-ink-primary)] mt-1">
                  {step.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => toggleCompleted(step.number)}
                className={`px-3.5 py-2 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5 ${
                  completedSteps[step.number]
                    ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300'
                    : 'vc-btn-secondary'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                {completedSteps[step.number] ? 'Step Completed' : 'Mark Completed'}
              </button>
            </div>

            <p className="text-sm text-[var(--vc-ink-secondary)] leading-relaxed">
              {step.objective}
            </p>
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-[var(--vc-ink-primary)]">
                Implementation Instructions
              </h4>
              <ol className="space-y-2.5 text-xs text-[var(--vc-ink-secondary)] list-decimal pl-4 leading-relaxed">
                {step.instructions.map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
              </ol>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold text-[var(--vc-ink-primary)] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                Security Protocols Enforced
              </h4>
              <ul className="space-y-2.5 text-xs text-[var(--vc-ink-secondary)] list-disc pl-4 leading-relaxed">
                {step.securityControls.map((ctrl, i) => (
                  <li key={i}>{ctrl}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="p-6 space-y-5">
            <h4 className="text-xs font-semibold text-[var(--vc-ink-primary)]">
              Production Reference Code
            </h4>
            {step.files.map((file) => (
              <div
                key={file.filename}
                className="border border-[var(--vc-border)] rounded-md overflow-hidden"
              >
                <div className="px-4 py-2.5 bg-[var(--vc-surface-muted)] border-b border-[var(--vc-border)] flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-mono text-xs font-semibold text-[var(--vc-ink-mono)]">
                      {file.filename}
                    </span>
                    <span className="text-xs text-[var(--vc-ink-muted)] ml-2">
                      · {file.summary}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(file.filename, file.code)}
                      className="px-2.5 py-1 text-xs font-medium vc-btn-secondary rounded inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      {copiedFile === file.filename ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-500" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownload(file.filename, file.code)}
                      className="px-2.5 py-1 text-xs font-medium vc-btn-secondary rounded inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </button>
                  </div>
                </div>
                <pre className="p-4 text-[11px] font-mono bg-[#0A0F16] text-[#D7E3F4] overflow-x-auto leading-relaxed">
                  <code>{file.code}</code>
                </pre>
              </div>
            ))}
          </div>

          <div className="px-6 py-4 flex items-center justify-between">
            <button
              type="button"
              disabled={activeIndex === 0}
              onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
              className="px-3.5 py-2 text-xs font-medium vc-btn-secondary rounded-md disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Previous Step
            </button>
            <button
              type="button"
              disabled={activeIndex === BLUEPRINT_STEPS.length - 1}
              onClick={() => setActiveIndex((i) => Math.min(BLUEPRINT_STEPS.length - 1, i + 1))}
              className="px-3.5 py-2 text-xs font-semibold vc-btn-primary rounded-md disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              Next Step
            </button>
          </div>
        </article>
      </div>
    </div>
  );
}
