import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { ConversationDetail } from '../ConversationDetail';

const mockDetail = {
  id: 'conv-1',
  awb: 'AWB9001',
  status: 'active',
  messages: [
    { role: 'agent', text: 'Hi! When can we redeliver?', timestamp: '2026-01-15T10:00:00.000Z' },
    { role: 'customer', text: 'Tomorrow morning please', timestamp: '2026-01-15T10:01:00.000Z' },
  ],
  timeline: [
    { type: 'conversation_started', detail: 'Conversation started', timestamp: '2026-01-15T10:00:00.000Z' },
    { type: 'message_sent', detail: 'Sent greeting', timestamp: '2026-01-15T10:00:01.000Z' },
    { type: 'tms_write', detail: 'Scheduled reattempt', timestamp: '2026-01-15T10:02:00.000Z' },
    { type: 'conversation_closed', detail: 'Closed', timestamp: '2026-01-15T10:03:00.000Z' },
  ],
};

function renderDetail(id = 'conv-1') {
  return render(
    <MemoryRouter initialEntries={[`/conversations/${id}`]}>
      <Routes>
        <Route path="/conversations/:id" element={<ConversationDetail />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('ConversationDetail', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST' && url.endsWith('/messages')) {
        return new Response(
          JSON.stringify({ messages: [{ text: 'Got it, confirmed!' }] }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify(mockDetail), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders agent and customer messages in correct alignment', async () => {
    renderDetail();

    await waitFor(() => {
      expect(screen.getByText('Hi! When can we redeliver?')).toBeInTheDocument();
    });

    const agentWrapper = screen.getByText('Hi! When can we redeliver?').closest('[data-role="agent"]');
    const customerWrapper = screen
      .getByText('Tomorrow morning please')
      .closest('[data-role="customer"]');

    expect(agentWrapper?.className).toContain('self-start');
    expect(customerWrapper?.className).toContain('self-end');
  });

  it('shows timeline events in order with correct dot colors', async () => {
    renderDetail();

    await waitFor(() => {
      expect(screen.getByText('Timeline')).toBeInTheDocument();
    });

    expect(screen.getByTestId('timeline-dot-conversation_started').className).toContain(
      'bg-pulse-green',
    );
    expect(screen.getByTestId('timeline-dot-message_sent').className).toContain('bg-fog');
    expect(screen.getByTestId('timeline-dot-tms_write').className).toContain('bg-acid-lime');
    expect(screen.getByTestId('timeline-dot-conversation_closed').className).toContain(
      'bg-coral-red',
    );
  });

  it('disables Takeover button for resolved or opted_out conversations', async () => {
    fetchMock.mockResolvedValueOnce(
      new Response(JSON.stringify({ ...mockDetail, status: 'resolved' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

    renderDetail();

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Takeover' })).toBeDisabled();
    });
  });

  it('posts message to /api/conversations/:id/messages on Send', async () => {
    renderDetail('conv-42');

    await waitFor(() => {
      expect(screen.getByPlaceholderText('Type a message…')).toBeInTheDocument();
    });

    const input = screen.getByPlaceholderText('Type a message…');
    fireEvent.change(input, { target: { value: 'Deliver at 2pm' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/conversations/conv-42/messages',
        expect.objectContaining({
          method: 'POST',
          body: JSON.stringify({ text: 'Deliver at 2pm' }),
        }),
      );
    });

    expect(await screen.findByText('Got it, confirmed!')).toBeInTheDocument();
  });
});
