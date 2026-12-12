import { describe, expect, it } from 'vitest';
import {
  computeHostKeyFingerprint,
  createEmptyVaultPayload,
  decryptVaultWithPassword,
  encryptVaultWithKey,
  encryptVaultWithPassword,
  zeroBuffer,
} from '../src/main/crypto/vaultCrypto';
import { parseSshConfigText } from '../src/main/vault/sshConfigParser';
import {
  collectLeaves,
  removeLeaf,
  splitLeaf,
  updateSplitRatio,
} from '../src/renderer/store/splitTree';
import type { PaneLeaf, VaultPayload } from '../src/shared/types';

// Use lower N in unit tests for fast execution while testing identical AES-256-GCM + AAD logic
const TEST_KDF = { N: 16384, r: 8, p: 1, keyLen: 32 as const };

describe('OmniTerm Vault Cryptography (AES-256-GCM + scrypt)', () => {
  const samplePayload: VaultPayload = {
    ...createEmptyVaultPayload(),
    sshConnections: [
      {
        id: 'ssh-1',
        name: 'Prod DB Bastion',
        group: 'Production',
        tags: ['prod', 'eu-central'],
        color: '#7aa2f7',
        host: '10.42.99.201',
        port: 2222,
        username: 'opsadmin',
        authMethod: 'password',
        password: 'SuperSecret!Password#2026',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    secrets: [
      {
        id: 'sec-1',
        title: 'Stripe Live Key',
        category: 'api_token',
        group: 'Payments',
        tags: ['billing'],
        hostOrUrl: 'https://api.stripe.com',
        username: 'acct_live_999',
        password: 'sk_live_very_secret_token_value',
        customFields: [{ key: 'REGION', value: 'eu-west-1', secret: false }],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
  };

  it('encrypts all sensitive fields (hosts, IPs, logins, passwords) with zero plaintext leakage', () => {
    const { envelope, derivedKey, salt } = encryptVaultWithPassword(
      samplePayload,
      'MasterPass!98765',
      TEST_KDF
    );

    const serialized = JSON.stringify(envelope);
    expect(serialized).not.toContain('10.42.99.201');
    expect(serialized).not.toContain('opsadmin');
    expect(serialized).not.toContain('SuperSecret!Password#2026');
    expect(serialized).not.toContain('sk_live_very_secret_token_value');
    expect(serialized).not.toContain('Prod DB Bastion');

    const decrypted = decryptVaultWithPassword(envelope, 'MasterPass!98765');
    expect(decrypted.payload).toEqual(samplePayload);

    zeroBuffer(derivedKey);
    zeroBuffer(salt);
    zeroBuffer(decrypted.derivedKey);
    expect(derivedKey.every((b) => b === 0)).toBe(true);
  });

  it('produces unique IV and ciphertext on repeated writes with the same key', () => {
    const { envelope: env1, derivedKey, salt } = encryptVaultWithPassword(
      samplePayload,
      'MasterPass!98765',
      TEST_KDF
    );
    const env2 = encryptVaultWithKey(samplePayload, derivedKey, salt, TEST_KDF);

    expect(env1.cipher.iv).not.toBe(env2.cipher.iv);
    expect(env1.ciphertext).not.toBe(env2.ciphertext);
    zeroBuffer(derivedKey);
  });

  it('rejects wrong master password', () => {
    const { envelope, derivedKey } = encryptVaultWithPassword(
      samplePayload,
      'CorrectMaster#2026',
      TEST_KDF
    );
    zeroBuffer(derivedKey);

    expect(() => decryptVaultWithPassword(envelope, 'WrongMaster#2026')).toThrow();
  });

  it('detects tampering with ciphertext, authTag, or AAD header parameters', () => {
    const { envelope, derivedKey } = encryptVaultWithPassword(
      samplePayload,
      'TamperTest#2026',
      TEST_KDF
    );
    zeroBuffer(derivedKey);

    // Tamper ciphertext byte
    const rawCipher = Buffer.from(envelope.ciphertext, 'base64');
    rawCipher[0] ^= 0xff;
    const tamperedCipher = {
      ...envelope,
      ciphertext: rawCipher.toString('base64'),
    };
    expect(() => decryptVaultWithPassword(tamperedCipher, 'TamperTest#2026')).toThrow();

    // Tamper KDF metadata protected by AAD
    const tamperedAad = {
      ...envelope,
      kdf: { ...envelope.kdf, p: 2 },
    };
    expect(() => decryptVaultWithPassword(tamperedAad, 'TamperTest#2026')).toThrow();
  });

  it('computes deterministic SHA256 SSH host key fingerprints', () => {
    const fp = computeHostKeyFingerprint(Buffer.from('test-ssh-host-key'));
    expect(fp.startsWith('SHA256:')).toBe(true);
    expect(fp).toBe(computeHostKeyFingerprint(Buffer.from('test-ssh-host-key')));
  });
});

describe('SSH Config Parser', () => {
  it('parses ~/.ssh/config hosts while skipping wildcard patterns', () => {
    const cfg = `
      # Comment line
      Host *
        ServerAliveInterval 60

      Host prod-web
        HostName 203.0.113.10
        Port 2200
        User deploy
        IdentityFile ~/.ssh/id_ed25519

      Host staging-api
        HostName staging.example.internal
        User ubuntu
    `;

    const parsed = parseSshConfigText(cfg);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({
      alias: 'prod-web',
      hostName: '203.0.113.10',
      port: 2200,
      user: 'deploy',
    });
    expect(parsed[1]).toMatchObject({
      alias: 'staging-api',
      hostName: 'staging.example.internal',
      user: 'ubuntu',
    });
  });
});

describe('Recursive Split Pane Tree', () => {
  const leafA: PaneLeaf = {
    type: 'leaf',
    paneId: 'p1',
    sessionId: 's1',
    kind: 'local',
    title: 'PowerShell',
    color: '#7aa2f7',
    status: 'connected',
  };
  const leafB: PaneLeaf = {
    type: 'leaf',
    paneId: 'p2',
    sessionId: 's2',
    kind: 'ssh',
    title: 'prod-01',
    color: '#9ece6a',
    status: 'connected',
  };

  it('splits, resizes, and removes panes cleanly', () => {
    const split = splitLeaf(leafA, 'p1', 'horizontal', leafB, 'split-1');
    expect(collectLeaves(split).map((l) => l.paneId)).toEqual(['p1', 'p2']);

    const resized = updateSplitRatio(split, 'split-1', 0.99);
    expect(resized.type === 'split' && resized.ratio).toBe(0.85);

    const collapsed = removeLeaf(resized, 'p1');
    expect(collapsed).toEqual(leafB);
  });
});
