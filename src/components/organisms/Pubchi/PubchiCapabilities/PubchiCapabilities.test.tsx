import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PubchiCapabilities } from './PubchiCapabilities';

describe('PubchiCapabilities', () => {
  it.each([
    ['What did I miss?', 'What did I miss?', 'ask'],
    ['Who tagged me?', 'Who tagged me?', 'who-tagged-me'],
    ['Most followed users', 'Who are the most followed users?', 'ask'],
    ['Most tagged users', 'Who has the most tags?', 'ask'],
    ['Top taggers', 'Who are the top taggers?', 'ask'],
    ['Active threads', 'What are the most active threads right now?', 'ask'],
    ['Trending tags', 'What tags are trending this week?', 'ask'],
    ['Who should I follow?', 'Who should I follow?', 'ask'],
    ['Quiet follows', 'Which accounts I follow have gone quiet?', 'ask'],
  ])('sends the fixed question behind "%s"', (label, question, purpose) => {
    const onSelect = vi.fn();
    render(<PubchiCapabilities tier="read-only" onSelect={onSelect} onBuildFeed={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(onSelect).toHaveBeenCalledExactlyOnceWith(question, purpose);
  });

  it('opens the feed builder', () => {
    const onBuildFeed = vi.fn();
    render(<PubchiCapabilities tier="read-only" onSelect={() => {}} onBuildFeed={onBuildFeed} />);
    fireEvent.click(screen.getByTestId('pubchi-build-feed'));
    expect(onBuildFeed).toHaveBeenCalledOnce();
  });

  it('describes the permission level and lists autonomous actions as unavailable text', () => {
    const { rerender } = render(<PubchiCapabilities tier="read-only" onSelect={() => {}} onBuildFeed={() => {}} />);
    expect(screen.getByRole('heading', { name: 'What it can do' })).toBeInTheDocument();
    expect(screen.getByText('Answers questions and previews feeds.')).toBeInTheDocument();
    expect(screen.getByText("Posting and replying by itself. This version can't do that.")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Autonomous/ })).not.toBeInTheDocument();

    rerender(<PubchiCapabilities tier="assisted" onSelect={() => {}} onBuildFeed={() => {}} />);
    expect(screen.getByText('Answers questions and prepares changes for you to approve.')).toBeInTheDocument();
  });
});
