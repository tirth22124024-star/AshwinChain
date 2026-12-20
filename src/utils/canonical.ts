import type { TransactionPayload } from '../types/blockchain.ts';

function stableSortValue(value: unknown): unknown {
  if (value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map(stableSortValue);
  }
  const obj = value as Record<string, unknown>;
  const sorted: Record<string, unknown> = {};
  for (const key of Object.keys(obj).sort()) {
    const val = obj[key];
    if (val !== undefined) {
      sorted[key] = stableSortValue(val);
    }
  }
  return sorted;
}

export function serializeCanonicalTransaction(payload: TransactionPayload): string {
  const normalized: Record<string, unknown> = {
    from: payload.from.toLowerCase(),
    to: payload.to.toLowerCase(),
    amount: Number(payload.amount),
    nonce: Number(payload.nonce),
    type: payload.type,
    contractAddress: payload.contractAddress ? payload.contractAddress.toLowerCase() : null,
    contractTemplate: payload.contractTemplate ?? null,
    method: payload.method ?? null,
    args: payload.args ? stableSortValue(payload.args) : null,
    memo: payload.memo ?? '',
    timestamp: payload.timestamp,
  };
  return JSON.stringify(normalized);
}

export function isValidHexAddress(address: string): boolean {
  return /^0x[a-fA-F0-9]{40}$/.test(address);
}

export function normalizeAddress(address: string): string {
  return address.trim().toLowerCase();
}
