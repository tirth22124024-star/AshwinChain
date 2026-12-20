export interface BlueprintCodeFile {
  filename: string;
  language: string;
  summary: string;
  code: string;
}

export interface BlueprintStep {
  number: string;
  title: string;
  phase: string;
  duration: string;
  objective: string;
  instructions: string[];
  securityControls: string[];
  files: BlueprintCodeFile[];
}

export const BLUEPRINT_STEPS: BlueprintStep[] = [
  {
    number: '01',
    title: 'Design Consensus & Genesis Configuration',
    phase: 'Network Foundation',
    duration: '15 min',
    objective:
      'Initialize a permissioned Proof-of-Authority (QBFT / IBFT 2.0) genesis ledger with deterministic finality, zero gas fees for authorized institutions, and an immutable initial validator quorum.',
    instructions: [
      'Generate dedicated validator node keypairs offline on an air-gapped workstation or Hardware Security Module (HSM). Never share validator private keys across hosts.',
      'Select an odd validator count (minimum 4 nodes for Byzantine Fault Tolerance where f = (N - 1) / 3 tolerates 1 malicious or offline validator).',
      'Encode the initial validator addresses into the IBFT 2.0 / QBFT extraData field inside genesis.json and set a unique private chainId to prevent cross-chain replay attacks.',
      'Set zeroBaseFee to true and gasPrice to 0 so consortium operations remain fee-predictable while retaining gas limits to stop infinite-loop DoS attacks.',
    ],
    securityControls: [
      'Unique private chainId prevents EIP-155 signature replay from public networks.',
      'Minimum 4 QBFT validators guarantees safety and liveness under 1 Byzantine failure.',
      'Genesis file SHA-256 checksum distributed out-of-band to every consortium participant.',
    ],
    files: [
      {
        filename: 'genesis-qbft.json',
        language: 'json',
        summary: 'Hyperledger Besu QBFT permissioned genesis specification',
        code: `{
  "config": {
    "chainId": 7419,
    "londonBlock": 0,
    "shanghaiTime": 0,
    "zeroBaseFee": true,
    "qbft": {
      "blockperiodseconds": 2,
      "epochlength": 30000,
      "requesttimeoutseconds": 4
    }
  },
  "nonce": "0x0",
  "timestamp": "0x674e2b00",
  "gasLimit": "0x1c9c380",
  "difficulty": "0x1",
  "mixHash": "0x63746963616c2062797a616e74696e65206661756c7420746f6c6572616e6365",
  "coinbase": "0x0000000000000000000000000000000000000000",
  "alloc": {
    "0x71562b71999873DB5b286dF957af199Ec94617F7": {
      "balance": "0x200000000000000000000000000000000000000000000000000000000000000"
    }
  },
  "extraData": "0xf87aa0000000000000000000000000000000000000000000000000000000000000000000f85494a1b2c3d4e5f60718293a4b5c6d7e8f901234567894b2c3d4e5f60718293a4b5c6d7e8f90123456789a94c3d4e5f60718293a4b5c6d7e8f90123456789ab94d4e5f60718293a4b5c6d7e8f90123456789abc80c0"
}`,
      },
    ],
  },
  {
    number: '02',
    title: 'Deploy Multi-Node Permissioned Cluster & Network Isolation',
    phase: 'Infrastructure Hardening',
    duration: '20 min',
    objective:
      'Run isolated validator and RPC observer nodes inside a private VPC with node/account allowlisting, mutual TLS (mTLS), and strict firewall separation between consensus P2P and API traffic.',
    instructions: [
      'Separate validator nodes (which seal blocks and never expose public RPC ports) from dedicated RPC/Observer nodes that serve the dashboard and API gateway.',
      'Enable local and on-chain permissioning (--permissions-nodes-config-file-enabled and --permissions-accounts-config-file-enabled) so unauthorized peers cannot connect or broadcast transactions.',
      'Configure mutual TLS (--rpc-http-tls-enabled and --rpc-http-tls-client-auth-enabled) so only gateways holding a CA-signed client certificate can call JSON-RPC methods.',
      'Restrict RPC namespaces to ETH, NET, WEB3, and QBFT; disable ADMIN and DEBUG endpoints on all non-localhost interfaces.',
    ],
    securityControls: [
      'Validator nodes bind P2P traffic only to private VPC subnet; JSON-RPC disabled on validators.',
      'mTLS + JWT authentication enforced on RPC Observer node.',
      'Node enode allowlist blocks rogue peer discovery and eclipse attacks.',
    ],
    files: [
      {
        filename: 'docker-compose.yml',
        language: 'yaml',
        summary: 'Isolated Validator + mTLS RPC Node topology',
        code: `services:
  validator-1:
    image: hyperledger/besu:24.10.0
    restart: unless-stopped
    volumes:
      - ./config/genesis-qbft.json:/config/genesis.json:ro
      - ./config/permissions_config.toml:/config/permissions_config.toml:ro
      - ./keys/validator-1:/opt/besu/keys:ro
      - validator1-data:/opt/besu/data
    command:
      - --data-path=/opt/besu/data
      - --genesis-file=/config/genesis.json
      - --node-private-key-file=/opt/besu/keys/key
      - --p2p-port=30303
      - --discovery-enabled=false
      - --static-nodes-file=/config/static-nodes.json
      - --permissions-nodes-config-file-enabled
      - --permissions-nodes-config-file=/config/permissions_config.toml
      - --permissions-accounts-config-file-enabled
      - --permissions-accounts-config-file=/config/permissions_config.toml
      - --min-gas-price=0
    networks:
      - consensus-mesh

  rpc-observer:
    image: hyperledger/besu:24.10.0
    restart: unless-stopped
    volumes:
      - ./config/genesis-qbft.json:/config/genesis.json:ro
      - ./config/permissions_config.toml:/config/permissions_config.toml:ro
      - ./certs/rpc-keystore.p12:/certs/rpc-keystore.p12:ro
      - ./certs/truststore.p12:/certs/truststore.p12:ro
      - rpc-data:/opt/besu/data
    command:
      - --data-path=/opt/besu/data
      - --genesis-file=/config/genesis.json
      - --rpc-http-enabled
      - --rpc-http-host=0.0.0.0
      - --rpc-http-port=8545
      - --rpc-http-api=ETH,NET,WEB3,QBFT
      - --rpc-ws-enabled
      - --rpc-ws-port=8546
      - --rpc-http-tls-enabled
      - --rpc-http-tls-keystore-file=/certs/rpc-keystore.p12
      - --rpc-http-tls-client-auth-enabled
      - --rpc-http-tls-known-clients-file=/certs/known-clients
      - --permissions-accounts-config-file-enabled
      - --permissions-accounts-config-file=/config/permissions_config.toml
    ports:
      - "127.0.0.1:8545:8545"
      - "127.0.0.1:8546:8546"
    networks:
      - consensus-mesh
      - api-internal

networks:
  consensus-mesh:
    internal: true
  api-internal:
    driver: bridge

volumes:
  validator1-data:
  rpc-data:`,
      },
      {
        filename: 'permissions_config.toml',
        language: 'toml',
        summary: 'Node and wallet allowlist enforced at protocol layer',
        code: `# Strict permissioning policy loaded by every consortium node
nodes-allowlist=[
  "enode://9f8a1c...validator1@10.20.0.11:30303",
  "enode://4b7e2d...validator2@10.20.0.12:30303",
  "enode://8c3d9a...validator3@10.20.0.13:30303",
  "enode://1e6f4b...rpcobserver@10.20.0.20:30303"
]

accounts-allowlist=[
  "0x71562b71999873DB5b286dF957af199Ec94617F7",
  "0x3c91a4D8e2F9b01C5278a4E6fB104dE3298c44A1"
]`,
      },
    ],
  },
  {
    number: '03',
    title: 'Author Audited RBAC & Escrow Smart Contracts',
    phase: 'Smart Contract Layer',
    duration: '25 min',
    objective:
      'Implement deterministic Solidity smart contracts with OpenZeppelin AccessControl, ReentrancyGuard, Pausable circuit breakers, and explicit event emission for real-time indexers.',
    instructions: [
      'Define granular roles (ADMIN_ROLE, OPERATOR_ROLE, ARBITER_ROLE) using OpenZeppelin AccessControl rather than a single owner address.',
      'Follow the Checks-Effects-Interactions (CEI) pattern and guard every state-changing settlement method with nonReentrant.',
      'Emit structured, indexed events on every state transition so the real-time WebSocket monitor can index ledger activity without polling full state.',
      'Include an emergency pause() circuit breaker controlled by a multi-signature governance contract to halt settlement in the event of key compromise.',
    ],
    securityControls: [
      'ReentrancyGuard prevents recursive withdrawal attacks on escrow settlement.',
      'Checks-Effects-Interactions updates escrow status before transferring funds.',
      'Multi-role RBAC separates day-to-day operators from arbiters and pause administrators.',
    ],
    files: [
      {
        filename: 'VaultEscrowLedger.sol',
        language: 'solidity',
        summary: 'Role-gated private escrow & document notarization contract',
        code: `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";

contract VaultEscrowLedger is AccessControl, ReentrancyGuard, Pausable {
    bytes32 public constant OPERATOR_ROLE = keccak256("OPERATOR_ROLE");
    bytes32 public constant ARBITER_ROLE  = keccak256("ARBITER_ROLE");

    enum EscrowStatus { Created, Funded, Released, Refunded }

    struct Escrow {
        address payer;
        address payee;
        uint256 amount;
        bytes32 documentHash;
        EscrowStatus status;
    }

    mapping(bytes32 => Escrow) public escrows;

    event EscrowCreated(bytes32 indexed escrowId, address indexed payer, address indexed payee, uint256 amount, bytes32 documentHash);
    event EscrowFunded(bytes32 indexed escrowId, address indexed payer, uint256 amount);
    event EscrowSettled(bytes32 indexed escrowId, address indexed recipient, EscrowStatus status);

    constructor(address admin, address initialArbiter) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        _grantRole(OPERATOR_ROLE, admin);
        _grantRole(ARBITER_ROLE, initialArbiter);
    }

    function createEscrow(
        bytes32 escrowId,
        address payee,
        uint256 amount,
        bytes32 documentHash
    ) external onlyRole(OPERATOR_ROLE) whenNotPaused {
        require(payee != address(0), "Invalid payee");
        require(amount > 0, "Amount must be > 0");
        require(escrows[escrowId].payer == address(0), "Escrow ID exists");

        escrows[escrowId] = Escrow({
            payer: msg.sender,
            payee: payee,
            amount: amount,
            documentHash: documentHash,
            status: EscrowStatus.Created
        });

        emit EscrowCreated(escrowId, msg.sender, payee, amount, documentHash);
    }

    function fundEscrow(bytes32 escrowId) external payable nonReentrant whenNotPaused {
        Escrow storage e = escrows[escrowId];
        require(e.payer == msg.sender, "Only payer");
        require(e.status == EscrowStatus.Created, "Invalid status");
        require(msg.value == e.amount, "Exact funding required");

        e.status = EscrowStatus.Funded;
        emit EscrowFunded(escrowId, msg.sender, msg.value);
    }

    function releaseEscrow(bytes32 escrowId) external nonReentrant whenNotPaused {
        Escrow storage e = escrows[escrowId];
        require(e.status == EscrowStatus.Funded, "Escrow not funded");
        require(
            msg.sender == e.payer || hasRole(ARBITER_ROLE, msg.sender),
            "Unauthorized release"
        );

        // Effects before interaction (CEI)
        e.status = EscrowStatus.Released;
        uint256 payout = e.amount;

        (bool sent, ) = payable(e.payee).call{value: payout}("");
        require(sent, "Transfer failed");

        emit EscrowSettled(escrowId, e.payee, EscrowStatus.Released);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) { _pause(); }
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) { _unpause(); }
}`,
      },
    ],
  },
  {
    number: '04',
    title: 'Automate Verified Smart Contract Deployment',
    phase: 'CI/CD & Verification',
    duration: '15 min',
    objective:
      'Compile, run static analysis (Slither), test edge cases, and deploy contracts reproducibly to the private RPC endpoint using Hardhat and environment-injected deployer credentials.',
    instructions: [
      'Store the deployer key in a KMS/Vault secret manager (never commit .env or raw private keys into Git).',
      'Run automated unit tests verifying unauthorized role reverts, reentrancy protection, and exact state transitions before any deployment.',
      'Record the deployed contract address, transaction hash, and compiler ABI artifact in a versioned deployment manifest consumed by the API gateway.',
    ],
    securityControls: [
      'Deployer key injected strictly at runtime from KMS or CI secret vault.',
      'Static analysis gate (Slither) fails build on high/medium severity findings.',
      'Post-deployment ownership handoff transfers DEFAULT_ADMIN_ROLE to a multi-sig wallet.',
    ],
    files: [
      {
        filename: 'scripts/deploy.ts',
        language: 'typescript',
        summary: 'Hardhat deployment script with chainId verification',
        code: `import { ethers } from "hardhat";

async function main() {
  const network = await ethers.provider.getNetwork();
  if (network.chainId !== 7419n) {
    throw new Error(\`Refusing deployment: unexpected chainId \${network.chainId}\`);
  }

  const [deployer] = await ethers.getSigners();
  const arbiterAddress = process.env.ARBITER_ADDRESS;
  if (!arbiterAddress || !ethers.isAddress(arbiterAddress)) {
    throw new Error("Missing valid ARBITER_ADDRESS environment variable");
  }

  const Factory = await ethers.getContractFactory("VaultEscrowLedger");
  const contract = await Factory.deploy(deployer.address, arbiterAddress);
  await contract.waitForDeployment();

  const address = await contract.getAddress();
  console.log("VaultEscrowLedger deployed:", {
    address,
    chainId: network.chainId.toString(),
    deployer: deployer.address,
    txHash: contract.deploymentTransaction()?.hash,
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});`,
      },
    ],
  },
  {
    number: '05',
    title: 'Build Real-Time WebSocket Indexer & RBAC API Gateway',
    phase: 'Monitoring & Access Control',
    duration: '20 min',
    objective:
      'Bridge the private blockchain node to your monitoring dashboard using an authenticated Express + WebSocket gateway that streams confirmed blocks, pending mempool transactions, and security alerts in real time.',
    instructions: [
      'Connect the backend gateway to the RPC Observer node over internal WebSocket (ws://127.0.0.1:8546) using mTLS certificates.',
      'Subscribe to newHeads and contract event logs, persisting indexed receipts to your read-model database for sub-millisecond dashboard filtering.',
      'Protect every administrative API endpoint with Bearer JWT/HMAC session verification, strict role checks, and sliding-window rate limiting.',
      'Log every denied authentication, signature mismatch, and non-allowlisted transaction attempt to an append-only SIEM audit trail.',
    ],
    securityControls: [
      'Browser clients never connect directly to raw node JSON-RPC ports.',
      'Server verifies ECDSA signatures and monotonic nonces before forwarding transactions.',
      'Per-wallet and per-IP rate limits mitigate mempool flooding.',
    ],
    files: [
      {
        filename: 'gateway-indexer.ts',
        language: 'typescript',
        summary: 'Real-time Ethers v6 WebSocket subscriber broadcasting to dashboard clients',
        code: `import { ethers } from "ethers";
import { WebSocketServer, WebSocket } from "ws";

export function attachBlockchainIndexer(wss: WebSocketServer, rpcWsUrl: string) {
  const provider = new ethers.WebSocketProvider(rpcWsUrl);

  const broadcast = (event: string, payload: unknown) => {
    const frame = JSON.stringify({ event, timestamp: new Date().toISOString(), payload });
    for (const client of wss.clients) {
      if (client.readyState === WebSocket.OPEN) client.send(frame);
    }
  };

  provider.on("block", async (blockNumber: number) => {
    const block = await provider.getBlock(blockNumber, true);
    if (!block) return;
    broadcast("block:sealed", {
      index: block.number,
      hash: block.hash,
      parentHash: block.parentHash,
      txCount: block.transactions.length,
      gasUsed: block.gasUsed.toString(),
      timestamp: new Date(block.timestamp * 1000).toISOString(),
    });
  });

  provider.on("pending", async (txHash: string) => {
    const tx = await provider.getTransaction(txHash);
    if (!tx) return;
    broadcast("tx:submitted", {
      hash: tx.hash,
      from: tx.from,
      to: tx.to,
      nonce: tx.nonce,
      value: ethers.formatEther(tx.value),
    });
  });

  return provider;
}`,
      },
    ],
  },
  {
    number: '06',
    title: 'Integrate Non-Custodial Client Wallet Signing',
    phase: 'Wallet & Key Security',
    duration: '15 min',
    objective:
      'Keep private keys strictly on the user device using browser Web Crypto ECDSA or EIP-1193 hardware wallets (MetaMask / Ledger) so the server only ever handles public keys and signed payloads.',
    instructions: [
      'Generate keys locally via Web Crypto API (ECDSA P-256) or connect an institutional hardware signer (MetaMask Institutional / Ledger via EIP-1193).',
      'Serialize transaction fields deterministically (canonical JSON or EIP-712 typed structured data) before signing so users know the exact parameters being authorized.',
      'Offer AES-256-GCM + PBKDF2 encrypted keystore exports for key backup, never storing plaintext private keys in localStorage or cookies.',
      'Bind every signature to the private chainId and an incrementing account nonce to eliminate replay attacks.',
    ],
    securityControls: [
      'Zero private key transmission over the network (non-custodial architecture).',
      'Encrypted keystore export uses 210,000-iteration PBKDF2-HMAC-SHA256 + AES-256-GCM.',
      'EIP-712 / canonical payload serialization prevents blind-signing attacks.',
    ],
    files: [
      {
        filename: 'client-signer.ts',
        language: 'typescript',
        summary: 'Client-side EIP-712 / Web Crypto transaction signer (matches live AshwinChain Wallet)',
        code: `export async function signCanonicalTx(
  privateKey: CryptoKey,
  payload: { from: string; to: string; amount: number; nonce: number; timestamp: string }
): Promise<string> {
  const canonical = JSON.stringify({
    from: payload.from.toLowerCase(),
    to: payload.to.toLowerCase(),
    amount: payload.amount,
    nonce: payload.nonce,
    timestamp: payload.timestamp,
  });

  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: { name: "SHA-256" } },
    privateKey,
    new TextEncoder().encode(canonical)
  );

  return Array.from(new Uint8Array(signature))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}`,
      },
    ],
  },
  {
    number: '07',
    title: 'Operational Security Hardening & Ongoing Audits',
    phase: 'Production Readiness',
    duration: 'Ongoing',
    objective:
      'Maintain continuous ledger integrity through automated Merkle proof checks, validator key rotation, anomaly alerting, and regular penetration testing.',
    instructions: [
      'Schedule automated chain integrity sweeps verifying consecutive block hashes, validator signatures, and Merkle roots across independent observer nodes.',
      'Rotate API gateway TLS certificates and session signing keys on a 90-day cycle via automated PKI (Vault PKI or cert-manager).',
      'Configure Prometheus/Grafana alerts for missed validator block proposals, mempool spikes, or repeated HTTP 401/403 authorization rejections.',
      'Rehearse validator revocation and emergency contract pause runbooks quarterly.',
    ],
    securityControls: [
      'Continuous Merkle & validator signature verification detects state divergence immediately.',
      'Automated alerting on unauthorized access attempts and anomalous nonce failures.',
      'Immutable off-box backup of genesis config, audit logs, and validator quorum history.',
    ],
    files: [
      {
        filename: 'security-checklist.md',
        language: 'markdown',
        summary: 'Pre-production security sign-off checklist',
        code: `# Private Blockchain Production Security Sign-Off

1. Network Perimeter
   - [ ] Validator nodes placed in private subnet with zero public ingress
   - [ ] Static node enode allowlist enabled on all peers
   - [ ] Mutual TLS (mTLS) enforced between API Gateway and RPC Observer

2. Identity & Key Custody
   - [ ] Validator keys stored in Cloud KMS / HSM (never plaintext disk)
   - [ ] Client wallets sign locally; server holds public keys only
   - [ ] Admin console protected by scrypt/MFA + short-lived Bearer tokens

3. Smart Contract & Transaction Integrity
   - [ ] OpenZeppelin AccessControl + ReentrancyGuard + Pausable audited
   - [ ] Strict monotonic nonce & unique private chainId enforced
   - [ ] Rate limiting active per wallet address and source IP

4. Observability & Incident Response
   - [ ] Real-time SIEM stream for all DENIED auth/signature events
   - [ ] Automated block header & Merkle root integrity monitor active
   - [ ] Tested validator revocation & contract pause runbook`,
      },
    ],
  },
];
