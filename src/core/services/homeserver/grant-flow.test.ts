import { webcrypto } from 'node:crypto';
import type { GrantAuthFlow, Pubky } from '@synonymdev/pubky';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP_CAPABILITIES } from '@/config/auth';
import { createAuthApprovalMismatchError, isAuthApprovalMismatchError } from '@/libs/error/auth-flow-canceled';
import { asOpaque } from '@/test-utils/type-assertions';
import { createTestWebLocks } from '@/test-utils/web-locks';
import { type GrantFlowRequest, GrantFlowService } from './grant-flow';

const approvals = vi.hoisted(() => ({ next: undefined as Promise<never> | undefined }));
vi.mock('@/config/network', async (original) => ({
  ...(await original<typeof import('@/config/network')>()),
  getHomeserver: () => '5a1diz4pghi47ywdfyfzpit5f3bdomzt4pugpbmq4rngdd4iub4y',
}));
vi.mock('./homeserver.utils', () => ({
  createCancelableAuthApproval: () => ({ awaitApproval: approvals.next ?? new Promise(() => {}), cancel: vi.fn() }),
}));
const savedKey = 'pubky-app-pending-grant-v1';
const request: GrantFlowRequest = { purpose: 'signin', capabilities: APP_CAPABILITIES, generation: 'generation' };
const makeFlow = (mode: 'local' | 'delegated' = 'delegated') =>
  asOpaque<GrantAuthFlow>({
    authorizationUrl: 'pubkyauth://grant',
    free: vi.fn(),
    saveDelegated: vi.fn(() => {
      if (mode === 'local') throw new Error('Local mode');
      return 'delegated-state';
    }),
    saveLocal: vi.fn(() => 'local-state'),
  });
function makeSdk(flow = makeFlow()) {
  return asOpaque<Pubky>({
    startGrantAuthFlow: vi.fn().mockResolvedValue(flow),
    resumeDelegatedGrantAuthFlow: vi.fn().mockResolvedValue(flow),
    resumeGrantAuthFlow: vi.fn().mockReturnValue(flow),
  });
}
beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  Object.defineProperty(navigator, 'locks', { configurable: true, value: createTestWebLocks() });
  sessionStorage.clear();
  GrantFlowService.clear();
});
afterEach(() => {
  approvals.next = undefined;
  vi.restoreAllMocks();
  GrantFlowService.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('pending Ring grant flow', () => {
  it.each(['local', 'delegated'] as const)(
    'saves the actual %s mode before displaying a link and resumes with the matching SDK method',
    async (mode) => {
      const sdk = makeSdk(makeFlow(mode));
      const first = await GrantFlowService.start(sdk, request);
      const record = JSON.parse(sessionStorage.getItem(savedKey)!);
      expect(record.mode).toBe(mode);
      expect(first.flowId).toBe(record.id);
      const resumed = await GrantFlowService.start(sdk, request);
      expect(resumed.flowId).toBe(first.flowId);
      expect(sdk.startGrantAuthFlow).toHaveBeenCalledOnce();
      expect(mode === 'delegated' ? sdk.resumeDelegatedGrantAuthFlow : sdk.resumeGrantAuthFlow).toHaveBeenCalledWith(
        `${mode}-state`,
      );
    },
  );
  it.each([
    { generation: 'new-generation' },
    { purpose: 'upgrade' as const },
    { capabilities: '/pub/pubky.app/:rw,/priv/social/:rw' as const },
    { expectedPubky: 'another-account' },
    { expectedSigner: 'another-account' },
    { purpose: 'signup' as const, inviteCode: 'invite' },
    { fresh: true },
    { xCallback: { xSource: 'Pubky', xSuccess: 'https://app.example/passport/return?attempt=2' } },
  ])('discards a pending flow when its context changes: %j', async (change) => {
    const sdk = makeSdk();
    await GrantFlowService.start(sdk, request);
    await GrantFlowService.start(sdk, { ...request, ...change });
    expect(sdk.startGrantAuthFlow).toHaveBeenCalledTimes(2);
    expect(sdk.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
  });
  it('passes the expected signer to the SDK only when the request names one', async () => {
    const sdk = makeSdk();
    await GrantFlowService.start(sdk, { ...request, purpose: 'upgrade', expectedSigner: 'signed-in-pubky' });
    expect(sdk.startGrantAuthFlow).toHaveBeenLastCalledWith(
      APP_CAPABILITIES,
      expect.anything(),
      expect.objectContaining({ expectedSigner: 'signed-in-pubky' }),
    );
    await GrantFlowService.start(sdk, { ...request, fresh: true });
    expect(sdk.startGrantAuthFlow).toHaveBeenLastCalledWith(
      APP_CAPABILITIES,
      expect.anything(),
      expect.not.objectContaining({ expectedSigner: expect.anything() }),
    );
  });
  it('does not resume a hinted flow for a request without the hint', async () => {
    const sdk = makeSdk();
    await GrantFlowService.start(sdk, { ...request, expectedSigner: 'signed-in-pubky' });
    await GrantFlowService.start(sdk, request);
    expect(sdk.startGrantAuthFlow).toHaveBeenCalledTimes(2);
    expect(sdk.startGrantAuthFlow).toHaveBeenLastCalledWith(
      APP_CAPABILITIES,
      expect.anything(),
      expect.not.objectContaining({ expectedSigner: expect.anything() }),
    );
    expect(sdk.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
  });
  it('returns the validated session relay used to start or resume the grant flow', async () => {
    const sdk = makeSdk();
    const started = await GrantFlowService.start(sdk, request);
    expect(started.relay).toBeTruthy();
    expect(sdk.startGrantAuthFlow).toHaveBeenCalledWith(
      request.capabilities,
      expect.anything(),
      expect.objectContaining({ relay: started.relay }),
    );

    const resumed = await GrantFlowService.start(sdk, request);
    expect(resumed.relay).toBe(started.relay);
  });
  it('passes Passport callbacks to the SDK and binds resume to the popup attempt', async () => {
    const sdk = makeSdk();
    const xCallback = { xSource: 'Pubky', xSuccess: 'https://app.example/passport/return?attempt=1' };
    await GrantFlowService.start(sdk, { ...request, xCallback });
    expect(sdk.startGrantAuthFlow).toHaveBeenCalledWith(
      request.capabilities,
      expect.anything(),
      expect.objectContaining({ xCallback }),
    );
    await GrantFlowService.start(sdk, request);
    expect(sdk.startGrantAuthFlow).toHaveBeenCalledTimes(2);
    expect(sdk.resumeDelegatedGrantAuthFlow).not.toHaveBeenCalled();
  });
  it('asks every signer for a signed approval, which carries the encryption keys the user grants', async () => {
    const sdk = makeSdk();
    await GrantFlowService.start(sdk, request);
    await GrantFlowService.start(sdk, { ...request, purpose: 'signup', inviteCode: 'invite', fresh: true });
    await GrantFlowService.start(sdk, { ...request, purpose: 'upgrade', fresh: true });
    await GrantFlowService.start(sdk, { ...request, fresh: true, xCallback: { xSource: 'Pubky' } });

    expect(sdk.startGrantAuthFlow).toHaveBeenCalledTimes(4);
    for (const call of vi.mocked(sdk.startGrantAuthFlow).mock.calls) {
      expect(call[2]).toMatchObject({ approvalFormat: 'signedApprovalV1' });
    }
  });
  it('uses signedApprovalV1 for passkey flows and never writes flow key material to sessionStorage', async () => {
    const sdk = makeSdk();
    await GrantFlowService.start(sdk, request);
    expect(sessionStorage.getItem(savedKey)).not.toBeNull();

    await GrantFlowService.start(sdk, { ...request, fresh: true, passkey: true });

    expect(sdk.startGrantAuthFlow).toHaveBeenLastCalledWith(
      request.capabilities,
      expect.anything(),
      expect.objectContaining({ approvalFormat: 'signedApprovalV1' }),
    );
    expect(sessionStorage.getItem(savedKey)).toBeNull();

    await GrantFlowService.start(sdk, { ...request, fresh: true, passkey: true, expectedSigner: 'expected-pubky' });

    expect(sdk.startGrantAuthFlow).toHaveBeenLastCalledWith(
      request.capabilities,
      expect.anything(),
      expect.objectContaining({ approvalFormat: 'signedApprovalV1', expectedSigner: 'expected-pubky' }),
    );
    expect(sessionStorage.getItem(savedKey)).toBeNull();
  });
  it('does not duplicate a plaintext invite in binding metadata', async () => {
    const sdk = makeSdk();
    await GrantFlowService.start(sdk, { ...request, purpose: 'signup', inviteCode: 'private-invite' });
    const saved = JSON.parse(sessionStorage.getItem(savedKey)!);
    expect(saved.context).not.toContain('private-invite');
    expect(JSON.parse(saved.context).inviteHash).toMatch(/^[0-9a-f]{64}$/);
  });
  it('expires pending serialization after the bounded resume window', async () => {
    const sdk = makeSdk();
    await GrantFlowService.start(sdk, request);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 180_001);
    await GrantFlowService.start(sdk, request);
    expect(sdk.startGrantAuthFlow).toHaveBeenCalledTimes(2);
  });
  it('replaces malformed state without passing it to SDK resume', async () => {
    sessionStorage.setItem(savedKey, '{broken');
    const sdk = makeSdk();
    await GrantFlowService.start(sdk, request);
    expect(sdk.startGrantAuthFlow).toHaveBeenCalledOnce();
  });
  it('does not display a link when pending state cannot be saved', async () => {
    const flow = makeFlow();
    const sdk = makeSdk(flow);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('Full', 'QuotaExceededError');
    });
    await expect(GrantFlowService.start(sdk, request)).rejects.toThrow();
    expect(flow.free).toHaveBeenCalledOnce();
  });
  it('an old completion cannot clear a newer pending flow', async () => {
    const sdk = makeSdk();
    const first = await GrantFlowService.start(sdk, request);
    await GrantFlowService.start(sdk, { ...request, fresh: true });
    const saved = sessionStorage.getItem(savedKey);
    first.completeAuthFlow?.();
    expect(sessionStorage.getItem(savedKey)).toBe(saved);
  });
  describe('wrong-key approval refused by the SDK', () => {
    const hinted: GrantFlowRequest = { ...request, purpose: 'upgrade', expectedSigner: 'signed-in-pubky' };
    const refusable = () => {
      let refuse!: (error: unknown) => void;
      approvals.next = new Promise<never>((_, reject) => {
        refuse = reject;
      });
      return (error: unknown) => refuse(error);
    };

    it('discards the pending flow that owns the refused approval', async () => {
      const refuse = refusable();
      const flow = await GrantFlowService.start(makeSdk(), hinted);
      expect(sessionStorage.getItem(savedKey)).not.toBeNull();
      refuse(createAuthApprovalMismatchError('identity'));
      await expect(flow.awaitApproval).rejects.toSatisfy(isAuthApprovalMismatchError);
      expect(sessionStorage.getItem(savedKey)).toBeNull();
    });

    it('leaves a newer pending flow in place when the refusal belongs to a superseded flow', async () => {
      const sdk = makeSdk();
      const refuse = refusable();
      const first = await GrantFlowService.start(sdk, hinted);
      approvals.next = undefined;
      await GrantFlowService.start(sdk, { ...hinted, fresh: true });
      const newer = sessionStorage.getItem(savedKey);
      expect(newer).not.toBeNull();
      refuse(createAuthApprovalMismatchError('identity'));
      await expect(first.awaitApproval).rejects.toSatisfy(isAuthApprovalMismatchError);
      expect(sessionStorage.getItem(savedKey)).toBe(newer);
    });
  });
  it('cancel during asynchronous start prevents a late pending record', async () => {
    const flow = makeFlow();
    const sdk = makeSdk(flow);
    let resolve!: (flow: GrantAuthFlow) => void;
    vi.mocked(sdk.startGrantAuthFlow).mockImplementation(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const result = GrantFlowService.start(sdk, request);
    const rejected = expect(result).rejects.toMatchObject({ name: 'AuthFlowCanceled' });
    await vi.waitFor(() => expect(sdk.startGrantAuthFlow).toHaveBeenCalledOnce());
    GrantFlowService.clear();
    resolve(flow);
    await rejected;
    expect(sessionStorage.getItem(savedKey)).toBeNull();
    expect(flow.free).toHaveBeenCalledOnce();
  });
});

it('replaces pending authorization only when its delegated signing key is permanently missing', async () => {
  const sdk = makeSdk();
  await GrantFlowService.start(sdk, request);
  const original = sessionStorage.getItem(savedKey);
  vi.mocked(sdk.resumeDelegatedGrantAuthFlow).mockRejectedValueOnce(
    Object.assign(new Error('Delegated grant key not found: gone'), { name: 'ClientStateError' }),
  );
  await GrantFlowService.start(sdk, request);
  expect(sdk.startGrantAuthFlow).toHaveBeenCalledTimes(2);
  expect(sessionStorage.getItem(savedKey)).not.toBe(original);
});

it('keeps pending credentials after a transient SDK key-store read failure', async () => {
  const sdk = makeSdk();
  await GrantFlowService.start(sdk, request);
  const original = sessionStorage.getItem(savedKey);
  vi.mocked(sdk.resumeDelegatedGrantAuthFlow).mockRejectedValueOnce(
    Object.assign(new Error('IndexedDB could not be opened'), { name: 'ClientStateError' }),
  );
  await expect(GrantFlowService.start(sdk, request)).rejects.toThrow();
  expect(sessionStorage.getItem(savedKey)).toBe(original);
  await GrantFlowService.start(sdk, request);
  expect(sdk.startGrantAuthFlow).toHaveBeenCalledOnce();
});

it.each(['local', 'delegated'] as const)(
  'replaces malformed %s SDK payloads without retaining a broken resume',
  async (mode) => {
    const sdk = makeSdk(makeFlow(mode));
    await GrantFlowService.start(sdk, request);
    const original = sessionStorage.getItem(savedKey);
    const error = Object.assign(new Error('invalid serialization'), { name: 'InvalidInput' });
    if (mode === 'local')
      vi.mocked(sdk.resumeGrantAuthFlow).mockImplementationOnce(() => {
        throw error;
      });
    else vi.mocked(sdk.resumeDelegatedGrantAuthFlow).mockRejectedValueOnce(error);
    await GrantFlowService.start(sdk, request);
    expect(sdk.startGrantAuthFlow).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem(savedKey)).not.toBe(original);
  },
);
