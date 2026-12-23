import { renderHook, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StreamUserController } from '@/controllers/stream/users/users';
import { UserController } from '@/controllers/user/user';
import type { UserCountsModel } from '@/models/user/counts/userCounts';
import { useAuthStore } from '@/stores/auth/auth.store';
import { asOpaque } from '@/test-utils/type-assertions';
import { usePubchiFollowsNobody } from './usePubchiFollowsNobody';

const VIEWER = 'o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';
const MODERATION = 'nto4u7kkagk5hfjk4wgueemzy61nssic811hid1ty9u81uatmqzy';
const FRIEND = 'a1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo';

vi.mock('@/config/moderation', () => ({ getModerationId: () => MODERATION }));

function given({ list, following }: { list: string[]; following: number | null }) {
  const counts = following === null ? null : asOpaque<UserCountsModel>({ following });
  vi.spyOn(StreamUserController, 'getStreamUserIds').mockResolvedValue(list);
  vi.spyOn(UserController, 'getCounts').mockResolvedValue(counts);
  vi.spyOn(UserController, 'fetchCounts').mockResolvedValue(counts);
}

describe('usePubchiFollowsNobody', () => {
  beforeEach(() => {
    useAuthStore.setState({ currentUserPubky: VIEWER });
  });

  it.each([
    ['nobody', []],
    ['only the moderation account, which is automatic', [MODERATION]],
  ])('is true for a user who follows %s', async (_case, list) => {
    given({ list, following: list.length });
    const { result } = renderHook(() => usePubchiFollowsNobody(true));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it.each([
    ['the list has a person', { list: [FRIEND], following: 1 }],
    ['the list was never loaded but the count has someone', { list: [], following: 1 }],
    ['the counts are missing, for example offline', { list: [], following: null }],
  ])('stays false when %s', async (_case, state) => {
    given(state);
    const { result } = renderHook(() => usePubchiFollowsNobody(true));
    await waitFor(() => expect(StreamUserController.getStreamUserIds).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current).toBe(false);
  });

  it('claims nothing when the local read fails', async () => {
    given({ list: [], following: 0 });
    vi.mocked(StreamUserController.getStreamUserIds).mockRejectedValue(new Error('closed'));
    const { result } = renderHook(() => usePubchiFollowsNobody(true));
    await waitFor(() => expect(StreamUserController.getStreamUserIds).toHaveBeenCalled());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(result.current).toBe(false);
  });
});
