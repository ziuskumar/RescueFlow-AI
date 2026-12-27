import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { CustomerChatPage } from '../CustomerChatPage';

describe('CustomerChatPage', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/chat/test-ndr')) {
        return new Response(
          JSON.stringify({
            conversation_id: 'conv-chat-1',
            awb: 'DLVS123456',
            shipment: { awb: 'DLVS123456', reasonCode: 'unreachable', paymentMode: 'COD' },
            messages: [
              {
                role: 'agent',
                text: 'Hi! We tried delivering your package today.',
                timestamp: '2026-01-15T10:00:00.000Z',
              },
            ],
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          messages: [
            {
              role: 'agent',
              text: 'I have your reattempt scheduled. Is this correct?',
              timestamp: '2026-01-15T10:01:00.000Z',
            },
          ],
          status: 'active',
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('creates a test NDR and handles customer message exchange', async () => {
    render(
      <MemoryRouter>
        <CustomerChatPage />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Create test NDR' }));

    await waitFor(() => {
      expect(screen.getByText('Hi! We tried delivering your package today.')).toBeInTheDocument();
    });
    expect(screen.getAllByText('DLVS123456').length).toBeGreaterThan(0);

    const input = screen.getByPlaceholderText(/Reply as customer/i);
    fireEvent.change(input, { target: { value: 'Kal morning bhej do' } });
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));

    expect(
      await screen.findByText('I have your reattempt scheduled. Is this correct?'),
    ).toBeInTheDocument();
  });
});
