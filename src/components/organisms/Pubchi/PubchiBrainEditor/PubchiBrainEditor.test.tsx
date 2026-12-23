import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PubchiOwnerContextV1 } from '@/libs/pubchi/schemas/context';
import { PUBCHI_BRAIN_EDITOR_SURFACE, PubchiBrainEditor } from './PubchiBrainEditor';

vi.mock('@/organisms/DialogRingApproval/DialogRingApproval', () => ({
  DialogRingApproval: ({ open }: { open: boolean }) => (open ? <div data-testid="ring-approval-dialog" /> : null),
}));

const saved: PubchiOwnerContextV1 = {
  schema: 'pubchi-owner-context',
  version: 1,
  about: 'Bitcoin developer',
  instructions: 'Two sentences max.',
  updated_at: 1,
};
const empty: PubchiOwnerContextV1 = { ...saved, about: '', instructions: '' };

const about = () => screen.getByLabelText('About you');
const instructions = () => screen.getByLabelText('How to answer');
const save = () => screen.getByRole('button', { name: 'Save private text' });

describe('PubchiBrainEditor', () => {
  it('says where the text is used and where it is not', () => {
    render(<PubchiBrainEditor context={saved} onSaveContext={vi.fn()} />);

    expect(screen.getByTestId(PUBCHI_BRAIN_EDITOR_SURFACE)).toHaveAttribute(
      'data-surface',
      PUBCHI_BRAIN_EDITOR_SURFACE,
    );
    expect(screen.getByRole('heading', { name: 'What your Pubchi knows about you' })).toBeInTheDocument();
    expect(screen.getByText(/written answers, summaries and building feeds.*don’t use it yet/)).toBeInTheDocument();
    expect(screen.getByText(/private part of your homeserver.*It is not public/)).toBeInTheDocument();
    expect(about()).toHaveValue('Bitcoin developer');
  });

  it('accepts a long sentence without punctuation, key by key', async () => {
    const user = userEvent.setup();
    const onSaveContext = vi.fn().mockResolvedValue(true);
    render(<PubchiBrainEditor context={empty} onSaveContext={onSaveContext} />);
    const sentence = 'I am a developer from Belgrade and I mostly post about bitcoin and nostr';

    await user.type(about(), sentence);
    expect(about()).toHaveValue(sentence);
    await user.click(save());

    expect(onSaveContext).toHaveBeenCalledExactlyOnceWith({ about: sentence });
    expect(save()).toBeDisabled();
  });

  it.each([
    ['a recovery phrase', `${'abandon '.repeat(11)}about`, 'This looks like a secret, a key or a recovery phrase.'],
    ['a Pubky ID', 'I am o1gg96ewuojmopcjbz8895478wdtxtzzuxnfjjz8o8e77csa1ngo.', 'Remove the Pubky ID.'],
  ])('keeps %s on the screen but does not save it', async (_case, text, message) => {
    const user = userEvent.setup();
    const onSaveContext = vi.fn();
    render(<PubchiBrainEditor context={empty} onSaveContext={onSaveContext} />);

    await user.click(about());
    await user.paste(text);

    expect(about()).toHaveValue(text);
    expect(about()).toHaveAccessibleDescription(expect.stringContaining(message));
    expect(screen.getByRole('alert')).toHaveTextContent(message);
    expect(save()).toBeDisabled();

    await user.clear(about());
    await user.type(about(), 'Fine now');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it('counts both fields together and keeps a longer saved text readable and editable', async () => {
    const user = userEvent.setup();
    const long = { ...saved, about: 'a'.repeat(1_500), instructions: 'b'.repeat(700) };
    render(<PubchiBrainEditor context={long} onSaveContext={vi.fn()} />);

    expect(about()).toHaveValue(long.about);
    expect(screen.getByText('2,200 of 2,100 characters used in both fields')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Both fields together can have 2,100 characters.');

    await user.clear(instructions());
    await user.type(instructions(), 'Short.');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(save()).toBeEnabled();
  });

  it('names the field that is too long on its own', async () => {
    const user = userEvent.setup();
    render(<PubchiBrainEditor context={empty} onSaveContext={vi.fn()} />);
    await user.click(instructions());
    await user.paste('b'.repeat(1_001));

    expect(instructions()).toHaveValue('b'.repeat(1_001));
    expect(instructions()).toHaveAccessibleDescription(/Use 1,000 characters or fewer/);
    expect(save()).toBeDisabled();
  });

  it('keeps unsaved text when the same or a newer saved text arrives, and updates the other field', async () => {
    const user = userEvent.setup();
    const onSaveContext = vi.fn().mockResolvedValue(true);
    const { rerender } = render(<PubchiBrainEditor context={saved} onSaveContext={onSaveContext} />);
    await user.type(about(), ' in Lisbon');

    rerender(<PubchiBrainEditor context={{ ...saved }} onSaveContext={onSaveContext} />);
    expect(about()).toHaveValue('Bitcoin developer in Lisbon');

    rerender(
      <PubchiBrainEditor
        context={{ ...saved, about: 'From another tab', instructions: 'Answer in Spanish.' }}
        onSaveContext={onSaveContext}
      />,
    );
    expect(about()).toHaveValue('Bitcoin developer in Lisbon');
    expect(instructions()).toHaveValue('Answer in Spanish.');

    await user.click(save());
    expect(onSaveContext).toHaveBeenCalledWith({ about: 'Bitcoin developer in Lisbon' });
  });

  it('keeps the draft when saving failed', async () => {
    const user = userEvent.setup();
    render(<PubchiBrainEditor context={saved} onSaveContext={vi.fn().mockResolvedValue(false)} />);
    await user.type(about(), ' in Lisbon');
    await user.click(save());
    expect(about()).toHaveValue('Bitcoin developer in Lisbon');
    expect(save()).toBeEnabled();
  });

  it.each(['loading', 'error'] as const)('has nothing to save while the saved text is %s', async (contextState) => {
    const onRetryLoad = vi.fn();
    render(
      <PubchiBrainEditor
        context={null}
        contextState={contextState}
        onRetryLoad={onRetryLoad}
        onSaveContext={vi.fn()}
      />,
    );
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save private text' })).not.toBeInTheDocument();
    if (contextState === 'error') {
      await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
      expect(onRetryLoad).toHaveBeenCalledOnce();
    }
  });

  it('does not show text it has no access to as empty', () => {
    render(<PubchiBrainEditor context={null} contextEditable={false} onReapprove={vi.fn()} />);
    expect(screen.getByTestId('pubchi-brain-gate')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('shows the gate while keeping current values read-only', async () => {
    const onReapprove = vi.fn();
    render(<PubchiBrainEditor context={saved} contextEditable={false} onReapprove={onReapprove} />);

    expect(screen.getByTestId('pubchi-brain-gate')).toHaveTextContent('approve access to your private Pubchi folder');
    expect(about()).toHaveValue('Bitcoin developer');
    expect(about()).toHaveAttribute('readonly');
    expect(screen.queryByRole('button', { name: 'Save private text' })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Approve in Pubky Ring' }));
    expect(screen.getByTestId('ring-approval-dialog')).toBeInTheDocument();
    expect(onReapprove).not.toHaveBeenCalled();
  });
});
