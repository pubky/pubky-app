import { fakeOwner } from 'pubky-social-specs/testing';
import { describe, expect, it, vi } from 'vitest';
import { ModerationDecisionService } from '@/services/moderation-decision/moderation-decision';
import { ModerationDecisionApplication } from './moderation-decision';

vi.mock('@/services/moderation-decision/moderation-decision', () => ({
  ModerationDecisionService: { fetchDecisions: vi.fn() },
}));

const ALICE = fakeOwner(1);

describe('ModerationDecisionApplication.fetchDecisions', () => {
  it('returns what the service read and forwards pubky and generation', async () => {
    vi.mocked(ModerationDecisionService.fetchDecisions).mockResolvedValue({ status: 'ready', decisions: [] });

    await expect(ModerationDecisionApplication.fetchDecisions(ALICE, 'gen-1')).resolves.toEqual({
      status: 'ready',
      decisions: [],
    });
    expect(ModerationDecisionService.fetchDecisions).toHaveBeenCalledWith(ALICE, 'gen-1');
  });

  it('returns an unavailable service as a value', async () => {
    vi.mocked(ModerationDecisionService.fetchDecisions).mockResolvedValue({ status: 'unavailable' });

    await expect(ModerationDecisionApplication.fetchDecisions(ALICE)).resolves.toEqual({ status: 'unavailable' });
    expect(ModerationDecisionService.fetchDecisions).toHaveBeenCalledWith(ALICE, undefined);
  });
});
