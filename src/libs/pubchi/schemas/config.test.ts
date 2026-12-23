import { Keypair } from '@synonymdev/pubky';
import { describe, expect, it } from 'vitest';
import { parsePubchiConfigV1 } from './config';

const owner = Keypair.random().publicKey.z32();

const valid = {
  schema: 'pubchi-config',
  version: 1,
  bot: owner,
  owner,
  updated_at: 1,
  display_name: 'Pubchi',
  tier: 'read-only',
  language: 'en',
  summary: { length: 'short', include_sources: true, include_disagreement: true },
  interests: { topics: [], excluded_topics: [] },
  proactive: { enabled: false, max_suggestions_per_day: 1, quiet_hours_utc: { start: 22, end: 7 } },
  follower_history_opt_in: false,
  brain: {
    adapter: 'vercel-ai',
    execution: 'synonym-hosted',
    provider_id: 'moonshot',
    model_id: 'kimi-k3',
    endpoint: null,
    send_public_graph_context: true,
    send_public_web_context: false,
  },
};

const selfHosted = {
  ...valid.brain,
  execution: 'self-hosted',
  provider_id: 'openai-compatible',
  endpoint: 'http://localhost:11434/v1',
};

describe('PubchiConfigV1Schema', () => {
  it('accepts a self-hosted model on its own endpoint', () => {
    expect(parsePubchiConfigV1({ ...valid, brain: selfHosted }).ok).toBe(true);
  });

  it.each([
    ['a self-hosted Moonshot model', { ...selfHosted, provider_id: 'moonshot' }],
    ['a Synonym-hosted Ollama model', { ...valid.brain, provider_id: 'ollama' }],
  ])('refuses %s, as the service does', (_name, brain) => {
    expect(parsePubchiConfigV1({ ...valid, brain }).ok).toBe(false);
  });

  it('parses the positive fixture', () => {
    expect(parsePubchiConfigV1(valid)).toEqual({ ok: true, value: valid });
  });

  it.each([
    ['hosted endpoint', { brain: { ...valid.brain, endpoint: 'https://example.com' } }],
    ['self-hosted without endpoint', { brain: { ...selfHosted, endpoint: null } }],
    ['self-hosted endpoint userinfo', { brain: { ...selfHosted, endpoint: 'https://user:pass@example.com' } }],
    ['self-hosted endpoint query', { brain: { ...selfHosted, endpoint: 'https://example.com/?api_key=secret' } }],
    ['self-hosted endpoint fragment', { brain: { ...selfHosted, endpoint: 'https://example.com/#secret' } }],
    [
      'too many topics',
      { interests: { topics: Array.from({ length: 21 }, () => ({ label: 'topic', weight: 1 })), excluded_topics: [] } },
    ],
    [
      'mnemonic-like label',
      {
        interests: {
          topics: [{ label: 'one two three four five six seven eight nine ten eleven twelve', weight: 1 }],
          excluded_topics: [],
        },
      },
    ],
    ['api key', { api_key: 'not-a-secret' }],
  ])('rejects %s', (_name, change) => {
    expect(parsePubchiConfigV1({ ...valid, ...change })).toMatchObject({ ok: false });
  });

  it('preserves unknown members and ext', () => {
    expect(
      parsePubchiConfigV1({ ...valid, future_field: { enabled: true }, ext: { badge: { color: 'orange' } } }),
    ).toEqual({
      ok: true,
      value: { ...valid, future_field: { enabled: true }, ext: { badge: { color: 'orange' } } },
    });
  });

  it('keeps a field that a newer version added inside a group', () => {
    const newer = {
      ...valid,
      summary: { ...valid.summary, tone: 'dry' },
      interests: { topics: [{ label: 'rust', weight: 2, since: 1 }], excluded_topics: [], muted: [] },
      proactive: {
        ...valid.proactive,
        channel: 'push',
        quiet_hours_utc: { ...valid.proactive.quiet_hours_utc, days: ['sat'] },
      },
      brain: { ...valid.brain, temperature: 0.2 },
    };
    expect(parsePubchiConfigV1(newer)).toEqual({ ok: true, value: newer });
  });

  it.each([
    ['summary', { ...valid.summary, api_key: 'x' }],
    ['brain', { ...valid.brain, note: 'sk-abcdefghijklmnopqrstuvwxyz' }],
  ])('still refuses a secret in an unknown field of %s', (group, value) => {
    expect(parsePubchiConfigV1({ ...valid, [group]: value })).toMatchObject({ ok: false, code: 'FORBIDDEN_SECRET' });
  });

  it('rejects a forbidden-shaped value inside ext', () => {
    expect(parsePubchiConfigV1({ ...valid, ext: { credential: 'sk-abcdefghijklmnopqrstuvwxyz' } })).toMatchObject({
      ok: false,
      code: 'FORBIDDEN_SECRET',
    });
  });
});
