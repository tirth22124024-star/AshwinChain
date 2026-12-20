import type {
  AuthStatus,
  Block,
  ChainIntegrityReport,
  ChainOverview,
  SecurityPolicy,
  SignedTransaction,
  TransactionPayload,
  WalletRecord,
  WalletRole,
} from '../types/blockchain.ts';

async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
  authToken?: string | null
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(
      typeof data?.error === 'string'
        ? data.error
        : typeof data?.reason === 'string'
          ? data.reason
          : `Request failed with HTTP ${res.status}`
    );
  }
  return data as T;
}

export const blockchainApi = {
  getOverview: () => apiFetch<ChainOverview>('/api/chain/overview'),

  verifyChain: () => apiFetch<ChainIntegrityReport>('/api/chain/verify'),

  getAuthStatus: (token: string | null) =>
    apiFetch<AuthStatus>('/api/auth/status', {}, token),

  bootstrapAdmin: (passcode: string, operatorName: string) =>
    apiFetch<{ token: string; status: AuthStatus }>('/api/auth/bootstrap', {
      method: 'POST',
      body: JSON.stringify({ passcode, operatorName }),
    }),

  loginAdmin: (passcode: string, operatorName?: string) =>
    apiFetch<{ token: string; status: AuthStatus }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ passcode, operatorName }),
    }),

  logoutAdmin: (token: string | null) =>
    apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token),

  getNextNonce: (address: string) =>
    apiFetch<{ address: string; nextNonce: number }>(
      `/api/wallets/${encodeURIComponent(address)}/nonce`
    ),

  registerWallet: (
    input: { label: string; publicKeyPem: string; source: 'WEB_CRYPTO' | 'EXTERNAL_WALLET' },
    token: string | null
  ) =>
    apiFetch<{ wallet: WalletRecord; overview: ChainOverview }>(
      '/api/wallets/register',
      {
        method: 'POST',
        body: JSON.stringify(input),
      },
      token
    ),

  submitSignedTransaction: (
    payload: TransactionPayload,
    signature: string,
    publicKeyPem: string
  ) =>
    apiFetch<{ transaction: SignedTransaction; overview: ChainOverview }>(
      '/api/transactions',
      {
        method: 'POST',
        body: JSON.stringify({ payload, signature, publicKeyPem }),
      }
    ),

  getMerkleProof: (txHash: string) =>
    apiFetch<{
      found: boolean;
      blockIndex?: number;
      merkleRoot?: string;
      proof?: Array<{ sibling: string; position: 'left' | 'right' }>;
      verified?: boolean;
    }>(`/api/transactions/${encodeURIComponent(txHash)}/proof`),

  sealBlock: (token: string | null) =>
    apiFetch<{ block: Block; overview: ChainOverview }>(
      '/api/blocks/seal',
      { method: 'POST' },
      token
    ),

  requestFaucet: (address: string, amount: number, token: string | null) =>
    apiFetch<{ transaction: SignedTransaction; block: Block; overview: ChainOverview }>(
      '/api/faucet',
      {
        method: 'POST',
        body: JSON.stringify({ address, amount }),
      },
      token
    ),

  updatePolicy: (patch: Partial<SecurityPolicy>, token: string | null) =>
    apiFetch<{ policy: SecurityPolicy; overview: ChainOverview }>(
      '/api/security/policy',
      {
        method: 'POST',
        body: JSON.stringify(patch),
      },
      token
    ),

  updateWalletPermissions: (
    address: string,
    updates: { allowlisted?: boolean; role?: WalletRole; label?: string },
    token: string | null
  ) =>
    apiFetch<{ wallet: WalletRecord; overview: ChainOverview }>(
      `/api/wallets/${encodeURIComponent(address)}/permissions`,
      {
        method: 'PATCH',
        body: JSON.stringify(updates),
      },
      token
    ),

  updateNetworkConfig: (
    patch: {
      networkName?: string;
      organization?: string;
      tokenSymbol?: string;
      blockGasLimit?: number;
    },
    token: string | null
  ) =>
    apiFetch<{ overview: ChainOverview }>(
      '/api/network/config',
      {
        method: 'PATCH',
        body: JSON.stringify(patch),
      },
      token
    ),

  addValidator: (name: string, region: string, token: string | null) =>
    apiFetch<{ overview: ChainOverview }>(
      '/api/validators',
      {
        method: 'POST',
        body: JSON.stringify({ name, region }),
      },
      token
    ),

  updateValidatorStatus: (
    validatorId: string,
    status: 'ACTIVE' | 'STANDBY',
    token: string | null
  ) =>
    apiFetch<{ overview: ChainOverview }>(
      `/api/validators/${encodeURIComponent(validatorId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      },
      token
    ),

  probeSecurity: async (mode: 'unauthorized_admin' | 'forged_signature') => {
    const res = await fetch('/api/security/probe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode }),
    });
    const data = await res.json();
    return {
      status: res.status,
      blocked: Boolean(data.blocked),
      reason: String(data.reason ?? data.error ?? 'Blocked'),
    };
  },
};
