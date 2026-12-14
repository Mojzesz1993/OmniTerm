import { describe, expect, it } from 'vitest';
import {
  buildRDCleanPathError,
  buildRDCleanPathRequest,
  buildRDCleanPathResponse,
  parseRDCleanPathRequest,
  parseRdpDestination,
  RDCLEANPATH_VERSION_1,
} from '../src/main/rdp/rdCleanPath';
import {
  decryptVaultWithPassword,
  encryptVaultWithPassword,
  zeroBuffer,
} from '../src/main/crypto/vaultCrypto';

describe('RDCleanPath ASN.1 DER Protocol', () => {
  it('encodes and parses RDCleanPath request PDUs accurately', () => {
    const x224 = Buffer.from([0x03, 0x00, 0x00, 0x13, 0x0e, 0xe0, 0x00, 0x00]);
    const pdu = buildRDCleanPathRequest({
      destination: '192.168.10.25:3389',
      proxyAuth: 'session-token-abc123',
      x224ConnectionRequest: x224,
    });

    const parsed = parseRDCleanPathRequest(pdu);
    expect(parsed.version).toBe(RDCLEANPATH_VERSION_1);
    expect(parsed.destination).toBe('192.168.10.25:3389');
    expect(parsed.proxyAuth).toBe('session-token-abc123');
    expect(parsed.x224ConnectionRequest.equals(x224)).toBe(true);
  });

  it('builds valid DER response & error PDUs with SEQUENCE outer tag', () => {
    const resp = buildRDCleanPathResponse(
      '10.0.0.15:3389',
      Buffer.from([0x03, 0x00, 0x00, 0x0b]),
      [Buffer.from([0x30, 0x82, 0x01, 0x0a])]
    );
    expect(resp[0]).toBe(0x30); // ASN.1 SEQUENCE

    const errPdu = buildRDCleanPathError(1, 502);
    expect(errPdu[0]).toBe(0x30);
  });

  it('parses IPv4, hostname, and IPv6 RDP destinations with default port 3389', () => {
    expect(parseRdpDestination('win-srv.local')).toEqual({ host: 'win-srv.local', port: 3389 });
    expect(parseRdpDestination('10.20.30.40:3391')).toEqual({ host: '10.20.30.40', port: 3391 });
    expect(parseRdpDestination('[::1]:3390')).toEqual({ host: '::1', port: 3390 });
    expect(parseRdpDestination('[fe80::1]')).toEqual({ host: 'fe80::1', port: 3389 });
  });

  it('opens legacy v1.0.0 vaults (without rdpConnections) seamlessly on upgrade to v1.1.0', () => {
    const legacyV100Payload = {
      version: 1,
      sshConnections: [],
      secrets: [],
      tunnels: [],
      trustedHostKeys: [],
    } as unknown as Parameters<typeof encryptVaultWithPassword>[0];

    const { envelope, derivedKey } = encryptVaultWithPassword(
      legacyV100Payload,
      'UpgradeSafe!2026',
      { N: 16384, r: 8, p: 1, keyLen: 32 }
    );
    zeroBuffer(derivedKey);

    const decrypted = decryptVaultWithPassword(envelope, 'UpgradeSafe!2026');
    zeroBuffer(decrypted.derivedKey);
    expect(Array.isArray(decrypted.payload.rdpConnections)).toBe(true);
    expect(decrypted.payload.rdpConnections).toHaveLength(0);
  });
});
