import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { OpsOverviewPage } from '../OpsOverviewPage';

const mockMetrics = {
  total: 2,
  total_shipments: 5,
  contacted: 2,
  resolved: 1,
  rescued_pct: 50,
  avg_resolution_time_min: 1.5,
  pending: 1,
  human_intervention: 1,
  opted_out: 0,
  rto_confirmed: 0,
  priority_queue: [
    {
      id: 'c-esc',
      awb: 'AWB-ESC-1',
      customer: '[NAME]',
      reason: 'unreachable',
      status: 'escalated',
      priority: 'high',
      updatedAt: '2026-12-27T10:00:00.000Z',
    },
    {
      id: 'c-act',
      awb: 'AWB-ACT-2',
      customer: '[NAME]',
      reason: 'wrong_address',
      status: 'active',
      priority: 'normal',
      updatedAt: '2026-12-27T10:05:00.000Z',
    },
  ],
  recent_activity: [
    {
      id: 'a-1',
      actor: 'system',
      action: 'tms_sync',
      targetAwb: 'AWB-ESC-1',
      detail: 'Synced NDR from TMS',
      timestamp: '2026-12-27T10:00:00.000Z',
    },
  ],
  tms_configured: true,
  tms_last_sync_at: '2026-12-27T10:00:00.000Z',
  tms_last_sync_count: 5,
  tms_last_sync_error: null,
  db_connected: true,
};

const mockAnalytics = {
  total: 5,
  kpis: { totalNdrs: 5, rescued: 2, recoveryRate: 40 },
  timeSeries: [{ date: '2026-12-27', totalNdrs: 5, rescued: 2, failedOrRto: 0 }],
  reasons: [{ name: 'Customer unreachable', value: 5, pct: 100 }],
};

describe('OpsOverviewPage', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/api/analytics')) {
        return new Response(JSON.stringify(mockAnalytics), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify(mockMetrics), {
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

  it('renders compact 4-KPI strip, priority queue, operational health, and activity timeline', async () => {
    render(
      <MemoryRouter>
        <OpsOverviewPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Operations Command Center')).toBeInTheDocument();
      expect(screen.getAllByText('AWB-ESC-1').length).toBeGreaterThan(0);
    });

    expect(screen.getByText('Total NDRs')).toBeInTheDocument();
    expect(screen.getByText('Successfully Rescued')).toBeInTheDocument();
    expect(screen.getByText('Recovery Rate')).toBeInTheDocument();
    expect(screen.getByText('Pending Action')).toBeInTheDocument();
    expect(screen.getByText('TMS Integration')).toBeInTheDocument();
    expect(screen.getByText('AI Recovery Agent')).toBeInTheDocument();
    expect(screen.getByText('Human Intervention')).toBeInTheDocument();
    expect(screen.getByText('Recent Activity Timeline')).toBeInTheDocument();

    // Search filter narrows queue
    const search = screen.getByPlaceholderText('Search AWB...');
    fireEvent.change(search, { target: { value: 'AWB-ACT-2' } });
    expect(screen.getByText('AWB-ACT-2')).toBeInTheDocument();
  });
});
