/**
 * Pure ASN.1 DER encoder/decoder for IronRDP's RDCleanPath (VERSION_1 = 3390) protocol.
 * Zero Electron dependencies so it can be unit-tested directly with Vitest.
 */

export const RDCLEANPATH_VERSION_1 = 3390; // 3389 + 1

const TAG_SEQUENCE = 0x30;
const TAG_INTEGER = 0x02;
const TAG_OCTET_STRING = 0x04;
const TAG_UTF8STRING = 0x0c;

const tagCtx = (n: number) => 0xa0 + n;

export function derEncodeLength(length: number): Buffer {
  if (length < 0x80) {
    return Buffer.from([length]);
  }
  const bytes: number[] = [];
  let temp = length;
  while (temp > 0) {
    bytes.unshift(temp & 0xff);
    temp >>= 8;
  }
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}

export function derWrap(tag: number, content: Buffer): Buffer {
  const len = derEncodeLength(content.length);
  return Buffer.concat([Buffer.from([tag]), len, content]);
}

export function derEncodeInteger(value: number): Buffer {
  if (value === 0) {
    return derWrap(TAG_INTEGER, Buffer.from([0]));
  }
  const bytes: number[] = [];
  let temp = value;
  while (temp > 0) {
    bytes.unshift(temp & 0xff);
    temp >>= 8;
  }
  if (bytes[0] & 0x80) {
    bytes.unshift(0);
  }
  return derWrap(TAG_INTEGER, Buffer.from(bytes));
}

export function derEncodeUtf8String(str: string): Buffer {
  return derWrap(TAG_UTF8STRING, Buffer.from(str, 'utf8'));
}

export function derEncodeOctetString(buf: Buffer): Buffer {
  return derWrap(TAG_OCTET_STRING, buf);
}

export function derWrapContext(tagNum: number, content: Buffer): Buffer {
  return derWrap(tagCtx(tagNum), content);
}

function derDecodeLength(buf: Buffer, offset: number): { length: number; bytesRead: number } {
  const first = buf[offset];
  if (first < 0x80) {
    return { length: first, bytesRead: 1 };
  }
  const numBytes = first & 0x7f;
  let length = 0;
  for (let i = 0; i < numBytes; i++) {
    length = (length << 8) | buf[offset + 1 + i];
  }
  return { length, bytesRead: 1 + numBytes };
}

function derDecodeTLV(
  buf: Buffer,
  offset: number
): { tag: number; value: Buffer; totalLength: number } {
  const tag = buf[offset];
  const { length, bytesRead } = derDecodeLength(buf, offset + 1);
  const headerLen = 1 + bytesRead;
  const value = buf.subarray(offset + headerLen, offset + headerLen + length);
  return { tag, value, totalLength: headerLen + length };
}

function derDecodeInteger(buf: Buffer): number {
  let val = 0;
  for (let i = 0; i < buf.length; i++) {
    val = (val << 8) | buf[i];
  }
  return val;
}

function derDecodeChildren(buf: Buffer): Array<{ tag: number; value: Buffer; totalLength: number }> {
  const children: Array<{ tag: number; value: Buffer; totalLength: number }> = [];
  let offset = 0;
  while (offset < buf.length) {
    const tlv = derDecodeTLV(buf, offset);
    children.push(tlv);
    offset += tlv.totalLength;
  }
  return children;
}

export interface ParsedRDCleanPathRequest {
  version: number;
  destination: string;
  proxyAuth: string | null;
  preconnectionBlob: string | null;
  x224ConnectionRequest: Buffer;
}

export function parseRDCleanPathRequest(data: Buffer | Uint8Array): ParsedRDCleanPathRequest {
  const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
  const outer = derDecodeTLV(buf, 0);
  if (outer.tag !== TAG_SEQUENCE) {
    throw new Error(`Expected ASN.1 SEQUENCE (0x30), got 0x${outer.tag.toString(16)}`);
  }

  const children = derDecodeChildren(outer.value);
  let version: number | null = null;
  let destination: string | null = null;
  let proxyAuth: string | null = null;
  let preconnectionBlob: string | null = null;
  let x224ConnectionRequest: Buffer | null = null;

  for (const child of children) {
    const ctxTag = child.tag & 0x1f;
    switch (ctxTag) {
      case 0: {
        const intTlv = derDecodeTLV(child.value, 0);
        version = derDecodeInteger(intTlv.value);
        break;
      }
      case 2: {
        const strTlv = derDecodeTLV(child.value, 0);
        destination = strTlv.value.toString('utf8');
        break;
      }
      case 3: {
        const strTlv = derDecodeTLV(child.value, 0);
        proxyAuth = strTlv.value.toString('utf8');
        break;
      }
      case 5: {
        const strTlv = derDecodeTLV(child.value, 0);
        preconnectionBlob = strTlv.value.toString('utf8');
        break;
      }
      case 6: {
        const octTlv = derDecodeTLV(child.value, 0);
        x224ConnectionRequest = Buffer.from(octTlv.value);
        break;
      }
      default:
        break;
    }
  }

  if (version !== RDCLEANPATH_VERSION_1) {
    throw new Error(`Unsupported RDCleanPath version: ${version} (expected ${RDCLEANPATH_VERSION_1})`);
  }
  if (!destination) {
    throw new Error('Missing destination in RDCleanPath request');
  }
  if (!x224ConnectionRequest) {
    throw new Error('Missing x224_connection_pdu in RDCleanPath request');
  }

  return {
    version,
    destination,
    proxyAuth,
    preconnectionBlob,
    x224ConnectionRequest,
  };
}

export function buildRDCleanPathRequest(params: {
  destination: string;
  proxyAuth?: string;
  x224ConnectionRequest: Buffer;
  preconnectionBlob?: string;
}): Buffer {
  const parts: Buffer[] = [];
  parts.push(derWrapContext(0, derEncodeInteger(RDCLEANPATH_VERSION_1)));
  parts.push(derWrapContext(2, derEncodeUtf8String(params.destination)));
  if (params.proxyAuth) {
    parts.push(derWrapContext(3, derEncodeUtf8String(params.proxyAuth)));
  }
  if (params.preconnectionBlob) {
    parts.push(derWrapContext(5, derEncodeUtf8String(params.preconnectionBlob)));
  }
  parts.push(derWrapContext(6, derEncodeOctetString(params.x224ConnectionRequest)));
  return derWrap(TAG_SEQUENCE, Buffer.concat(parts));
}

export function buildRDCleanPathResponse(
  serverAddr: string,
  x224Response: Buffer,
  certChain: Buffer[]
): Buffer {
  const parts: Buffer[] = [];
  parts.push(derWrapContext(0, derEncodeInteger(RDCLEANPATH_VERSION_1)));
  parts.push(derWrapContext(6, derEncodeOctetString(x224Response)));

  const certOctets = certChain.map((cert) => derEncodeOctetString(cert));
  const certSeq = derWrap(TAG_SEQUENCE, Buffer.concat(certOctets));
  parts.push(derWrapContext(7, certSeq));

  parts.push(derWrapContext(9, derEncodeUtf8String(serverAddr)));
  return derWrap(TAG_SEQUENCE, Buffer.concat(parts));
}

export function buildRDCleanPathError(errorCode: number, httpStatusCode?: number): Buffer {
  const errParts: Buffer[] = [];
  errParts.push(derWrapContext(0, derEncodeInteger(errorCode)));
  if (httpStatusCode !== undefined) {
    errParts.push(derWrapContext(1, derEncodeInteger(httpStatusCode)));
  }
  const errSeq = derWrap(TAG_SEQUENCE, Buffer.concat(errParts));

  const parts: Buffer[] = [];
  parts.push(derWrapContext(0, derEncodeInteger(RDCLEANPATH_VERSION_1)));
  parts.push(derWrapContext(1, errSeq));
  return derWrap(TAG_SEQUENCE, Buffer.concat(parts));
}

export function parseRdpDestination(destination: string): { host: string; port: number } {
  if (destination.startsWith('[')) {
    const bracketEnd = destination.indexOf(']');
    if (bracketEnd === -1) throw new Error(`Invalid IPv6 destination: ${destination}`);
    const host = destination.slice(1, bracketEnd);
    const rest = destination.slice(bracketEnd + 1);
    const port = rest.startsWith(':') ? parseInt(rest.slice(1), 10) : 3389;
    return { host, port: Number.isNaN(port) ? 3389 : port };
  }

  const lastColon = destination.lastIndexOf(':');
  if (lastColon === -1) {
    return { host: destination, port: 3389 };
  }
  const host = destination.slice(0, lastColon);
  const port = parseInt(destination.slice(lastColon + 1), 10);
  if (Number.isNaN(port)) {
    return { host: destination, port: 3389 };
  }
  return { host, port };
}
