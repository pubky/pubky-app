import { type ComponentProps, useRef } from 'react';
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PubchiScrollArea } from './PubchiScrollArea';

const END = 900;
const LATEST_TOP = 300;

type ConversationProps = Pick<ComponentProps<typeof PubchiScrollArea>, 'newest' | 'showEnd'> & {
  hasLatest?: boolean;
  text?: string;
};

function Conversation({ newest, showEnd, hasLatest = true, text = 'Newest answer' }: ConversationProps) {
  const latestRef = useRef<HTMLDivElement>(null);
  return (
    <PubchiScrollArea latestRef={latestRef} newest={newest} showEnd={showEnd}>
      <p>Earlier answer</p>
      {hasLatest ? <div ref={latestRef}>{text}</div> : null}
    </PubchiScrollArea>
  );
}

const area = () => screen.getByTestId('pubchi-scroll-area');

describe('PubchiScrollArea', () => {
  // jsdom has no layout, so the two positions are given here.
  beforeEach(() => {
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(END);
    vi.spyOn(HTMLElement.prototype, 'offsetTop', 'get').mockReturnValue(LATEST_TOP);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('opens at the top of the newest exchange', () => {
    render(<Conversation newest="first" showEnd={false} />);
    expect(area()).toHaveTextContent('Earlier answerNewest answer');
    expect(area().scrollTop).toBe(LATEST_TOP);
  });

  it('starts at the top while there is no exchange', () => {
    render(<Conversation newest={undefined} showEnd={false} hasLatest={false} />);
    expect(area().scrollTop).toBe(0);
  });

  it('shows the end while the user waits, then the start of the answer', () => {
    const { rerender } = render(<Conversation newest="first" showEnd />);
    expect(area().scrollTop).toBe(END);
    rerender(<Conversation newest="second" showEnd={false} />);
    expect(area().scrollTop).toBe(LATEST_TOP);
  });

  it('moves for a new answer, but not for an update of the one the user is reading', () => {
    const { rerender } = render(<Conversation newest="first" showEnd={false} />);
    area().scrollTop = 450;
    rerender(<Conversation newest="first" showEnd={false} text="Newest answer, with names" />);
    expect(area()).toHaveTextContent('with names');
    expect(area().scrollTop).toBe(450);

    rerender(<Conversation newest="second" showEnd={false} />);
    expect(area().scrollTop).toBe(LATEST_TOP);
  });
});
