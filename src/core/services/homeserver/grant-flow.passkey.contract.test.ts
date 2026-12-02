import {
  createCipheriv,
  createHmac,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  sign as signEd25519,
  webcrypto,
} from 'node:crypto';
import { Keypair, Pubky, PublicKey, SigninGrantDeepLink } from '@synonymdev/pubky';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CAPABILITIES } from '@/config/auth';
import { getDefaultHttpRelay } from '@/config/network';
import { isAppError } from '@/libs/error/error.utils';
import { createTestWebLocks } from '@/test-utils/web-locks';
import { GrantFlowService } from './grant-flow';

// Public signed routing fixtures: zero-seed user -> one-seed homeserver -> legacy-cookie.test.
// Byte-identical to grant-flow.recovery.contract.test.ts and session-store.contract.test.ts.
const USER = '8pinxxgqs41n4aididenw5apqp1urfmzdztr8jt4abrkdn435ewo';
const HOMESERVER = 'tkrq8zmwb8a3m9k15csu3q17qmfgqnp9dskbrg9uq1rydpyxp7qy';
const USER_SEED = new Uint8Array(32);
const ATTACKER_SEED = new Uint8Array(32).fill(1);
const routingPackets: Record<string, string> = {
  [USER]:
    'XTDocF4Xf6HpVOBIowal9ggCGKv383XHTY9OHqmQRvRPd+0uJDBTxrKwIUzoaERgl/4+DWme0M3YTe3XfM1wBAAGZRcomIAAAACAAAAAAAEAAAAABl9wdWJreTQ4cGlueHhncXM0MW40YWlkaWRlbnc1YXBxcDF1cmZtemR6dHI4anQ0YWJya2RuNDM1ZXdvAABBAAEAAA4QADgAADR0a3JxOHptd2I4YTNtOWsxNWNzdTNxMTdxbWZncW5wOWRza2JyZzl1cTFyeWRweXhwN3F5AA==',
  [HOMESERVER]:
    'FSgcCvQf4IDHyAtpTkQvSSCN3RsLYv7QC1vNT3qOf9nhNFbL89xLKYGT7LAfAeBLX723CTWU1v5jzB2PCWZnDwAGZRcomIAAAACAAAAAAAEAAAAANHRrcnE4em13YjhhM205azE1Y3N1M3ExN3FtZmdxbnA5ZHNrYnJnOXVxMXJ5ZHB5eHA3cXkAAEEAAQAADhAAFgABDWxlZ2FjeS1jb29raWUEdGVzdAA=',
};

const X25519_SPKI_PREFIX = Buffer.from('302a300506032b656e032100', 'hex');
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const HPKE_WIRE_PREFIX = Buffer.from('pubky-hpke-v1\0');
const HPKE_INFO = Buffer.from('pubky-grant-approval-hpke-v1');
const KEM_SUITE_ID = Buffer.from([0x4b, 0x45, 0x4d, 0x00, 0x20]); // "KEM" || 0x0020 (X25519-HKDF-SHA256)
const HPKE_SUITE_ID = Buffer.from([0x48, 0x50, 0x4b, 0x45, 0x00, 0x20, 0x00, 0x01, 0x00, 0x03]); // "HPKE" || KEM || KDF || ChaCha20Poly1305

const hmacSha256 = (key: Buffer, data: Buffer): Buffer => createHmac('sha256', key).update(data).digest();

const labeledExtract = (suiteId: Buffer, salt: Buffer, label: string, ikm: Buffer): Buffer => {
  const effectiveSalt = salt.length > 0 ? salt : Buffer.alloc(32, 0);
  return hmacSha256(effectiveSalt, Buffer.concat([Buffer.from('HPKE-v1'), suiteId, Buffer.from(label), ikm]));
};

const labeledExpand = (suiteId: Buffer, prk: Buffer, label: string, info: Buffer, length: number): Buffer => {
  const len = Buffer.alloc(2);
  len.writeUInt16BE(length, 0);
  const labeledInfo = Buffer.concat([len, Buffer.from('HPKE-v1'), suiteId, Buffer.from(label), info, Buffer.from([1])]);
  return hmacSha256(prk, labeledInfo).subarray(0, length);
};

/**
 * RFC 9180 Base-mode single-shot HPKE seal matching `pubky-sdk/src/actors/auth/grant/approval_encryption.rs`
 * (X25519-HKDF-SHA256, HKDF-SHA256, ChaCha20Poly1305, empty AAD).
 */
function sealHpkeApproval(recipientPublicKey: Uint8Array, plaintext: string): Uint8Array<ArrayBuffer> {
  const pkR = createPublicKey({
    key: Buffer.concat([X25519_SPKI_PREFIX, Buffer.from(recipientPublicKey)]),
    format: 'der',
    type: 'spki',
  });
  const ephemeral = generateKeyPairSync('x25519');
  const enc = ephemeral.publicKey.export({ format: 'der', type: 'spki' }).subarray(-32);
  const dh = diffieHellman({ privateKey: ephemeral.privateKey, publicKey: pkR });
  const kemContext = Buffer.concat([enc, Buffer.from(recipientPublicKey)]);
  const eaePrk = labeledExtract(KEM_SUITE_ID, Buffer.alloc(0), 'eae_prk', dh);
  const sharedSecret = labeledExpand(KEM_SUITE_ID, eaePrk, 'shared_secret', kemContext, 32);

  const pskIdHash = labeledExtract(HPKE_SUITE_ID, Buffer.alloc(0), 'psk_id_hash', Buffer.alloc(0));
  const infoHash = labeledExtract(HPKE_SUITE_ID, Buffer.alloc(0), 'info_hash', HPKE_INFO);
  const scheduleContext = Buffer.concat([Buffer.from([0x00]), pskIdHash, infoHash]);
  const secret = labeledExtract(HPKE_SUITE_ID, sharedSecret, 'secret', Buffer.alloc(0));
  const key = labeledExpand(HPKE_SUITE_ID, secret, 'key', scheduleContext, 32);
  const nonce = labeledExpand(HPKE_SUITE_ID, secret, 'base_nonce', scheduleContext, 12);

  const cipher = createCipheriv('chacha20-poly1305', key, nonce, { authTagLength: 16 });
  const encrypted = Buffer.concat([cipher.update(Buffer.from(plaintext, 'utf8')), cipher.final(), cipher.getAuthTag()]);
  const wire = Buffer.concat([HPKE_WIRE_PREFIX, enc, encrypted]);
  return new Uint8Array(wire.buffer.slice(wire.byteOffset, wire.byteOffset + wire.byteLength));
}

function signJws(seed: Uint8Array, typ: string, payload: unknown): string {
  const header = Buffer.from(JSON.stringify({ alg: 'EdDSA', typ })).toString('base64url');
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signingInput = `${header}.${body}`;
  const key = createPrivateKey({
    key: Buffer.concat([ED25519_PKCS8_PREFIX, Buffer.from(seed)]),
    format: 'der',
    type: 'pkcs8',
  });
  const signature = signEd25519(null, Buffer.from(signingInput), key).toString('base64url');
  return `${signingInput}.${signature}`;
}

type GrantClaims = {
  iss: string;
  cnf: string;
  client_id: string;
  caps: string[];
  jti: string;
  iat: number;
  exp: number;
};
const decodeClaims = (jws: string): GrantClaims => JSON.parse(Buffer.from(jws.split('.')[1], 'base64url').toString());
const response = (url: string, body: BodyInit | null) =>
  Object.defineProperty(new Response(body, { headers: { 'Content-Type': 'application/json' } }), 'url', { value: url });

function buildSignedApprovalV1(
  authorizationUrl: string,
  options: {
    issuerPubky?: string;
    grantSignerSeed?: Uint8Array;
    envelopeSignerSeed?: Uint8Array;
  } = {},
): { grantJws: string; approvalJws: string; epk: Uint8Array } {
  const parsed = SigninGrantDeepLink.parse(authorizationUrl);
  try {
    const epk = parsed.ephemeralPublicKey;
    if (!epk) throw new Error('Expected HPKE ephemeral public key on signedApprovalV1 link');
    const now = Math.floor(Date.now() / 1_000);
    const claims: GrantClaims = {
      iss: options.issuerPubky ?? USER,
      client_id: parsed.clientId,
      caps: parsed.capabilities.split(','),
      cnf: parsed.clientPublicKey.z32(),
      jti: Buffer.from(webcrypto.getRandomValues(new Uint8Array(16))).toString('base64url'),
      iat: now,
      exp: now + 3_600,
    };
    const grantJws = signJws(options.grantSignerSeed ?? USER_SEED, 'pubky-grant', claims);
    const envelope = {
      version: 'v1',
      grant: grantJws,
      encryption_keys: { version: 'v1', keys: [] },
    };
    const approvalJws = signJws(options.envelopeSignerSeed ?? USER_SEED, 'pubky-grant-approval', envelope);
    return { grantJws, approvalJws, epk: new Uint8Array(epk) };
  } finally {
    parsed.free();
  }
}

/** In-memory HTTP boundary; signing, HPKE encryption, SDK verification, PKARR and PoP remain real. */
function createRelayFixture() {
  const queued = new Map<string, ArrayBuffer>();
  const waiting = new Map<string, (body: ArrayBuffer) => void>();
  const requests: { method: string; url: string }[] = [];
  const exchanges: { grant: string; pop: string }[] = [];
  const relay = `${getDefaultHttpRelay().replace(/\/+$/, '')}/`;

  const deliver = (channelUrl: string, body: Uint8Array<ArrayBuffer>) => {
    const buffer = body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength);
    queued.set(channelUrl, buffer);
    waiting.get(channelUrl)?.(buffer);
  };

  const fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const request = input instanceof Request ? input : new Request(input, init);
    requests.push({ method: request.method, url: request.url });
    if (request.url.startsWith(relay)) {
      if (request.method === 'POST') {
        const payload = await request.arrayBuffer();
        queued.set(request.url, payload);
        waiting.get(request.url)?.(payload);
        return response(request.url, null);
      }
      if (request.method === 'DELETE') {
        queued.delete(request.url);
        return response(request.url, null);
      }
      const payload = queued.get(request.url);
      if (payload) return response(request.url, payload);
      return new Promise<Response>((resolve, reject) => {
        const onPayload = (body: ArrayBuffer) => {
          waiting.delete(request.url);
          resolve(response(request.url, body));
        };
        waiting.set(request.url, onPayload);
        const abort = () => {
          if (waiting.get(request.url) === onPayload) waiting.delete(request.url);
          reject(new DOMException('Fixture relay request aborted', 'AbortError'));
        };
        if (request.signal.aborted) abort();
        else request.signal.addEventListener('abort', abort, { once: true });
      });
    }
    const packet = routingPackets[new URL(request.url).pathname.slice(1)];
    if (packet) return response(request.url, Buffer.from(packet, 'base64'));
    const body: { grant: string; pop: string } = await request.json();
    exchanges.push(body);
    const grant = decodeClaims(body.grant);
    const [header, payload, signature] = body.pop.split('.');
    const publicKey = PublicKey.from(grant.cnf);
    try {
      const key = await crypto.subtle.importKey('raw', new Uint8Array(publicKey.toUint8Array()), 'Ed25519', false, [
        'verify',
      ]);
      expect(
        await crypto.subtle.verify(
          'Ed25519',
          key,
          Buffer.from(signature, 'base64url'),
          new TextEncoder().encode(`${header}.${payload}`),
        ),
      ).toBe(true);
    } finally {
      publicKey.free();
    }
    const now = Math.floor(Date.now() / 1_000);
    return response(
      request.url,
      JSON.stringify({
        token: 'synthetic-offline-bearer',
        session: {
          homeserver: HOMESERVER,
          pubky: grant.iss,
          client_id: grant.client_id,
          capabilities: grant.caps,
          grant_id: grant.jti,
          token_expires_at: now + 3_600,
          grant_expires_at: grant.exp,
          created_at: now,
        },
      }),
    );
  };

  return { fetch, requests, exchanges, deliver };
}

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('indexedDB', new IDBFactory());
  vi.stubGlobal('isSecureContext', true);
  Object.defineProperty(navigator, 'locks', {
    configurable: true,
    value: createTestWebLocks(),
  });
});

afterEach(() => {
  GrantFlowService.clear();
  sessionStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, 'locks');
});

describe('passkey signedApprovalV1 grant verification (real SDK 0.18.0)', () => {
  it('accepts a valid signedApprovalV1 passkey approval and keeps flow key material out of sessionStorage', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
      passkey: true,
    });
    const signer = sdk.signer(Keypair.fromSecret(USER_SEED));
    try {
      const url = new URL(flow.authorizationUrl);
      expect(url.searchParams.get('af')).toBe('v1');
      expect(url.searchParams.get('epk')).toBeTruthy();
      expect(url.searchParams.get('secret')).toBeNull();
      expect(sessionStorage.getItem('pubky-app-pending-grant-v1')).toBeNull();

      await signer.approveAuthRequest(flow.authorizationUrl);
      const session = await flow.awaitApproval;
      try {
        expect(session.info.publicKey.z32()).toBe(USER);
        expect(relay.exchanges).toHaveLength(1);
      } finally {
        session.free();
      }
    } finally {
      flow.cancelAuthFlow();
      signer.free();
    }
  });

  it('accepts an untampered HPKE-sealed signedApprovalV1 built by the test harness (control)', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
      passkey: true,
    });
    try {
      await vi.waitFor(() => expect(relay.requests.some(({ method }) => method === 'GET')).toBe(true));
      const channelUrl = relay.requests.find(({ method }) => method === 'GET')!.url;
      const { approvalJws, epk } = buildSignedApprovalV1(flow.authorizationUrl);
      relay.deliver(channelUrl, sealHpkeApproval(epk, approvalJws));

      const session = await flow.awaitApproval;
      try {
        expect(session.info.publicKey.z32()).toBe(USER);
        expect(relay.exchanges).toHaveLength(1);
      } finally {
        session.free();
      }
    } finally {
      flow.cancelAuthFlow();
    }
  });

  it('rejects a forged approval claiming the victim issuer signed with an attacker key before exchange', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
      passkey: true,
    });
    try {
      await vi.waitFor(() => expect(relay.requests.some(({ method }) => method === 'GET')).toBe(true));
      const channelUrl = relay.requests.find(({ method }) => method === 'GET')!.url;
      const { approvalJws, epk } = buildSignedApprovalV1(flow.authorizationUrl, {
        issuerPubky: USER,
        grantSignerSeed: ATTACKER_SEED,
        envelopeSignerSeed: ATTACKER_SEED,
      });
      relay.deliver(channelUrl, sealHpkeApproval(epk, approvalJws));

      const error = await flow.awaitApproval.then(
        () => null,
        (rejection: unknown) => rejection,
      );
      expect(isAppError(error)).toBe(true);
      if (isAppError(error)) {
        expect(String(error.context?.originalError)).toContain('invalid JWS signature');
      }
      expect(relay.exchanges).toHaveLength(0);
    } finally {
      flow.cancelAuthFlow();
    }
  });

  it('rejects a tampered signature byte on a signedApprovalV1 envelope before exchange', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
      passkey: true,
    });
    try {
      await vi.waitFor(() => expect(relay.requests.some(({ method }) => method === 'GET')).toBe(true));
      const channelUrl = relay.requests.find(({ method }) => method === 'GET')!.url;
      const { approvalJws, epk } = buildSignedApprovalV1(flow.authorizationUrl);
      const [header, payload, signature] = approvalJws.split('.');
      const sigBytes = Buffer.from(signature, 'base64url');
      sigBytes[0] ^= 0xff;
      const tampered = `${header}.${payload}.${sigBytes.toString('base64url')}`;
      relay.deliver(channelUrl, sealHpkeApproval(epk, tampered));

      const error = await flow.awaitApproval.then(
        () => null,
        (rejection: unknown) => rejection,
      );
      expect(isAppError(error)).toBe(true);
      if (isAppError(error)) {
        expect(String(error.context?.originalError)).toContain('invalid JWS signature');
      }
      expect(relay.exchanges).toHaveLength(0);
    } finally {
      flow.cancelAuthFlow();
    }
  });

  it('rejects an approval whose inner grant was swapped after signing before exchange', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
      passkey: true,
    });
    try {
      await vi.waitFor(() => expect(relay.requests.some(({ method }) => method === 'GET')).toBe(true));
      const channelUrl = relay.requests.find(({ method }) => method === 'GET')!.url;
      const { approvalJws, epk } = buildSignedApprovalV1(flow.authorizationUrl);
      const { grantJws: otherGrant } = buildSignedApprovalV1(flow.authorizationUrl);
      const [header, payload, signature] = approvalJws.split('.');
      const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString());
      decoded.grant = otherGrant;
      const tampered = `${header}.${Buffer.from(JSON.stringify(decoded)).toString('base64url')}.${signature}`;
      relay.deliver(channelUrl, sealHpkeApproval(epk, tampered));

      const error = await flow.awaitApproval.then(
        () => null,
        (rejection: unknown) => rejection,
      );
      expect(isAppError(error)).toBe(true);
      if (isAppError(error)) {
        expect(String(error.context?.originalError)).toContain('invalid JWS signature');
      }
      expect(relay.exchanges).toHaveLength(0);
    } finally {
      flow.cancelAuthFlow();
    }
  });

  it('rejects a bare-grant downgrade posted to a signedApprovalV1 passkey flow before exchange', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
      passkey: true,
    });
    try {
      await vi.waitFor(() => expect(relay.requests.some(({ method }) => method === 'GET')).toBe(true));
      const channelUrl = relay.requests.find(({ method }) => method === 'GET')!.url;
      const { grantJws, epk } = buildSignedApprovalV1(flow.authorizationUrl);
      relay.deliver(channelUrl, sealHpkeApproval(epk, grantJws));

      const error = await flow.awaitApproval.then(
        () => null,
        (rejection: unknown) => rejection,
      );
      expect(isAppError(error)).toBe(true);
      expect(relay.exchanges).toHaveLength(0);
    } finally {
      flow.cancelAuthFlow();
    }
  });

  it('rejects tampered HPKE ciphertext on the relay before exchange', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
      passkey: true,
    });
    try {
      await vi.waitFor(() => expect(relay.requests.some(({ method }) => method === 'GET')).toBe(true));
      const channelUrl = relay.requests.find(({ method }) => method === 'GET')!.url;
      const { approvalJws, epk } = buildSignedApprovalV1(flow.authorizationUrl);
      const sealed = sealHpkeApproval(epk, approvalJws);
      sealed[sealed.length - 1] ^= 0xff;
      relay.deliver(channelUrl, sealed);

      const error = await flow.awaitApproval.then(
        () => null,
        (rejection: unknown) => rejection,
      );
      expect(isAppError(error)).toBe(true);
      expect(relay.exchanges).toHaveLength(0);
    } finally {
      flow.cancelAuthFlow();
    }
  });

  it('includes spk in passkey reauth URLs and refuses a mismatched signer before token exchange', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const flow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
      passkey: true,
      expectedSigner: USER,
    });
    try {
      const url = new URL(flow.authorizationUrl);
      expect(url.searchParams.get('af')).toBe('v1');
      expect(url.searchParams.get('spk')).toBe(USER);

      await vi.waitFor(() => expect(relay.requests.some(({ method }) => method === 'GET')).toBe(true));
      const channelUrl = relay.requests.find(({ method }) => method === 'GET')!.url;

      // Even if a signer ignores `spk` and delivers a validly signed approval for a different key,
      // the SDK refuses it as an identity mismatch before exchanging the grant for a session.
      const attackerKeypair = Keypair.fromSecret(ATTACKER_SEED);
      let attackerPubky: string;
      try {
        attackerPubky = attackerKeypair.publicKey.z32();
      } finally {
        attackerKeypair.free();
      }
      const { approvalJws, epk } = buildSignedApprovalV1(flow.authorizationUrl, {
        issuerPubky: attackerPubky,
        grantSignerSeed: ATTACKER_SEED,
        envelopeSignerSeed: ATTACKER_SEED,
      });
      relay.deliver(channelUrl, sealHpkeApproval(epk, approvalJws));

      await expect(flow.awaitApproval).rejects.toMatchObject({
        name: 'AuthApprovalMismatch',
        reason: 'identity',
      });
      expect(relay.exchanges).toHaveLength(0);
    } finally {
      flow.cancelAuthFlow();
    }
  });

  it('exposes the 32-byte reportDecryptKey matching epk only on passkey flows', async () => {
    const relay = createRelayFixture();
    vi.stubGlobal('fetch', relay.fetch);
    const sdk = new Pubky();
    const passkeyFlow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
      passkey: true,
    });
    try {
      expect(passkeyFlow.reportDecryptKey).toBeInstanceOf(Uint8Array);
      expect(passkeyFlow.reportDecryptKey).toHaveLength(32);
      const urlEpk = new URL(passkeyFlow.authorizationUrl).searchParams.get('epk');
      expect(urlEpk).toBeTruthy();
      const privateKey = createPrivateKey({
        key: Buffer.concat([
          Buffer.from('302e020100300506032b656e04220420', 'hex'),
          Buffer.from(passkeyFlow.reportDecryptKey!),
        ]),
        format: 'der',
        type: 'pkcs8',
      });
      const derivedEpk = createPublicKey(privateKey).export({ format: 'der', type: 'spki' }).subarray(-32);
      expect(derivedEpk.toString('base64url')).toBe(urlEpk);
    } finally {
      passkeyFlow.cancelAuthFlow();
    }

    const normalFlow = await GrantFlowService.start(sdk, {
      purpose: 'signin',
      capabilities: APP_CAPABILITIES,
      generation: '',
      fresh: true,
    });
    try {
      expect(normalFlow.reportDecryptKey).toBeUndefined();
    } finally {
      normalFlow.cancelAuthFlow();
    }
  });
});
