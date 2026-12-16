import { render, screen, within } from '@testing-library/react';
import { buildFile, buildPost, buildUri, buildUser } from 'pubky-social-specs';
import { fakeOwner } from 'pubky-social-specs/testing';
import { describe, expect, it } from 'vitest';
import { getSafeExternalUrl } from '@/libs/utils/safeExternalUrl';
import {
  moderationDecisionSchema,
  type TModerationDecision,
} from '@/services/moderation-decision/moderation-decision.types';
import wire from '@/services/moderation-decision/moderation-decision.wire.fixture.json';
import { switchTestTranslationsToSpanish } from '@/test-utils/test-locale';
import { moderationAppealHref, ModerationDecisionCard } from './ModerationDecisionCard';

/** Statements exactly as the moderation service sent them (see the fixture's capture note in the service test). */
const tagged = moderationDecisionSchema.parse(wire.content_visibility_restricted);
const removed = moderationDecisionSchema.parse(wire.content_removed);
const disabled = moderationDecisionSchema.parse(wire.account_disabled);

const AUTHOR = fakeOwner(1);
const V1_POST = buildPost(AUTHOR, { kind: 'note', content: 'A v1 note' });
const V1_POST_REF = buildUri(AUTHOR, 'post', V1_POST.id);
const V1_POST_SLUG_VERSION = `${V1_POST_REF}/${V1_POST.id}-hello-world.json`;
const V1_PROFILE = buildUser(AUTHOR, { name: 'Ada', bio: null }).url;
const V1_FILE = buildFile(AUTHOR, { bytes: new Uint8Array([1, 2, 3]), type: 'image/png' }).url;

const text = (testId: string) => screen.getByTestId(testId).textContent;

describe('ModerationDecisionCard', () => {
  it('shows every Art. 17(3) element of a tagged post', () => {
    render(<ModerationDecisionCard decision={tagged} />);

    expect(screen.getByRole('heading', { name: 'Moderation decision' })).toBeInTheDocument();
    expect(text('moderation-decision-restriction')).toContain('We restricted the visibility of your content.');
    expect(text('moderation-decision-restriction')).toContain(
      'It is not deleted from your homeserver. Files attached to it may still be served on pubky.app.',
    );
    expect(screen.getByText('Everywhere pubky.app is offered')).toBeInTheDocument();
    expect(text('moderation-decision-duration')).toBe('Until the decision is lifted');
    expect(text('moderation-decision-ground')).toBe(`It breaks our Terms: ${tagged.groundReference}.`);
    expect(screen.getByText(tagged.explanation)).toBeInTheDocument();
    expect(text('moderation-decision-basis')).toBe('We found this in our own review.');
    expect(screen.getByText(tagged.facts)).toBeInTheDocument();
    expect(text('moderation-decision-automation')).toBe('Automated means detected this and took the decision.');
    expect(screen.getByText(tagged.automatedMeans ?? '')).toBeInTheDocument();
    expect(text('moderation-decision-reference')).toBe(tagged.id);
    expect(screen.getByTestId('moderation-decision-reference')).toHaveClass('break-words');
  });

  it('blocks the rendered card root from Sentry Replay for readable and unreadable statements', () => {
    const { unmount } = render(<ModerationDecisionCard decision={tagged} />);
    expect(screen.getByTestId('moderation-decision-card')).toHaveClass('sentry-block');
    unmount();

    render(<ModerationDecisionCard decision={null} />);
    expect(screen.getByTestId('moderation-decision-card')).toHaveClass('sentry-block');
  });

  it('links a tagged social v1 post (reference, version, or slugged version) to the post, and nothing else', () => {
    for (const targetUri of [V1_POST_REF, V1_POST.url, V1_POST_SLUG_VERSION]) {
      const { unmount } = render(<ModerationDecisionCard decision={{ ...tagged, targetUri }} />);
      expect(screen.getByRole('link', { name: 'View the post' })).toHaveAttribute(
        'href',
        `/post/${AUTHOR}/${V1_POST.id}`,
      );
      expect(screen.queryByTestId('moderation-decision-target')).not.toBeInTheDocument();
      unmount();
    }

    const { unmount } = render(<ModerationDecisionCard decision={{ ...removed, targetUri: V1_POST.url }} />);
    expect(screen.queryByRole('link', { name: 'View the post' })).not.toBeInTheDocument();
    const removedTarget = screen.getByTestId('moderation-decision-target');
    expect(removedTarget).toHaveTextContent(V1_POST.url);
    expect(removedTarget).toHaveClass('break-all');
    expect(removedTarget.closest('a')).toBeNull();
    unmount();

    render(<ModerationDecisionCard decision={disabled} />);
    expect(screen.queryByRole('link', { name: 'View the post' })).not.toBeInTheDocument();
    expect(screen.queryByTestId('moderation-decision-target')).not.toBeInTheDocument();
  });

  it('shows non-clickable wrapping target identifiers alongside matching appeal references for two distinct removals', () => {
    const first: TModerationDecision = {
      ...removed,
      id: '11111111-1111-8111-8111-111111111111',
      targetUri: V1_POST.url,
    };
    const second: TModerationDecision = {
      ...removed,
      id: '22222222-2222-8222-8222-222222222222',
      targetUri: V1_PROFILE,
    };

    render(
      <div>
        <ModerationDecisionCard decision={first} />
        <ModerationDecisionCard decision={second} />
      </div>,
    );

    const cards = screen.getAllByTestId('moderation-decision-card');
    expect(cards).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'View the post' })).not.toBeInTheDocument();

    for (const [index, expected] of [first, second].entries()) {
      const card = cards[index];
      const target = within(card).getByTestId('moderation-decision-target');
      expect(target.tagName).toBe('P');
      expect(target.closest('a')).toBeNull();
      expect(target).toHaveClass('break-all');
      expect(target).toHaveTextContent(expected.targetUri ?? '');
      expect(within(card).getByTestId('moderation-decision-reference')).toHaveTextContent(expected.id);
      expect(within(card).getByTestId('moderation-decision-appeal')).toHaveAttribute(
        'href',
        `mailto:report@synonym.to?subject=${encodeURIComponent(`Appeal ${expected.id}`)}`,
      );
    }
  });

  it('shows a non-clickable wrapping target identifier for legacy 0.x targets without linking them', () => {
    for (const decision of [tagged, removed]) {
      const { unmount } = render(<ModerationDecisionCard decision={decision} />);
      expect(screen.queryByRole('link', { name: 'View the post' })).not.toBeInTheDocument();
      const target = screen.getByTestId('moderation-decision-target');
      expect(target.tagName).toBe('P');
      expect(target.closest('a')).toBeNull();
      expect(target).toHaveClass('break-all');
      expect(target).toHaveTextContent(decision.targetUri ?? '');
      unmount();
    }
  });

  it('says the record was deleted and attached files may still be served, and that the person decided, for a removal', () => {
    render(<ModerationDecisionCard decision={removed} />);

    expect(text('moderation-decision-restriction')).toBe(
      'We deleted the record of your content from our homeserver. Files attached to it, such as images, may still be served on pubky.app until they are removed.',
    );
    expect(text('moderation-decision-automation')).toBe(
      'Automated means detected this. A person on the moderation team took the decision.',
    );
  });

  it('says the account was disabled and shows first-strike and multi-strike facts', () => {
    const { unmount } = render(<ModerationDecisionCard decision={disabled} />);

    expect(text('moderation-decision-restriction')).toContain('We disabled your account on our homeserver.');
    expect(text('moderation-decision-ground')).toContain('Termination and No Liability for Termination');
    expect(screen.getByText(/3 confirmed violations/)).toBeInTheDocument();
    unmount();

    const firstStrike: TModerationDecision = {
      ...disabled,
      facts:
        'The account reached the limit that the moderation policy sets for child sexual abuse content: a confirmed violation.',
    };
    render(<ModerationDecisionCard decision={firstStrike} />);
    expect(screen.getByText(/child sexual abuse content: a confirmed violation\./)).toBeInTheDocument();
  });

  it('offers the appeal by email with the reference in the subject, and the other redress', () => {
    render(<ModerationDecisionCard decision={tagged} />);

    const appeal = screen.getByTestId('moderation-decision-appeal');
    const expectedHref = `mailto:report@synonym.to?subject=${encodeURIComponent(`Appeal ${tagged.id}`)}`;
    expect(appeal).toHaveAttribute('href', expectedHref);
    expect(getSafeExternalUrl(appeal.getAttribute('href') ?? '')).toBe(expectedHref);
    expect(appeal).toHaveTextContent('Appeal this decision');
    expect(
      screen.getByText(/report@synonym\.to with “Appeal” and the reference below in the subject/),
    ).toBeInTheDocument();
    expect(screen.getByText(/certified out-of-court dispute settlement body, or to a court/)).toBeInTheDocument();
  });

  it('states an end date when the decision has one', () => {
    const until: TModerationDecision = { ...tagged, endsAt: '2026-12-01T00:00:00Z' };
    render(<ModerationDecisionCard decision={until} />);

    expect(text('moderation-decision-duration')).toMatch(/^Until .*2026/);
  });

  it('describes a legal ground by its reference', () => {
    const illegal: TModerationDecision = {
      ...removed,
      ground: 'illegal_content',
      groundReference: 'Directive 2011/93/EU, Articles 3 to 7 (child sexual abuse offences)',
    };
    render(<ModerationDecisionCard decision={illegal} />);

    expect(text('moderation-decision-ground')).toBe(
      'It is illegal content under Directive 2011/93/EU, Articles 3 to 7 (child sexual abuse offences).',
    );
  });

  it('describes a decision taken on a report', () => {
    render(<ModerationDecisionCard decision={{ ...removed, basis: 'notice' }} />);

    expect(text('moderation-decision-basis')).toBe('We acted on a report.');
  });

  it('still points to the appeal route when a statement could not be read', () => {
    render(<ModerationDecisionCard decision={null} />);

    const card = screen.getByTestId('moderation-decision-card');
    expect(within(card).getByTestId('moderation-decision-unreadable')).toHaveTextContent(
      'report@synonym.to with “Appeal” in the subject, within six months of the decision',
    );
    expect(within(card).getByTestId('moderation-decision-appeal')).toHaveAttribute(
      'href',
      'mailto:report@synonym.to?subject=Appeal',
    );
    expect(within(card).queryByTestId('moderation-decision-reference')).not.toBeInTheDocument();
  });

  it('renders translated UI copy in another locale while keeping Appeal in the mailto subject', () => {
    switchTestTranslationsToSpanish();
    render(<ModerationDecisionCard decision={{ ...tagged, targetUri: V1_POST_REF }} />);

    expect(screen.getByRole('heading', { name: 'Decisión de moderación' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ver la publicación' })).toHaveAttribute(
      'href',
      `/post/${AUTHOR}/${V1_POST.id}`,
    );
    expect(screen.getByTestId('moderation-decision-appeal')).toHaveTextContent('Apelar esta decisión');
    expect(screen.getByTestId('moderation-decision-appeal')).toHaveAttribute(
      'href',
      `mailto:report@synonym.to?subject=${encodeURIComponent(`Appeal ${tagged.id}`)}`,
    );
    // Server-provided statement text stays verbatim.
    expect(screen.getByText(tagged.explanation)).toBeInTheDocument();
  });
});

describe('ModerationDecisionCard basis and automation', () => {
  const combos: [TModerationDecision['basis'], boolean, boolean, string][] = [
    ['own_initiative', true, true, 'Automated means detected this and took the decision.'],
    [
      'own_initiative',
      true,
      false,
      'Automated means detected this. A person on the moderation team took the decision.',
    ],
    ['own_initiative', false, true, 'A person found this. The decision was taken by automated means.'],
    [
      'own_initiative',
      false,
      false,
      'A person on the moderation team found this and took the decision. No automated means were used.',
    ],
    ['notice', true, true, 'Automated means detected this and took the decision.'],
    ['notice', true, false, 'Automated means detected this. A person on the moderation team took the decision.'],
    ['notice', false, true, 'The decision was taken by automated means.'],
    ['notice', false, false, 'A person on the moderation team took the decision. No automated means were used.'],
  ];

  it.each(combos)(
    'on %s, detection %s, decision %s, says only what is true',
    (basis, detection, decision, expected) => {
      render(
        <ModerationDecisionCard
          decision={{
            ...removed,
            basis,
            automatedDetection: detection,
            automatedDecision: decision,
            automatedMeans: detection || decision ? 'x' : null,
          }}
        />,
      );

      expect(text('moderation-decision-automation')).toBe(expected);
      if (basis === 'notice') expect(screen.queryByText(/found this/)).not.toBeInTheDocument();
    },
  );
});

describe('ModerationDecisionCard post link', () => {
  it.each([
    'pubky://../pub/social/v1/posts/..',
    `pubky://${'l'.repeat(52)}/pub/social/v1/posts/${V1_POST.id}`,
    `pubky://${AUTHOR}/priv/social/v1/posts/${V1_POST.id}`,
    `pubky://${AUTHOR}/pub/social/v1/posts/..`,
    `pubky://${AUTHOR}/pub/social/v1/posts/${V1_POST.id}?x`,
    `pubky://${AUTHOR}/pub/social/v1/posts/${V1_POST.id}#frag`,
    `pubky://${AUTHOR}/pub/social/v1/posts/%2e%2e%2f%2e%2e`,
    `pubky://${AUTHOR}/pub/social/v1/posts/${V1_POST.id}/extra`,
    `${V1_POST.url}/extra`,
    V1_PROFILE,
    V1_FILE,
    // Pre-migration 0.x URI (foreign namespace to pubky-social-specs): not linked.
    wire.content_visibility_restricted.target_uri,
    'javascript:alert(1)',
    'https://evil.example/post/a/b',
    'data:text/html,<script>alert(1)</script>',
  ])('offers no link for %s and renders it as non-clickable wrapping text', (targetUri) => {
    render(<ModerationDecisionCard decision={{ ...tagged, targetUri }} />);

    expect(screen.queryByRole('link', { name: 'View the post' })).not.toBeInTheDocument();
    const target = screen.getByTestId('moderation-decision-target');
    expect(target.tagName).toBe('P');
    expect(target.closest('a')).toBeNull();
    expect(target).toHaveClass('break-all');
    expect(target).toHaveTextContent(targetUri);
  });
});

describe('moderationAppealHref', () => {
  it('encodes the subject and stays a safe mailto URL with no injected parameters', () => {
    expect(moderationAppealHref('a b')).toBe('mailto:report@synonym.to?subject=Appeal%20a%20b');
    expect(moderationAppealHref(null)).toBe('mailto:report@synonym.to?subject=Appeal');
    expect(moderationAppealHref('')).toBe('mailto:report@synonym.to?subject=Appeal');
    expect(moderationAppealHref('   ')).toBe('mailto:report@synonym.to?subject=Appeal');

    for (const hostile of [
      'id&cc=attacker@evil.test&body=phish',
      'id?bcc=attacker@evil.test',
      'id\r\nCc: attacker@evil.test',
      'javascript:alert(1)',
      'id#fragment',
    ]) {
      const href = moderationAppealHref(hostile);
      expect(href.startsWith('mailto:report@synonym.to?subject=Appeal%20')).toBe(true);
      expect(getSafeExternalUrl(href)).toBe(href);
      const parsed = new URL(href);
      expect(parsed.protocol).toBe('mailto:');
      expect(parsed.pathname).toBe('report@synonym.to');
      expect([...parsed.searchParams.keys()]).toEqual(['subject']);
      expect(parsed.searchParams.get('subject')).toBe(`Appeal ${hostile}`);
    }
  });
});
