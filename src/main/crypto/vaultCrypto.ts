import crypto from 'crypto';
import type { VaultPayload } from '../../shared/types';

export interface EncryptedVaultEnvelope {
  magic: 'OMNITERM_VAULT';
  version: 1;
  kdf: {
    algorithm: 'scrypt';
    N: number;
    r: number;
    p: number;
    keyLen: 32;
    salt: string;
  };
  cipher: {
    algorithm: 'aes-256-gcm';
    iv: string;
    authTag: string;
  };
  ciphertext: string;
  updatedAt: string;
}

export const DEFAULT_SCRYPT_PARAMS = {
  N: 131072, // 2^17 (~128 MiB memory hardness)
  r: 8,
  p: 1,
  keyLen: 32 as const,
};

export function createEmptyVaultPayload(): VaultPayload {
  return {
    version: 1,
    sshConnections: [],
    rdpConnections: [],
    secrets: [],
    tunnels: [],
    trustedHostKeys: [],
  };
}

export function zeroBuffer(buf: Buffer | null | undefined): void {
  if (buf && Buffer.isBuffer(buf)) {
    buf.fill(0);
  }
}

export function deriveKey(
  password: string,
  salt: Buffer,
  params = DEFAULT_SCRYPT_PARAMS
): Buffer {
  // maxmem needs to comfortably exceed 128 * N * r bytes (~134 MB for N=131072, r=8)
  const maxmem = Math.max(256 * 1024 * 1024, 256 * params.N * params.r);
  return crypto.scryptSync(Buffer.from(password, 'utf8'), salt, params.keyLen, {
    N: params.N,
    r: params.r,
    p: params.p,
    maxmem,
  });
}

function buildAad(
  magic: string,
  version: number,
  kdf: EncryptedVaultEnvelope['kdf'],
  ivBase64: string
): Buffer {
  return Buffer.from(
    JSON.stringify({
      magic,
      version,
      kdf,
      cipherAlg: 'aes-256-gcm',
      iv: ivBase64,
    }),
    'utf8'
  );
}

/**
 * Encrypts the entire VaultPayload (hosts, IPs, ports, usernames, passwords,
 * private keys, passphrases, tunnels, secrets, trusted host keys) with AES-256-GCM
 * using a fresh random 96-bit IV on every write.
 */
export function encryptVaultWithKey(
  payload: VaultPayload,
  derivedKey: Buffer,
  salt: Buffer,
  params = DEFAULT_SCRYPT_PARAMS
): EncryptedVaultEnvelope {
  if (derivedKey.length !== 32) {
    throw new Error('Derived key must be 32 bytes for AES-256-GCM');
  }

  const iv = crypto.randomBytes(12);
  const kdfMeta: EncryptedVaultEnvelope['kdf'] = {
    algorithm: 'scrypt',
    N: params.N,
    r: params.r,
    p: params.p,
    keyLen: 32,
    salt: salt.toString('base64'),
  };
  const ivBase64 = iv.toString('base64');
  const aad = buildAad('OMNITERM_VAULT', 1, kdfMeta, ivBase64);

  const cipher = crypto.createCipheriv('aes-256-gcm', derivedKey, iv, {
    authTagLength: 16,
  });
  cipher.setAAD(aad);

  const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
  try {
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return {
      magic: 'OMNITERM_VAULT',
      version: 1,
      kdf: kdfMeta,
      cipher: {
        algorithm: 'aes-256-gcm',
        iv: ivBase64,
        authTag: authTag.toString('base64'),
      },
      ciphertext: encrypted.toString('base64'),
      updatedAt: new Date().toISOString(),
    };
  } finally {
    zeroBuffer(plaintext);
  }
}

export function encryptVaultWithPassword(
  payload: VaultPayload,
  masterPassword: string,
  params = DEFAULT_SCRYPT_PARAMS
): { envelope: EncryptedVaultEnvelope; derivedKey: Buffer; salt: Buffer } {
  const salt = crypto.randomBytes(32);
  const derivedKey = deriveKey(masterPassword, salt, params);
  const envelope = encryptVaultWithKey(payload, derivedKey, salt, params);
  return { envelope, derivedKey, salt };
}

export function validateEnvelope(raw: unknown): EncryptedVaultEnvelope {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Invalid vault file format');
  }
  const env = raw as Partial<EncryptedVaultEnvelope>;
  if (
    env.magic !== 'OMNITERM_VAULT' ||
    env.version !== 1 ||
    env.kdf?.algorithm !== 'scrypt' ||
    env.cipher?.algorithm !== 'aes-256-gcm' ||
    typeof env.kdf.salt !== 'string' ||
    typeof env.cipher.iv !== 'string' ||
    typeof env.cipher.authTag !== 'string' ||
    typeof env.ciphertext !== 'string'
  ) {
    throw new Error('Unsupported or corrupted OmniTerm vault envelope');
  }
  return env as EncryptedVaultEnvelope;
}

export function decryptVaultWithKey(
  envelope: EncryptedVaultEnvelope,
  derivedKey: Buffer
): VaultPayload {
  const validated = validateEnvelope(envelope);
  const iv = Buffer.from(validated.cipher.iv, 'base64');
  const authTag = Buffer.from(validated.cipher.authTag, 'base64');
  const ciphertext = Buffer.from(validated.ciphertext, 'base64');
  const aad = buildAad(
    validated.magic,
    validated.version,
    validated.kdf,
    validated.cipher.iv
  );

  const decipher = crypto.createDecipheriv('aes-256-gcm', derivedKey, iv, {
    authTagLength: 16,
  });
  decipher.setAAD(aad);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  try {
    const parsed = JSON.parse(decrypted.toString('utf8')) as VaultPayload;
    return {
      version: parsed.version ?? 1,
      sshConnections: Array.isArray(parsed.sshConnections) ? parsed.sshConnections : [],
      rdpConnections: Array.isArray(parsed.rdpConnections) ? parsed.rdpConnections : [],
      secrets: Array.isArray(parsed.secrets) ? parsed.secrets : [],
      tunnels: Array.isArray(parsed.tunnels) ? parsed.tunnels : [],
      trustedHostKeys: Array.isArray(parsed.trustedHostKeys) ? parsed.trustedHostKeys : [],
    };
  } finally {
    zeroBuffer(decrypted);
  }
}

export function decryptVaultWithPassword(
  envelope: EncryptedVaultEnvelope,
  masterPassword: string
): { payload: VaultPayload; derivedKey: Buffer; salt: Buffer } {
  const validated = validateEnvelope(envelope);
  const salt = Buffer.from(validated.kdf.salt, 'base64');
  const derivedKey = deriveKey(masterPassword, salt, {
    N: validated.kdf.N,
    r: validated.kdf.r,
    p: validated.kdf.p,
    keyLen: 32,
  });
  try {
    const payload = decryptVaultWithKey(validated, derivedKey);
    return { payload, derivedKey, salt };
  } catch (err) {
    zeroBuffer(derivedKey);
    throw err;
  }
}

export function computeHostKeyFingerprint(keyBuffer: Buffer): string {
  const digest = crypto.createHash('sha256').update(keyBuffer).digest('base64');
  return `SHA256:${digest.replace(/=+$/, '')}`;
}
