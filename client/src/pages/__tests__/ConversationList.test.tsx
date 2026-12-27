import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { ConversationList } from '../ConversationList';

const mockConversations = [
  {
    id: 'c-1',
    awb: 'AWB1001',
    reason: 'unreachable',
    status: 'active',
    language: 'en',
    lastActivity: '2m ago',
  },
  {
    id: 'c-2',
    awb: 'AWB1002',
    reason: 'wrong address',
    status: 'resolved',
    language: 'hi',
    lastActivity: '10m ago',
  },
  {
    id: 'c-3',
    awb: 'AWB1003',
    reason: 'refused',
    status: 'escalated',
    language: 'ta',
    lastActivity: '5m ago',
  },
  {
    id: 'c-4',
    awb: 'AWB1004',
    reason: 'not ordered',
    status: 'opted_out',
    language: 'hinglish',
    lastActivity: '1h ago',
  },
];

describe('ConversationList', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify({ conversations: mockConversations }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('renders table headers', async () => {
    render(
      <MemoryRouter>
        <ConversationList />
      </MemoryRouter>,
    );

    expect(screen.getByText('AWB')).toBeInTheDocument();
    expect(screen.getByText('Customer')).toBeInTheDocument();
    expect(screen.getByText('Reason')).toBeInTheDocument();
    expect(screen.getByText('Status')).toBeInTheDocument();
    expect(screen.getByText('Last activity')).toBeInTheDocument();
    expect(screen.getByText('Action')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('AWB1001')).toBeInTheDocument();
    });
  });

  it('shows correct badge color classes for each status', async () => {
    render(
      <MemoryRouter>
        <ConversationList />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('AWB1001')).toBeInTheDocument();
    });

    const activeBadge = screen.getByText('active');
    const resolvedBadge = screen.getByText('resolved');
    const escalatedBadge = screen.getByText('escalated');
    const optedOutBadge = screen.getByText('opted_out');

    expect(activeBadge.className).toContain('text-pulse-green');
    expect(activeBadge.className).toContain('border-pulse-green');
    expect(resolvedBadge.className).toContain('text-ash');
    expect(resolvedBadge.className).toContain('border-graphite');
    expect(escalatedBadge.className).toContain('text-coral-red');
    expect(escalatedBadge.className).toContain('border-coral-red');
    expect(optedOutBadge.className).toContain('text-iris-violet');
    expect(optedOutBadge.className).toContain('border-iris-violet');
  });

  it('disables Takeover button for resolved and opted_out conversations', async () => {
    render(
      <MemoryRouter>
        <ConversationList />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('AWB1001')).toBeInTheDocument();
    });

    const buttons = screen.getAllByRole('button', { name: 'Takeover' });
    // Order: active, resolved, escalated, opted_out
    expect(buttons[0]).not.toBeDisabled();
    expect(buttons[1]).toBeDisabled();
    expect(buttons[2]).not.toBeDisabled();
    expect(buttons[3]).toBeDisabled();
  });

  it('updates visible rows when filtering by status and AWB', async () => {
    render(
      <MemoryRouter>
        <ConversationList />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('AWB1001')).toBeInTheDocument();
    });

    // Filter by AWB input
    const searchInput = screen.getByPlaceholderText('Search AWB...');
    fireEvent.change(searchInput, { target: { value: 'AWB1001' } });

    await waitFor(() => {
      expect(screen.getByText('AWB1001')).toBeInTheDocument();
      expect(screen.queryByText('AWB1002')).not.toBeInTheDocument();
      expect(screen.queryByText('AWB1003')).not.toBeInTheDocument();
      expect(screen.queryByText('AWB1004')).not.toBeInTheDocument();
    });

    // Clear AWB filter and open Status select
    fireEvent.change(searchInput, { target: { value: '' } });
    const statusTrigger = screen.getByRole('combobox', { name: 'Status' });
    fireEvent.click(statusTrigger);
    const activeOption = await screen.findByRole('option', { name: 'active' });
    fireEvent.pointerDown(activeOption);
    fireEvent.pointerUp(activeOption);
    fireEvent.click(activeOption);

    await waitFor(() => {
      expect(screen.getByText('AWB1001')).toBeInTheDocument();
      expect(screen.queryByText('AWB1002')).not.toBeInTheDocument();
      expect(screen.queryByText('AWB1003')).not.toBeInTheDocument();
      expect(screen.queryByText('AWB1004')).not.toBeInTheDocument();
    });
  });
});
