import { describe, expect, it } from 'vitest';
import {
  APP_RUNTIME_DEFAULTS,
  MARKETPLACE_RUNTIME_DEFAULTS,
  NETWORK_RUNTIME_DEFAULTS,
  PASSPORT_RUNTIME_DEFAULTS,
  runtimeConfigValueSchema,
  runtimeEnvInputSchema,
  runtimeEnvInputSchemaWithDefaults,
  SENTRY_RUNTIME_DEFAULTS,
} from './runtime-config.schema';

const VALID_MODERATION_ID = 'euwmq57zefw5ynnkhh37b3gcmhs7g3cptdbw1doaxj1pbmzp3wro';

const VALID_ENV_INPUT = {
  nexusUrl: 'https://nexus.example.com',
  cdnUrl: 'https://nexus.example.com/static',
  homeserver: 'some-homeserver-key',
  homeserverUrl: 'https://homeserver.example.com',
  homegateUrl: 'https://homegate.example.com',
  defaultHttpRelay: 'https://relay.example.com/inbox',
  pkarrRelays: '["https://pkarr.example.com"]',
  testnet: 'true',
  deployEnv: 'production',
};

const SENTRY_ENV_INPUT = {
  sentryDsn: 'https://abc123@o123.ingest.example.com/456',
  sentryEnvironment: 'staging',
  sentryTracesSampleRate: '0.5',
  sentryReplaysSessionSampleRate: '0.25',
  sentryReplaysOnErrorSampleRate: '1',
};

const APP_ENV_INPUT = {
  notificationPollIntervalMs: '1234',
  notificationPollOnStart: 'false',
  streamFetchLimit: '25',
  maxStreamTags: '7',
  ttlPostMs: '45000',
  moderationId: VALID_MODERATION_ID,
  moderatedTags: '["spam","nudity"]',
  exchangeRateApi: 'https://rates.example.com/btc',
  plausibleDomain: 'example.com',
  plausibleScriptUrl: 'https://analytics.example.com/script.js',
  siteName: 'Example App',
  defaultUrl: 'https://app.example.com',
  pubkyRingUrl: 'https://ring.example.com',
};

describe('runtimeEnvInputSchema', () => {
  it('parses string PKARR_RELAYS and TESTNET into parsed shapes', () => {
    const parsed = runtimeEnvInputSchema.parse(VALID_ENV_INPUT);

    expect(parsed.pkarrRelays).toEqual(['https://pkarr.example.com']);
    expect(parsed.testnet).toBe(true);
    // Output must satisfy the parsed value schema.
    expect(() => runtimeConfigValueSchema.parse(parsed)).not.toThrow();
  });

  it('throws on partial config (missing a required value)', () => {
    const { testnet: _testnet, ...partial } = VALID_ENV_INPUT;
    expect(() => runtimeEnvInputSchema.parse(partial)).toThrow();
  });

  it('throws when PUBKY_RUNTIME_ENV is missing (deploy identity is required)', () => {
    const { deployEnv: _deployEnv, ...partial } = VALID_ENV_INPUT;
    expect(() => runtimeEnvInputSchema.parse(partial)).toThrow();
  });

  it('throws on an invalid PUBKY_RUNTIME_ENV value', () => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, deployEnv: 'prod' })).toThrow();
  });

  it('parses both deploy identities', () => {
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).deployEnv).toBe('production');
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, deployEnv: 'staging' }).deployEnv).toBe('staging');
  });

  it('rejects the E2E Locks stub URL in production', () => {
    const result = runtimeEnvInputSchema.safeParse({
      ...VALID_ENV_INPUT,
      e2eLocksStubUrl: 'http://lock-server.e2e.test',
    });
    expect(result.success).toBe(false);
    expect(result.error?.issues).toEqual([
      expect.objectContaining({
        path: ['e2eLocksStubUrl'],
        message: 'E2E Locks stub URL must not be set in production',
      }),
    ]);
  });

  it('accepts the E2E Locks stub URL in staging', () => {
    const parsed = runtimeEnvInputSchema.parse({
      ...VALID_ENV_INPUT,
      deployEnv: 'staging',
      e2eLocksStubUrl: 'http://lock-server.e2e.test',
    });
    expect(parsed.e2eLocksStubUrl).toBe('http://lock-server.e2e.test');
  });

  it('accepts production without the E2E Locks stub URL', () => {
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).e2eLocksStubUrl).toBeUndefined();
  });

  it('defaults the indexer sources to nexus alone', () => {
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).indexerSources).toEqual(['nexus']);
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, indexerSources: ' ' }).indexerSources).toEqual(['nexus']);
  });

  it.each([
    ['nexus', ['nexus']],
    ['local', ['local']],
    ['local,nexus', ['local', 'nexus']],
    [' local , nexus ', ['local', 'nexus']],
  ])('parses the indexer sources %j', (value, expected) => {
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, indexerSources: value }).indexerSources).toEqual(expected);
  });

  it.each(['nexus,local', 'local,local', 'remote', 'local,'])('rejects the indexer sources %j', (value) => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, indexerSources: value })).toThrow();
  });

  it('leaves the local index window to the index unless set', () => {
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).indexerWindowMs).toBeUndefined();
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, indexerWindowMs: '120000' }).indexerWindowMs).toBe(
      120_000,
    );
  });

  it.each(['0', '-5', '1.5', 'week'])('rejects the local index window %j', (value) => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, indexerWindowMs: value })).toThrow();
  });

  it('keeps the older social tree out of the local index unless set', () => {
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).indexerLegacyTree).toBeUndefined();
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, indexerLegacyTree: 'true' }).indexerLegacyTree).toBe(true);
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, indexerLegacyTree: 'false' }).indexerLegacyTree).toBe(
      false,
    );
  });

  it.each(['yes', '1', 'on'])('rejects the older social tree setting %j', (value) => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, indexerLegacyTree: value })).toThrow();
  });

  it('leaves the saved copy’s content setting unset unless given, and parses true and false', () => {
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).indexerSavedContent).toBeUndefined();
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, indexerSavedContent: 'false' }).indexerSavedContent).toBe(
      false,
    );
    expect(runtimeEnvInputSchemaWithDefaults.parse({ indexerSavedContent: 'true' }).indexerSavedContent).toBe(true);
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, indexerSavedContent: 'no' })).toThrow();
  });

  it('requires the Nexus URL only while nexus is an indexer source', () => {
    const { nexusUrl: _nexusUrl, ...withoutNexus } = VALID_ENV_INPUT;

    expect(runtimeEnvInputSchema.parse({ ...withoutNexus, indexerSources: 'local' }).nexusUrl).toBeUndefined();
    for (const indexerSources of [undefined, 'nexus', 'local,nexus']) {
      const result = runtimeEnvInputSchema.safeParse({ ...withoutNexus, indexerSources });
      expect(result.success).toBe(false);
      expect(result.error?.issues).toEqual([expect.objectContaining({ path: ['nexusUrl'] })]);
    }
  });

  it('requires the CDN URL only while nexus is an indexer source', () => {
    const { cdnUrl: _cdnUrl, ...withoutCdn } = VALID_ENV_INPUT;

    expect(runtimeEnvInputSchema.parse({ ...withoutCdn, indexerSources: 'local' }).cdnUrl).toBeUndefined();
    for (const indexerSources of [undefined, 'nexus', 'local,nexus']) {
      const result = runtimeEnvInputSchema.safeParse({ ...withoutCdn, indexerSources });
      expect(result.success).toBe(false);
      expect(result.error?.issues).toEqual([expect.objectContaining({ path: ['cdnUrl'] })]);
    }
  });

  it('runs with the local index alone and neither Nexus nor CDN URL', () => {
    const { nexusUrl: _nexusUrl, cdnUrl: _cdnUrl, ...withoutNexus } = VALID_ENV_INPUT;

    const parsed = runtimeEnvInputSchema.parse({ ...withoutNexus, indexerSources: 'local' });

    expect(parsed).toMatchObject({ indexerSources: ['local'] });
    expect(parsed.nexusUrl).toBeUndefined();
    expect(parsed.cdnUrl).toBeUndefined();
  });

  describe('defaultHttpRelay protocol hardening (PUBKY_RUNTIME_DEFAULT_HTTP_RELAY)', () => {
    it('accepts https:// relays in production and staging', () => {
      expect(
        runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, defaultHttpRelay: 'https://relay.example.com/inbox' })
          .defaultHttpRelay,
      ).toBe('https://relay.example.com/inbox');
      expect(
        runtimeEnvInputSchema.parse({
          ...VALID_ENV_INPUT,
          deployEnv: 'staging',
          defaultHttpRelay: 'https://relay.staging.example.com/inbox',
        }).defaultHttpRelay,
      ).toBe('https://relay.staging.example.com/inbox');
    });

    it.each(['http://localhost:15412/inbox/', 'http://127.0.0.1:15412/inbox', 'http://[::1]:15412/inbox'])(
      'rejects http:// localhost relay %s in production',
      (relay) => {
        const result = runtimeEnvInputSchema.safeParse({
          ...VALID_ENV_INPUT,
          deployEnv: 'production',
          defaultHttpRelay: relay,
        });
        expect(result.success).toBe(false);
        expect(result.error?.issues).toEqual([
          expect.objectContaining({
            path: ['defaultHttpRelay'],
            message: 'PUBKY_RUNTIME_DEFAULT_HTTP_RELAY must use https:// in production',
          }),
        ]);
      },
    );

    it.each(['http://localhost:15412/inbox/', 'http://127.0.0.1:15412/inbox', 'http://[::1]:15412/inbox'])(
      'allows http:// localhost relay %s in non-production',
      (relay) => {
        expect(
          runtimeEnvInputSchema.parse({
            ...VALID_ENV_INPUT,
            deployEnv: 'staging',
            defaultHttpRelay: relay,
          }).defaultHttpRelay,
        ).toBe(relay);
        expect(runtimeEnvInputSchemaWithDefaults.parse({ defaultHttpRelay: relay }).defaultHttpRelay).toBe(relay);
      },
    );

    it.each([
      'http://relay.example.com/inbox',
      'http://localhost.evil.com/inbox',
      'http://localhost@evil.com/inbox',
      'http://127.0.0.1.evil.com/inbox',
      'ftp://relay.example.com/inbox',
      'ws://localhost:15412/inbox',
    ])('rejects non-https non-localhost relay %s in all environments', (relay) => {
      expect(() =>
        runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, deployEnv: 'production', defaultHttpRelay: relay }),
      ).toThrow(/PUBKY_RUNTIME_DEFAULT_HTTP_RELAY must use https/);
      expect(() =>
        runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, deployEnv: 'staging', defaultHttpRelay: relay }),
      ).toThrow(/PUBKY_RUNTIME_DEFAULT_HTTP_RELAY must use https/);
      expect(() => runtimeEnvInputSchemaWithDefaults.parse({ defaultHttpRelay: relay })).toThrow(
        /PUBKY_RUNTIME_DEFAULT_HTTP_RELAY must use https/,
      );
      expect(() => runtimeConfigValueSchema.parse({ ...NETWORK_RUNTIME_DEFAULTS, defaultHttpRelay: relay })).toThrow(
        /PUBKY_RUNTIME_DEFAULT_HTTP_RELAY must use https/,
      );
    });
  });

  it('throws on malformed PKARR_RELAYS JSON', () => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, pkarrRelays: 'not-json' })).toThrow();
  });

  it('throws on invalid TESTNET value', () => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, testnet: 'tru' })).toThrow();
  });

  it('parses WITHOUT the optional Sentry tier (disabled DSN, defaulted rates)', () => {
    const parsed = runtimeEnvInputSchema.parse(VALID_ENV_INPUT);

    expect(parsed.sentryDsn).toBeUndefined();
    expect(parsed.sentryEnvironment).toBeUndefined();
    expect(parsed.sentryTracesSampleRate).toBe(SENTRY_RUNTIME_DEFAULTS.sentryTracesSampleRate);
    expect(parsed.sentryReplaysSessionSampleRate).toBe(SENTRY_RUNTIME_DEFAULTS.sentryReplaysSessionSampleRate);
    expect(parsed.sentryReplaysOnErrorSampleRate).toBe(SENTRY_RUNTIME_DEFAULTS.sentryReplaysOnErrorSampleRate);
    expect(parsed.moderationId).toBeUndefined();
  });

  it('parses the Sentry tier when provided (string rates become numbers)', () => {
    const parsed = runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, ...SENTRY_ENV_INPUT });

    expect(parsed.sentryDsn).toBe('https://abc123@o123.ingest.example.com/456');
    expect(parsed.sentryEnvironment).toBe('staging');
    expect(parsed.sentryTracesSampleRate).toBe(0.5);
    expect(parsed.sentryReplaysSessionSampleRate).toBe(0.25);
    expect(parsed.sentryReplaysOnErrorSampleRate).toBe(1);
  });

  it('treats an empty/whitespace DSN as unset (Sentry disabled)', () => {
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, sentryDsn: '' }).sentryDsn).toBeUndefined();
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, sentryDsn: '   ' }).sentryDsn).toBeUndefined();
  });

  it('throws on a malformed DSN (fail loud instead of silently disabling)', () => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, sentryDsn: 'not-a-url' })).toThrow();
  });

  it('throws on out-of-range sample rates', () => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, sentryTracesSampleRate: '1.5' })).toThrow();
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, sentryTracesSampleRate: 'abc' })).toThrow();
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, sentryTracesSampleRate: '0.5abc' })).toThrow();
  });

  it('accepts valid sample-rate boundaries', () => {
    expect(
      runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, sentryTracesSampleRate: '0' }).sentryTracesSampleRate,
    ).toBe(0);
    expect(
      runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, sentryTracesSampleRate: '0.5' }).sentryTracesSampleRate,
    ).toBe(0.5);
    expect(
      runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, sentryTracesSampleRate: '1' }).sentryTracesSampleRate,
    ).toBe(1);
    expect(
      runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, sentryTracesSampleRate: '1.0' }).sentryTracesSampleRate,
    ).toBe(1);
  });

  it('parses defaulted app/deployer values when provided', () => {
    const parsed = runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, ...APP_ENV_INPUT });

    expect(parsed.notificationPollIntervalMs).toBe(1234);
    expect(parsed.notificationPollOnStart).toBe(false);
    expect(parsed.streamFetchLimit).toBe(25);
    expect(parsed.maxStreamTags).toBe(7);
    expect(parsed.moderationId).toBe(VALID_MODERATION_ID);
    expect(parsed.moderatedTags).toEqual(['spam', 'nudity']);
    expect(parsed.exchangeRateApi).toBe('https://rates.example.com/btc');
    expect(parsed.siteName).toBe('Example App');
    expect(parsed.defaultUrl).toBe('https://app.example.com');
  });

  it('accepts an empty MODERATED_TAGS JSON array as no moderated tags', () => {
    const parsed = runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, moderatedTags: '[]' });

    expect(parsed.moderatedTags).toEqual([]);
  });

  it('falls back to default moderatedTags when unset or blank', () => {
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).moderatedTags).toEqual(APP_RUNTIME_DEFAULTS.moderatedTags);
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, moderatedTags: '' }).moderatedTags).toEqual(
      APP_RUNTIME_DEFAULTS.moderatedTags,
    );
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, moderatedTags: '   ' }).moderatedTags).toEqual(
      APP_RUNTIME_DEFAULTS.moderatedTags,
    );
  });

  it('treats an empty Paykit Server URL as unset, and throws on a malformed one', () => {
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, paykitServerUrl: '  ' }).paykitServerUrl).toBeUndefined();
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, paykitServerUrl: 'not-a-url' })).toThrow();
  });

  describe('region modes (PUBKY_RUNTIME_REGION_MODES)', () => {
    it('is unset by default, and blank counts as unset', () => {
      expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).regionModes).toBeUndefined();
      expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, regionModes: '   ' }).regionModes).toBeUndefined();
      expect(runtimeEnvInputSchemaWithDefaults.parse({}).regionModes).toBeUndefined();
    });

    it('accepts the launch value, a later outcome and none, trimmed', () => {
      for (const regionModes of ['EU=blocked,GB=blocked,US=blocked', 'EU=nuanced,US=open', 'none']) {
        expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, regionModes: ` ${regionModes} ` }).regionModes).toBe(
          regionModes,
        );
      }
    });

    it('throws at startup on a list the Shop would reject, instead of guessing', () => {
      for (const regionModes of ['EU', 'UK=blocked', 'EU=closed', 'US=blocked,', 'USA=blocked']) {
        expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, regionModes })).toThrow(/REGION_MODES/);
        expect(() => runtimeEnvInputSchemaWithDefaults.parse({ regionModes })).toThrow(/REGION_MODES/);
      }
    });

    it('validates the injected browser config the same way', () => {
      const parsed = runtimeEnvInputSchema.parse(VALID_ENV_INPUT);
      expect(runtimeConfigValueSchema.parse({ ...parsed, regionModes: 'US=blocked' }).regionModes).toBe('US=blocked');
      expect(() => runtimeConfigValueSchema.parse({ ...parsed, regionModes: 'US' })).toThrow(/REGION_MODES/);
    });
  });

  it('leaves the E2E Locks stub off unless a valid URL is set', () => {
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).e2eLocksStubUrl).toBeUndefined();
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, e2eLocksStubUrl: '  ' }).e2eLocksStubUrl).toBeUndefined();
    expect(
      runtimeEnvInputSchemaWithDefaults.parse({ e2eLocksStubUrl: 'http://lock-server.e2e.test' }).e2eLocksStubUrl,
    ).toBe('http://lock-server.e2e.test');
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, e2eLocksStubUrl: 'not-a-url' })).toThrow();
  });

  it('throws on invalid optional boolean values', () => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, notificationPollOnStart: 'tru' })).toThrow();
    expect(() => runtimeEnvInputSchemaWithDefaults.parse({ streamPollOnStart: 'yes' })).toThrow();
  });

  it('throws on invalid optional integer values', () => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, ttlPostMs: '123abc' })).toThrow();
    expect(() => runtimeEnvInputSchemaWithDefaults.parse({ maxStreamTags: '0' })).toThrow();
  });

  it('rejects an invalid configured moderation Pubky', () => {
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, moderationId: 'moderation-key' })).toThrow(
      'Expected a 52-character z-base-32 Pubky',
    );
  });

  it('trims a padded valid moderation Pubky before validation', () => {
    const parsed = runtimeEnvInputSchema.parse({
      ...VALID_ENV_INPUT,
      moderationId: `  ${VALID_MODERATION_ID}\n`,
    });

    expect(parsed.moderationId).toBe(VALID_MODERATION_ID);
  });
});

describe('runtimeConfigValueSchema', () => {
  it('accepts an already-parsed config object (Sentry tier optional, rates defaulted)', () => {
    const parsed = runtimeConfigValueSchema.parse(NETWORK_RUNTIME_DEFAULTS);
    expect(parsed.sentryDsn).toBeUndefined();
    expect(parsed.sentryTracesSampleRate).toBe(SENTRY_RUNTIME_DEFAULTS.sentryTracesSampleRate);
    expect(parsed.notificationPollIntervalMs).toBe(APP_RUNTIME_DEFAULTS.notificationPollIntervalMs);
    expect(parsed.moderatedTags).toEqual(APP_RUNTIME_DEFAULTS.moderatedTags);
    expect(parsed.moderationId).toBeUndefined();
  });

  it('accepts an empty moderatedTags array (no moderated tags)', () => {
    const parsed = runtimeConfigValueSchema.parse({
      ...NETWORK_RUNTIME_DEFAULTS,
      moderatedTags: [],
    });

    expect(parsed.moderatedTags).toEqual([]);
  });

  it('accepts a valid non-default moderation Pubky', () => {
    const moderationId = 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy';
    const parsed = runtimeConfigValueSchema.parse({
      ...NETWORK_RUNTIME_DEFAULTS,
      moderationId,
    });

    expect(parsed.moderationId).toBe(moderationId);
  });

  it('trims a padded valid moderation Pubky in parsed runtime values', () => {
    const parsed = runtimeConfigValueSchema.parse({
      ...NETWORK_RUNTIME_DEFAULTS,
      moderationId: `\t${VALID_MODERATION_ID} `,
    });

    expect(parsed.moderationId).toBe(VALID_MODERATION_ID);
  });

  it('rejects invalid moderation Pubkys', () => {
    expect(() =>
      runtimeConfigValueSchema.parse({ ...NETWORK_RUNTIME_DEFAULTS, moderationId: 'moderation-key' }),
    ).toThrow('Expected a 52-character z-base-32 Pubky');
    expect(() =>
      runtimeConfigValueSchema.parse({ ...NETWORK_RUNTIME_DEFAULTS, moderationId: `${VALID_MODERATION_ID}a` }),
    ).toThrow('Expected a 52-character z-base-32 Pubky');
  });

  it('accepts an already-parsed config object with the Sentry tier present', () => {
    const parsed = runtimeConfigValueSchema.parse({
      ...NETWORK_RUNTIME_DEFAULTS,
      sentryDsn: 'https://abc123@o123.ingest.example.com/456',
      sentryEnvironment: 'production',
      sentryTracesSampleRate: 0.2,
    });
    expect(parsed.sentryDsn).toBe('https://abc123@o123.ingest.example.com/456');
    expect(parsed.sentryEnvironment).toBe('production');
    expect(parsed.sentryTracesSampleRate).toBe(0.2);
  });

  it('rejects raw string inputs (proves the env/value schema split is necessary)', () => {
    // testnet as a string and pkarrRelays as a JSON string must NOT validate here.
    expect(() => runtimeConfigValueSchema.parse(VALID_ENV_INPUT)).toThrow();
  });
});

describe('runtimeEnvInputSchemaWithDefaults', () => {
  it('produces parsed defaults from fully undefined input', () => {
    const parsed = runtimeEnvInputSchemaWithDefaults.parse({});

    // Defaults must come out PARSED, not as strings.
    expect(parsed).toEqual({
      ...NETWORK_RUNTIME_DEFAULTS,
      ...SENTRY_RUNTIME_DEFAULTS,
      ...APP_RUNTIME_DEFAULTS,
      ...PASSPORT_RUNTIME_DEFAULTS,
      ...MARKETPLACE_RUNTIME_DEFAULTS,
    });
    expect(Array.isArray(parsed.pkarrRelays)).toBe(true);
    expect(typeof parsed.testnet).toBe('boolean');
    expect(parsed.moderationId).toBe(APP_RUNTIME_DEFAULTS.moderationId);
  });

  it('keeps the E2E Locks stub URL with the default (staging) deploy identity', () => {
    const parsed = runtimeEnvInputSchemaWithDefaults.parse({ e2eLocksStubUrl: 'http://lock-server.e2e.test' });
    expect(parsed.deployEnv).toBe('staging');
    expect(parsed.e2eLocksStubUrl).toBe('http://lock-server.e2e.test');
  });

  it('honors provided values over defaults', () => {
    const parsed = runtimeEnvInputSchemaWithDefaults.parse({
      nexusUrl: 'https://override.example.com',
      pkarrRelays: '["https://relay.override.com"]',
      testnet: 'true',
    });

    expect(parsed.nexusUrl).toBe('https://override.example.com');
    expect(parsed.pkarrRelays).toEqual(['https://relay.override.com']);
    expect(parsed.testnet).toBe(true);
    // Unset fields fall back to defaults.
    expect(parsed.cdnUrl).toBe(NETWORK_RUNTIME_DEFAULTS.cdnUrl);
  });

  it('defaults the deploy identity to staging and honors an explicit production override', () => {
    expect(runtimeEnvInputSchemaWithDefaults.parse({}).deployEnv).toBe('staging');
    expect(runtimeEnvInputSchemaWithDefaults.parse({ deployEnv: 'production' }).deployEnv).toBe('production');
  });

  it('uses the validated staging moderation identity when the lenient input is blank', () => {
    const parsed = runtimeEnvInputSchemaWithDefaults.parse({ moderationId: '   ' });

    expect(parsed.moderationId).toBe(APP_RUNTIME_DEFAULTS.moderationId);
  });

  it('rejects an invalid moderation identity provided to the lenient parser', () => {
    expect(() => runtimeEnvInputSchemaWithDefaults.parse({ moderationId: 'moderation-key' })).toThrow(
      'Expected a 52-character z-base-32 Pubky',
    );
  });

  it('defaults passportUrl to the staging Passport only in lenient mode', () => {
    expect(runtimeEnvInputSchemaWithDefaults.parse({}).passportUrl).toBe(PASSPORT_RUNTIME_DEFAULTS.passportUrl);
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).passportUrl).toBeUndefined();
  });

  it('lets an explicit blank passportUrl disable Passport in lenient mode', () => {
    expect(runtimeEnvInputSchemaWithDefaults.parse({ passportUrl: '' }).passportUrl).toBeUndefined();
    expect(runtimeEnvInputSchemaWithDefaults.parse({ passportUrl: '   ' }).passportUrl).toBeUndefined();
  });

  it('treats a blank Nexus or CDN URL as unset in lenient mode, so local-only dev still parses', () => {
    const blank = runtimeEnvInputSchemaWithDefaults.parse({ nexusUrl: '', cdnUrl: '   ', indexerSources: 'local' });
    expect(blank.nexusUrl).toBe(NETWORK_RUNTIME_DEFAULTS.nexusUrl);
    expect(blank.cdnUrl).toBe(NETWORK_RUNTIME_DEFAULTS.cdnUrl);
    expect(blank.indexerSources).toEqual(['local']);
  });

  it('honors a provided Nexus URL and rejects a malformed one in lenient mode', () => {
    expect(runtimeEnvInputSchemaWithDefaults.parse({ nexusUrl: 'https://nexus.example.com' }).nexusUrl).toBe(
      'https://nexus.example.com',
    );
    expect(() => runtimeEnvInputSchemaWithDefaults.parse({ nexusUrl: 'not-a-url' })).toThrow();
  });

  it('keeps passportApple off by default in strict and lenient mode', () => {
    expect(runtimeEnvInputSchemaWithDefaults.parse({}).passportApple).toBe(false);
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).passportApple).toBe(false);
    expect(runtimeEnvInputSchemaWithDefaults.parse({ passportApple: '' }).passportApple).toBe(false);
  });

  it('parses passportApple as "true"/"false" and rejects anything else', () => {
    expect(runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, passportApple: 'true' }).passportApple).toBe(true);
    expect(runtimeEnvInputSchemaWithDefaults.parse({ passportApple: 'false' }).passportApple).toBe(false);
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, passportApple: 'on' })).toThrow();
  });

  it('honors a provided passportUrl and rejects a malformed one', () => {
    expect(runtimeEnvInputSchemaWithDefaults.parse({ passportUrl: 'https://passport.example.com' }).passportUrl).toBe(
      'https://passport.example.com',
    );
    expect(
      runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, passportUrl: 'https://passport.example.com' }).passportUrl,
    ).toBe('https://passport.example.com');
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, passportUrl: 'not-a-url' })).toThrow();
  });

  it('defaults marketplaceUrl to the local service only in lenient mode', () => {
    expect(runtimeEnvInputSchemaWithDefaults.parse({}).marketplaceUrl).toBe(
      MARKETPLACE_RUNTIME_DEFAULTS.marketplaceUrl,
    );
    expect(runtimeEnvInputSchema.parse(VALID_ENV_INPUT).marketplaceUrl).toBeUndefined();
  });

  it('lets an explicit blank marketplaceUrl disable the revocation in lenient mode', () => {
    expect(runtimeEnvInputSchemaWithDefaults.parse({ marketplaceUrl: '' }).marketplaceUrl).toBeUndefined();
    expect(runtimeEnvInputSchemaWithDefaults.parse({ marketplaceUrl: '   ' }).marketplaceUrl).toBeUndefined();
  });

  it('honors a provided marketplaceUrl and rejects a malformed one', () => {
    expect(
      runtimeEnvInputSchemaWithDefaults.parse({ marketplaceUrl: 'https://marketplace.example.com' }).marketplaceUrl,
    ).toBe('https://marketplace.example.com');
    expect(
      runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, marketplaceUrl: 'https://marketplace.example.com' })
        .marketplaceUrl,
    ).toBe('https://marketplace.example.com');
    expect(() => runtimeEnvInputSchema.parse({ ...VALID_ENV_INPUT, marketplaceUrl: 'not-a-url' })).toThrow();
  });
});
