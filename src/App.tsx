import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  BookOpen,
  Blocks,
  FileCode2,
  GitBranch,
  Menu,
  Moon,
  Palette,
  ServerCog,
  ShieldCheck,
  Shield,
  Sun,
  Wallet,
  X,
} from 'lucide-react';
import type { AuthStatus, ChainOverview, WsBroadcastMessage } from './types/blockchain.ts';
import { blockchainApi } from './utils/api.ts';
import type { LocalClientWallet } from './utils/walletCrypto.ts';
import {
  applyThemePreferencesToDocument,
  loadThemePreferences,
  saveThemePreferences,
  type UserThemePreferences,
} from './utils/themePreferences.ts';
import { MonitorView } from './components/MonitorView.tsx';
import { ChainExplorerView } from './components/ChainExplorerView.tsx';
import { WalletsView } from './components/WalletsView.tsx';
import { ContractsView } from './components/ContractsView.tsx';
import { SecurityView } from './components/SecurityView.tsx';
import { NetworkSettingsView } from './components/NetworkSettingsView.tsx';
import { BlueprintView } from './components/BlueprintView.tsx';
import { ThemeCustomizerPanel } from './components/ThemeCustomizerPanel.tsx';

type NavTab =
  | 'monitor'
  | 'explorer'
  | 'wallets'
  | 'contracts'
  | 'security'
  | 'network'
  | 'blueprint';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: typeof Activity }> = [
  { id: 'monitor', label: 'Transaction Monitor', icon: Activity },
  { id: 'explorer', label: 'Chain Visualizer', icon: GitBranch },
  { id: 'wallets', label: 'Wallets & Transfers', icon: Wallet },
  { id: 'contracts', label: 'Smart Contracts', icon: FileCode2 },
  { id: 'security', label: 'Security & RBAC', icon: Shield },
  { id: 'network', label: 'Network & Validators', icon: ServerCog },
  { id: 'blueprint', label: 'Build Guide & Code', icon: BookOpen },
];

const TAB_TITLES: Record<NavTab, string> = {
  monitor: 'Real-Time Transaction Monitor',
  explorer: 'Blockchain Visualizer & How It Works',
  wallets: 'Wallet Integration & Transfers',
  contracts: 'Smart Contract Sandbox',
  security: 'Security Protocols & Access Control',
  network: 'Network Configuration & Validators',
  blueprint: 'Step-by-Step Guide & Production Code',
};

function VaultMark() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      className="shrink-0 text-[var(--vc-accent)]"
    >
      <path
        d="M12 2.5L20 7.1V16.9L12 21.5L4 16.9V7.1L12 2.5Z"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <path
        d="M12 7.5L16 9.8V14.2L12 16.5L8 14.2V9.8L12 7.5Z"
        stroke="currentColor"
        strokeWidth="1.4"
      />
      <circle cx="12" cy="12" r="1.4" fill="currentColor" />
    </svg>
  );
}

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('monitor');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [themePrefs, setThemePrefs] = useState<UserThemePreferences>(() =>
    loadThemePreferences()
  );
  const [customizerOpen, setCustomizerOpen] = useState(false);

  const [overview, setOverview] = useState<ChainOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [wsConnected, setWsConnected] = useState(false);

  // Admin Bearer session held strictly in React state memory (never localStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authStatus, setAuthStatus] = useState<AuthStatus>({
    configuredViaEnv: false,
    claimed: false,
    authenticated: false,
    role: null,
    operatorName: null,
  });

  // Client-side Web Crypto ECDSA wallets (private keys live only in memory)
  const [localWallets, setLocalWallets] = useState<LocalClientWallet[]>([]);
  const [activeWalletAddress, setActiveWalletAddress] = useState<string | null>(null);

  // Top-bar quick action feedback
  const [actionBusy, setActionBusy] = useState(false);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    applyThemePreferencesToDocument(themePrefs);
    saveThemePreferences(themePrefs);
  }, [themePrefs]);

  const refreshOverview = useCallback(async () => {
    try {
      const data = await blockchainApi.getOverview();
      setOverview(data);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Unable to reach blockchain node.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshOverview();
    blockchainApi
      .getAuthStatus(null)
      .then((status) => setAuthStatus(status))
      .catch(() => {});
  }, [refreshOverview]);

  // Real-time WebSocket subscriber with automatic reconnection
  useEffect(() => {
    let closedByCleanup = false;
    let reconnectTimer: number | null = null;

    const connect = () => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const socket = new WebSocket(`${protocol}//${window.location.host}/ws`);
      wsRef.current = socket;

      socket.onopen = () => {
        setWsConnected(true);
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as WsBroadcastMessage;
          if (msg.event === 'chain:sync' && msg.payload) {
            setOverview(msg.payload as ChainOverview);
            setLoading(false);
          } else {
            refreshOverview();
          }
        } catch {
          // Ignore malformed frames
        }
      };

      socket.onclose = () => {
        setWsConnected(false);
        if (!closedByCleanup) {
          reconnectTimer = window.setTimeout(connect, 2500);
        }
      };

      socket.onerror = () => {
        socket.close();
      };
    };

    connect();
    return () => {
      closedByCleanup = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [refreshOverview]);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToast({ type, text });
    window.setTimeout(() => {
      setToast((curr) => (curr?.text === text ? null : curr));
    }, 4500);
  };

  const handleSealBlock = async () => {
    if (!authStatus.authenticated) {
      setActiveTab('security');
      showToast(
        'error',
        'Administrator authentication required to seal a Proof-of-Authority block.'
      );
      return;
    }
    setActionBusy(true);
    try {
      const res = await blockchainApi.sealBlock(authToken);
      setOverview(res.overview);
      showToast(
        'success',
        `Sealed Block #${res.block.index} (${res.block.transactions.length} tx) by ${res.block.validatorId}.`
      );
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Unable to seal block.');
    } finally {
      setActionBusy(false);
    }
  };

  const handleVerifyChain = async () => {
    setActionBusy(true);
    try {
      const report = await blockchainApi.verifyChain();
      await refreshOverview();
      if (report.valid) {
        showToast(
          'success',
          `Verified ${report.checkedBlocks} blocks, ${report.checkedMerkleRoots} Merkle roots, and ${report.checkedSignatures} ECDSA signatures.`
        );
      } else {
        showToast('error', `Integrity check failed: ${report.issues.join('; ')}`);
      }
    } catch (err) {
      showToast('error', err instanceof Error ? err.message : 'Chain verification failed.');
    } finally {
      setActionBusy(false);
    }
  };

  const activeLocalWallet = useMemo(
    () =>
      localWallets.find(
        (w) => w.address.toLowerCase() === activeWalletAddress?.toLowerCase()
      ) ?? null,
    [localWallets, activeWalletAddress]
  );

  const handleSelectTab = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[var(--vc-canvas)] text-[var(--vc-ink-primary)] flex">
      {/* Desktop Sidebar (256px) */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-[var(--vc-border)] bg-[var(--vc-surface-muted)]">
        <div className="h-16 px-6 border-b border-[var(--vc-border)] flex items-center gap-2.5">
          <VaultMark />
          <span className="font-display text-base font-bold tracking-tight text-[var(--vc-ink-primary)] whitespace-nowrap">
            AshwinChain
          </span>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--vc-surface-hover)] text-[var(--vc-ink-primary)] border border-[var(--vc-border)]'
                    : 'text-[var(--vc-ink-secondary)] border border-transparent hover:text-[var(--vc-ink-primary)] hover:bg-[var(--vc-surface-hover)]/60'
                }`}
              >
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-[var(--vc-accent)]' : 'text-[var(--vc-ink-muted)]'
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Sidebar Footer: Operator Attribution (Tirth Patel), Active Signer, & Theme Toggle */}
        <div className="p-4 border-t border-[var(--vc-border)] space-y-3.5 text-xs">
          <div className="space-y-1">
            <div className="text-[var(--vc-ink-muted)]">Network Architect</div>
            <div className="font-display font-semibold text-[var(--vc-ink-primary)] truncate">
              {overview?.organization ?? 'Tirth Patel Private Ledger'}
            </div>
            <div className="font-mono text-[11px] text-[var(--vc-ink-mono)] tabular-nums">
              Chain {overview?.chainId ?? 7419} · {overview?.tokenSymbol ?? 'VLT'}
            </div>
          </div>

          <div className="pt-3 border-t border-[var(--vc-border)] space-y-1">
            <div className="text-[var(--vc-ink-muted)]">Active Signing Wallet</div>
            <div className="font-medium text-[var(--vc-ink-primary)] truncate">
              {activeLocalWallet ? activeLocalWallet.label : 'None connected'}
            </div>
            {activeLocalWallet && (
              <div className="font-mono text-[11px] text-[var(--vc-ink-mono)] truncate">
                {activeLocalWallet.address}
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-[var(--vc-border)] space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[var(--vc-ink-muted)]">Appearance</span>
              <button
                type="button"
                onClick={() => setCustomizerOpen(true)}
                className="text-[11px] font-medium text-[var(--vc-accent)] hover:underline inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <Palette className="w-3 h-3" />
                Font Colors
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1 p-1 bg-[var(--vc-canvas)] rounded-md border border-[var(--vc-border)]">
              <button
                type="button"
                onClick={() => setThemePrefs((p) => ({ ...p, mode: 'dark' }))}
                className={`py-1.5 px-2 text-xs font-medium rounded flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  themePrefs.mode === 'dark'
                    ? 'bg-[var(--vc-surface-hover)] text-[var(--vc-ink-primary)] border border-[var(--vc-border-strong)]'
                    : 'text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)] border border-transparent'
                }`}
              >
                <Moon className="w-3.5 h-3.5" />
                Dark
              </button>
              <button
                type="button"
                onClick={() => setThemePrefs((p) => ({ ...p, mode: 'light' }))}
                className={`py-1.5 px-2 text-xs font-medium rounded flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  themePrefs.mode === 'light'
                    ? 'bg-[var(--vc-surface)] text-[var(--vc-ink-primary)] border border-[var(--vc-border-strong)]'
                    : 'text-[var(--vc-ink-muted)] hover:text-[var(--vc-ink-primary)] border border-transparent'
                }`}
              >
                <Sun className="w-3.5 h-3.5" />
                Light
              </button>
            </div>
            <div className="text-[11px] text-[var(--vc-ink-secondary)] truncate">
              {authStatus.authenticated
                ? `Admin: ${authStatus.operatorName}`
                : 'Read-Only Session'}
            </div>
          </div>
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-64 max-w-[82vw] bg-[var(--vc-surface-muted)] h-full border-r border-[var(--vc-border)] flex flex-col">
            <div className="h-16 px-5 border-b border-[var(--vc-border)] flex items-center justify-between">
              <div className="flex items-center gap-2">
                <VaultMark />
                <span className="font-display text-base font-bold tracking-tight">AshwinChain</span>
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-[var(--vc-ink-muted)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectTab(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md ${
                      active
                        ? 'bg-[var(--vc-surface-hover)] text-[var(--vc-ink-primary)] border border-[var(--vc-border)]'
                        : 'text-[var(--vc-ink-secondary)]'
                    }`}
                  >
                    <Icon
                      className={`w-4 h-4 shrink-0 ${
                        active ? 'text-[var(--vc-accent)]' : 'text-[var(--vc-ink-muted)]'
                      }`}
                    />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-[var(--vc-border)] space-y-3 text-xs">
              <div>
                <div className="text-[var(--vc-ink-muted)]">Network Architect</div>
                <div className="font-semibold text-[var(--vc-ink-primary)]">Tirth Patel</div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setThemePrefs((p) => ({
                      ...p,
                      mode: p.mode === 'dark' ? 'light' : 'dark',
                    }))
                  }
                  className="flex-1 px-3 py-1.5 vc-btn-secondary rounded-md text-xs font-medium"
                >
                  {themePrefs.mode === 'dark' ? 'Light Mode' : 'Dark Mode'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setCustomizerOpen(true);
                  }}
                  className="px-3 py-1.5 vc-btn-primary rounded-md text-xs font-medium whitespace-nowrap"
                >
                  Font Colors
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, 2 Crisp Actions on Right */}
        <header className="h-16 px-4 sm:px-8 border-b border-[var(--vc-border)] bg-[var(--vc-surface)] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-[var(--vc-ink-secondary)]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[var(--vc-ink-muted)] hidden sm:inline whitespace-nowrap">
                Tirth Patel
              </span>
              <span className="text-[var(--vc-border-strong)] hidden sm:inline" aria-hidden="true">
                /
              </span>
              <h1 className="font-display font-semibold text-[var(--vc-ink-primary)] truncate">
                {TAB_TITLES[activeTab]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              disabled={actionBusy}
              onClick={handleVerifyChain}
              className="px-3.5 py-2 text-xs font-medium vc-btn-secondary rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[var(--vc-accent)]" />
              Verify Chain
            </button>
            <button
              type="button"
              disabled={actionBusy || !overview || overview.pendingTransactions === 0}
              onClick={handleSealBlock}
              className="px-4 py-2 text-xs font-semibold vc-btn-primary disabled:opacity-40 rounded-md whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              <Blocks className="w-3.5 h-3.5" />
              Seal Block
              {overview && overview.pendingTransactions > 0
                ? ` (${overview.pendingTransactions})`
                : ''}
            </button>
          </div>
        </header>

        {/* Action Toast */}
        {toast && (
          <div className="px-4 sm:px-8 pt-4 max-w-[1440px] w-full mx-auto">
            <div
              className={`px-4 py-2.5 rounded-md border text-xs flex items-center justify-between gap-3 ${
                toast.type === 'success'
                  ? 'bg-emerald-50 dark:bg-emerald-950/35 border-emerald-200 dark:border-emerald-800/70 text-emerald-800 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/35 border-red-200 dark:border-red-800/70 text-red-800 dark:text-red-300'
              }`}
            >
              <span>{toast.text}</span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="font-medium underline shrink-0"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {/* Active Viewport */}
        <main className="flex-1 p-4 sm:p-8 max-w-[1440px] w-full mx-auto">
          {loading ? (
            <div className="space-y-6">
              <div className="h-24 rounded-lg bg-[var(--vc-surface)] border border-[var(--vc-border)] animate-pulse" />
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-8">
                <div className="xl:col-span-7 h-96 rounded-lg bg-[var(--vc-surface)] border border-[var(--vc-border)] animate-pulse" />
                <div className="xl:col-span-5 h-96 rounded-lg bg-[var(--vc-surface)] border border-[var(--vc-border)] animate-pulse" />
              </div>
            </div>
          ) : loadError || !overview ? (
            <div className="p-8 vc-panel rounded-lg text-center space-y-3">
              <p className="text-sm font-semibold text-[var(--vc-ink-primary)]">
                Unable to connect to AshwinChain node
              </p>
              <p className="text-xs text-[var(--vc-ink-muted)]">
                {loadError ?? 'The blockchain API server is currently unreachable.'}
              </p>
              <button
                type="button"
                onClick={refreshOverview}
                className="px-4 py-2 text-xs font-semibold vc-btn-primary rounded-md"
              >
                Retry Connection
              </button>
            </div>
          ) : (
            <>
              {activeTab === 'monitor' && (
                <MonitorView
                  overview={overview}
                  wsConnected={wsConnected}
                  onNavigate={handleSelectTab}
                />
              )}
              {activeTab === 'explorer' && (
                <ChainExplorerView overview={overview} onNavigate={handleSelectTab} />
              )}
              {activeTab === 'wallets' && (
                <WalletsView
                  overview={overview}
                  localWallets={localWallets}
                  activeWalletAddress={activeWalletAddress}
                  authStatus={authStatus}
                  authToken={authToken}
                  onWalletCreated={(wallet, updated) => {
                    setLocalWallets((prev) => [wallet, ...prev]);
                    setActiveWalletAddress(wallet.address);
                    setOverview(updated);
                  }}
                  onSelectActiveWallet={setActiveWalletAddress}
                  onOverviewUpdated={setOverview}
                  onNavigateSecurity={() => handleSelectTab('security')}
                />
              )}
              {activeTab === 'contracts' && (
                <ContractsView
                  overview={overview}
                  activeLocalWallet={activeLocalWallet}
                  onOverviewUpdated={setOverview}
                  onNavigateWallets={() => handleSelectTab('wallets')}
                />
              )}
              {activeTab === 'security' && (
                <SecurityView
                  overview={overview}
                  authStatus={authStatus}
                  authToken={authToken}
                  onAuthChanged={(token, status) => {
                    setAuthToken(token);
                    setAuthStatus(status);
                  }}
                  onOverviewUpdated={setOverview}
                />
              )}
              {activeTab === 'network' && (
                <NetworkSettingsView
                  overview={overview}
                  authStatus={authStatus}
                  authToken={authToken}
                  themePrefs={themePrefs}
                  onThemePrefsChange={setThemePrefs}
                  onOverviewUpdated={setOverview}
                  onNavigateSecurity={() => handleSelectTab('security')}
                />
              )}
              {activeTab === 'blueprint' && <BlueprintView />}
            </>
          )}
        </main>

        {/* Quiet Institutional Footer */}
        <footer className="px-4 sm:px-8 py-4 border-t border-[var(--vc-border)] text-xs text-[var(--vc-ink-muted)] flex flex-wrap items-center justify-between gap-2 max-w-[1440px] w-full mx-auto">
          <span>
            {overview?.networkName ?? 'AshwinChain Consortium Mainnet'} ·{' '}
            {overview?.organization ?? 'Tirth Patel Private Ledger'}
          </span>
          <span className="font-mono tabular-nums text-[var(--vc-ink-secondary)]">
            ECDSA P-256 · SHA-256 Merkle Finality
          </span>
        </footer>
      </div>

      {/* Customer Display Theme & Font Color Customizer Modal */}
      {customizerOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/60"
            onClick={() => setCustomizerOpen(false)}
          />
          <div className="relative z-10 w-full max-w-lg vc-panel rounded-lg p-6 shadow-xl">
            <ThemeCustomizerPanel
              prefs={themePrefs}
              onChange={setThemePrefs}
              onClose={() => setCustomizerOpen(false)}
              compact
            />
          </div>
        </div>
      )}
    </div>
  );
}
