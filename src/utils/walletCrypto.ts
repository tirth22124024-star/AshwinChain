import type { TransactionPayload } from '../types/blockchain.ts';
import { serializeCanonicalTransaction } from './canonical.ts';

export interface LocalClientWallet {
  address: string;
  label: string;
  publicKeyPem: string;
  privateKey: CryptoKey;
  publicKey: CryptoKey;
  createdAt: string;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function arrayBufferToHex(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function spkiToPem(spkiBuffer: ArrayBuffer): string {
  const b64 = arrayBufferToBase64(spkiBuffer);
  const lines = b64.match(/.{1,64}/g)?.join('\n') ?? b64;
  return `-----BEGIN PUBLIC KEY-----\n${lines}\n-----END PUBLIC KEY-----`;
}

export async function generateBrowserEcWallet(label: string): Promise<LocalClientWallet> {
  const keyPair = await crypto.subtle.generateKey(
    {
      name: 'ECDSA',
      namedCurve: 'P-256',
    },
    true,
    ['sign', 'verify']
  );

  const spkiBuffer = await crypto.subtle.exportKey('spki', keyPair.publicKey);
  const publicKeyPem = spkiToPem(spkiBuffer);
  const digest = await crypto.subtle.digest('SHA-256', spkiBuffer);
  const hexDigest = arrayBufferToHex(digest);
  const address = `0x${hexDigest.slice(-40)}`;

  return {
    address,
    label: label.trim() || `Vault Wallet ${address.slice(0, 8)}`,
    publicKeyPem,
    privateKey: keyPair.privateKey,
    publicKey: keyPair.publicKey,
    createdAt: new Date().toISOString(),
  };
}

export async function signTransactionWithWallet(
  wallet: LocalClientWallet,
  payload: TransactionPayload
): Promise<string> {
  const canonical = serializeCanonicalTransaction(payload);
  const encoded = new TextEncoder().encode(canonical);
  const signatureBuffer = await crypto.subtle.sign(
    {
      name: 'ECDSA',
      hash: { name: 'SHA-256' },
    },
    wallet.privateKey,
    encoded
  );
  return arrayBufferToHex(signatureBuffer);
}

export async function exportEncryptedKeystore(
  wallet: LocalClientWallet,
  passphrase: string
): Promise<string> {
  const pkcs8 = await crypto.subtle.exportKey('pkcs8', wallet.privateKey);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));

  const baseKey = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  const aesKey = await crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations: 210000,
      hash: 'SHA-256',
    },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );

  const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, pkcs8);

  const keystore = {
    version: 1,
    cipher: 'AES-256-GCM',
    kdf: 'PBKDF2-HMAC-SHA256',
    iterations: 210000,
    address: wallet.address,
    label: wallet.label,
    publicKeyPem: wallet.publicKeyPem,
    salt: arrayBufferToHex(salt.buffer),
    iv: arrayBufferToHex(iv.buffer),
    ciphertext: arrayBufferToHex(ciphertext),
  };

  return JSON.stringify(keystore, null, 2);
}

export async function computeTextSha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return arrayBufferToHex(digest);
}

export interface InjectedEthereumProvider {
  isMetaMask?: boolean;
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

export function getInjectedEthereum(): InjectedEthereumProvider | null {
  const win = window as unknown as { ethereum?: InjectedEthereumProvider };
  return win.ethereum ?? null;
}
