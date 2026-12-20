export type WalletRole = 'ADMIN' | 'VALIDATOR' | 'OPERATOR' | 'AUDITOR';

export type TransactionType = 'TRANSFER' | 'CONTRACT_DEPLOY' | 'CONTRACT_CALL' | 'FAUCET_MINT';

export type TransactionStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED';

export type ContractTemplate = 'EscrowSettlement' | 'AssetRegistry' | 'AccessControlPolicy';

export interface WalletRecord {
  address: string;
  label: string;
  publicKeyPem: string;
  role: WalletRole;
  allowlisted: boolean;
  nonce: number;
  balance: number;
  createdAt: string;
  source: 'GENESIS' | 'WEB_CRYPTO' | 'EXTERNAL_WALLET';
}

export interface ContractEvent {
  contractAddress: string;
  event: string;
  args: Record<string, unknown>;
  txHash: string;
  timestamp: string;
}

export interface TransactionPayload {
  from: string;
  to: string;
  amount: number;
  nonce: number;
  type: TransactionType;
  contractAddress?: string;
  contractTemplate?: ContractTemplate;
  method?: string;
  args?: Record<string, unknown>;
  memo?: string;
  timestamp: string;
}

export interface SignedTransaction extends TransactionPayload {
  hash: string;
  signature: string;
  publicKeyPem: string;
  status: TransactionStatus;
  gasUsed: number;
  blockIndex?: number;
  deployedContractAddress?: string;
  events?: ContractEvent[];
  error?: string;
}

export interface Block {
  index: number;
  timestamp: string;
  previousHash: string;
  merkleRoot: string;
  hash: string;
  validatorId: string;
  validatorAddress: string;
  validatorSignature: string;
  transactions: SignedTransaction[];
  gasUsed: number;
}

export interface SmartContractInstance {
  address: string;
  name: string;
  template: ContractTemplate;
  creator: string;
  deployedAt: string;
  deployTxHash: string;
  state: Record<string, unknown>;
  callCount: number;
  events: ContractEvent[];
}

export interface ValidatorNode {
  id: string;
  name: string;
  region: string;
  address: string;
  publicKeyPem: string;
  status: 'ACTIVE' | 'STANDBY';
  blocksSealed: number;
  lastSealedAt: string | null;
}

export interface SecurityPolicy {
  permissionedAllowlistOnly: boolean;
  requireSignedTransactions: boolean;
  maxTxPerMinutePerWallet: number;
  consensusMode: 'PoA-IBFT';
  autoSealThreshold: number;
}

export interface SecurityAuditEvent {
  id: string;
  timestamp: string;
  severity: 'INFO' | 'WARNING' | 'BLOCKED';
  category: 'AUTH' | 'SIGNATURE' | 'ALLOWLIST' | 'REPLAY' | 'RATE_LIMIT' | 'GOVERNANCE' | 'CONSENSUS';
  actor: string;
  action: string;
  outcome: 'ALLOWED' | 'DENIED';
  detail: string;
}

export interface ChainIntegrityReport {
  valid: boolean;
  checkedBlocks: number;
  checkedSignatures: number;
  checkedMerkleRoots: number;
  issues: string[];
  verifiedAt: string;
}

export interface NetworkConfig {
  networkName: string;
  organization: string;
  tokenSymbol: string;
  blockGasLimit: number;
}

export interface ChainOverview {
  networkName: string;
  organization: string;
  tokenSymbol: string;
  blockGasLimit: number;
  chainId: number;
  blockHeight: number;
  totalTransactions: number;
  pendingTransactions: number;
  activeValidators: number;
  deployedContracts: number;
  totalSupply: number;
  blockedAttempts: number;
  integrity: ChainIntegrityReport;
  policy: SecurityPolicy;
  latestBlocks: Block[];
  mempool: SignedTransaction[];
  recentTransactions: SignedTransaction[];
  wallets: WalletRecord[];
  validators: ValidatorNode[];
  contracts: SmartContractInstance[];
  auditLog: SecurityAuditEvent[];
}

export interface AuthStatus {
  configuredViaEnv: boolean;
  claimed: boolean;
  authenticated: boolean;
  role: WalletRole | null;
  operatorName: string | null;
}

export interface WsBroadcastMessage {
  event:
    | 'chain:sync'
    | 'tx:submitted'
    | 'block:sealed'
    | 'contract:deployed'
    | 'contract:executed'
    | 'wallet:registered'
    | 'security:alert'
    | 'policy:updated';
  timestamp: string;
  payload: unknown;
}
