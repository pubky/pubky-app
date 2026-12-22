import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { PUBCHI_BRAIN_PANEL_SURFACE, PubchiBrainPanel } from './PubchiBrainPanel';

const hosted = {
  execution: 'synonym-hosted' as const,
  provider_id: 'moonshot' as const,
  model_id: 'kimi-k3.1-pro',
  endpoint: null,
};
const selfHosted = {
  execution: 'self-hosted' as const,
  provider_id: 'ollama' as const,
  model_id: 'llama',
  endpoint: 'http://localhost:11434',
};

const save = () => screen.getByRole('button', { name: 'Save model' });
const endpoint = () => screen.getByLabelText('Endpoint URL');

describe('PubchiBrainPanel', () => {
  it('names the hosted model and keeps the two sections apart', () => {
    render(<PubchiBrainPanel value={hosted} onChange={vi.fn()} />);

    expect(screen.getByTestId(PUBCHI_BRAIN_PANEL_SURFACE)).toHaveAttribute('data-surface', PUBCHI_BRAIN_PANEL_SURFACE);
    expect(screen.getByRole('radio', { name: 'Kimi K3.1 Pro, hosted by Synonym' })).toBeChecked();
    expect(screen.getAllByRole('heading').map((heading) => heading.textContent)).toEqual([
      'AI model',
      'What your Pubchi knows about you',
    ]);
  });

  it('names an older hosted model by its own name', () => {
    render(<PubchiBrainPanel value={{ ...hosted, model_id: 'kimi-k3' }} onChange={vi.fn()} />);
    expect(screen.getByRole('radio', { name: 'Kimi K3, hosted by Synonym' })).toBeChecked();
  });

  it('saves an own endpoint only when it is complete', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn().mockResolvedValue(true);
    render(<PubchiBrainPanel value={hosted} onChange={onChange} />);

    await user.click(screen.getByRole('radio', { name: 'My own endpoint' }));
    expect(save()).toBeDisabled();
    await user.type(endpoint(), 'http://localhost:11434/v1');
    expect(save()).toBeDisabled();
    await user.type(screen.getByLabelText('Model ID'), 'local-model');
    await user.click(save());

    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      execution: 'self-hosted',
      provider_id: 'openai-compatible',
      model_id: 'local-model',
      endpoint: 'http://localhost:11434/v1',
    });
  });

  it('keeps a typed model when the stored one arrives again', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PubchiBrainPanel value={selfHosted} onChange={vi.fn()} />);
    await user.clear(screen.getByLabelText('Model ID'));
    await user.type(screen.getByLabelText('Model ID'), 'qwen3-new');

    rerender(<PubchiBrainPanel value={{ ...selfHosted }} onChange={vi.fn()} />);
    expect(screen.getByLabelText('Model ID')).toHaveValue('qwen3-new');
  });

  it('saves the hosted model as soon as it is chosen', async () => {
    const onChange = vi.fn().mockResolvedValue(true);
    render(<PubchiBrainPanel value={selfHosted} onChange={onChange} />);

    await userEvent.click(screen.getByRole('radio', { name: 'Kimi K3.1 Pro, hosted by Synonym' }));
    expect(screen.queryByLabelText('Endpoint URL')).not.toBeInTheDocument();
    expect(onChange).toHaveBeenCalledExactlyOnceWith(hosted);
  });

  it('returns to the stored endpoint when choosing the hosted model failed', async () => {
    let finishSave!: (saved: boolean) => void;
    const onChange = vi.fn(() => new Promise<boolean>((resolve) => (finishSave = resolve)));
    render(<PubchiBrainPanel value={selfHosted} onChange={onChange} />);

    await userEvent.click(screen.getByRole('radio', { name: 'Kimi K3.1 Pro, hosted by Synonym' }));
    expect(screen.getByRole('radio', { name: 'Kimi K3.1 Pro, hosted by Synonym' })).toBeChecked();
    await act(async () => finishSave(false));

    expect(screen.getByRole('radio', { name: 'My own endpoint' })).toBeChecked();
    expect(endpoint()).toHaveValue(selfHosted.endpoint);
  });

  it('writes nothing when the user looks at the endpoint fields and returns to the stored hosted model', async () => {
    const onChange = vi.fn();
    render(<PubchiBrainPanel value={hosted} onChange={onChange} />);
    await userEvent.click(screen.getByRole('radio', { name: 'My own endpoint' }));
    await userEvent.click(screen.getByRole('radio', { name: 'Kimi K3.1 Pro, hosted by Synonym' }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Endpoint URL')).not.toBeInTheDocument();
  });

  it.each([
    'http://user:pass@localhost:11434/v1',
    'https://example.com/v1',
    'http://127.0.0.2/v1',
    'http://localhost.example.com/v1',
    'http://localhost:11434/v1?model=local',
    'http://localhost:11434/v1#settings',
    'http://localhost:11434/' + 'x'.repeat(2048),
    'http://',
  ])('keeps an endpoint the Pubchi service rejects editable and blocks Save: %s', async (rejected) => {
    const onChange = vi.fn();
    render(<PubchiBrainPanel value={selfHosted} onChange={onChange} />);
    fireEvent.change(endpoint(), { target: { value: rejected } });

    expect(await screen.findByRole('alert')).toHaveTextContent('without a user name, password, query or fragment');
    expect(endpoint()).toHaveValue(rejected);
    expect(endpoint()).toHaveAttribute('aria-invalid', 'true');
    expect(save()).toBeDisabled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it.each(['http://localhost:11435', 'https://127.0.0.1:8443/v1', 'http://[::1]:11434'])(
    'allows service loopback endpoint %s',
    async (allowed) => {
      const onChange = vi.fn();
      render(<PubchiBrainPanel value={selfHosted} onChange={onChange} />);
      fireEvent.change(endpoint(), { target: { value: allowed } });
      await waitFor(() => expect(save()).toBeEnabled());
      await userEvent.click(save());
      expect(onChange).toHaveBeenCalledWith({ ...selfHosted, endpoint: allowed });
      expect(screen.getByText(/The Pubchi service opens this address, not your browser/)).toBeInTheDocument();
    },
  );

  it('offers the previous model', () => {
    const onRollback = vi.fn();
    render(<PubchiBrainPanel value={hosted} previous={selfHosted} onChange={vi.fn()} onRollback={onRollback} />);

    fireEvent.click(screen.getByRole('button', { name: 'Use the previous model' }));
    expect(onRollback).toHaveBeenCalledOnce();
  });
});
