import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AnalyticsPage } from '../AnalyticsPage';

const emptyPayload = {
  range: 'all',
  total: 0,
  kpis: {
    totalNdrs: 0,
    rescued: 0,
    recoveryRate: 0,
    active: 0,
    awaitingResponse: 0,
    escalated: 0,
    rtoConfirmed: 0,
    avgRecoveryTimeMin: 0,
    responseRate: 0,
    interventionRate: 0,
  },
  timeSeries: [],
  outcomes: [],
  reasons: [],
  languages: [],
  funnel: [],
  recoveryTimeBuckets: [],
  auditLogs: [],
};

const populatedPayload = {
  range: '7d',
  total: 3,
  kpis: {
    totalNdrs: 3,
    rescued: 2,
    recoveryRate: 66.7,
    active: 1,
    awaitingResponse: 0,
    escalated: 0,
    rtoConfirmed: 0,
    avgRecoveryTimeMin: 1.5,
    responseRate: 100,
    interventionRate: 0,
  },
  timeSeries: [{ date: '2026-12-27', totalNdrs: 3, rescued: 2, failedOrRto: 0 }],
  outcomes: [
    { name: 'Rescued', value: 2 },
    { name: 'Active', value: 1 },
  ],
  reasons: [{ name: 'Customer unreachable', value: 3, pct: 100 }],
  languages: [{ name: 'Hinglish', value: 3 }],
  funnel: [
    { stage: 'NDR detected', count: 3, conversionPct: 100 },
    { stage: 'Customer contacted', count: 3, conversionPct: 100 },
    { stage: 'Customer responded', count: 2, conversionPct: 66.7 },
    { stage: 'Action confirmed', count: 2, conversionPct: 66.7 },
    { stage: 'TMS write-back', count: 2, conversionPct: 66.7 },
  ],
  recoveryTimeBuckets: [{ bucket: '1–5 min', count: 2 }],
  auditLogs: [],
};

describe('AnalyticsPage', () => {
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
    fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(emptyPayload), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('keeps all 8 KPI cards and 6 chart containers visible when database is empty', async () => {
    render(
      <MemoryRouter>
        <AnalyticsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Total NDRs')).toBeInTheDocument();
    });

    expect(screen.getByText('Recovery Performance Over Time (IST)')).toBeInTheDocument();
    expect(screen.getByText('Recovery Outcomes')).toBeInTheDocument();
    expect(screen.getByText('NDR Reason Breakdown')).toBeInTheDocument();
    expect(screen.getByText('Customer Language Distribution')).toBeInTheDocument();
    expect(screen.getByText('Recovery Funnel')).toBeInTheDocument();
    expect(screen.getByText('Recovery Time Distribution')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Start Test Recovery' }).length).toBeGreaterThan(0);
  });

  it('updates metrics and funnel when reporting period changes and data exists', async () => {
    fetchMock
      .mockResolvedValueOnce(
        new Response(JSON.stringify(emptyPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(populatedPayload), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );

    render(
      <MemoryRouter>
        <AnalyticsPage />
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Total NDRs')).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole('button', { name: '7 days' }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith('/api/analytics?range=7d&source=real');
      expect(screen.getByText('66.7%')).toBeInTheDocument();
      expect(screen.getByText('NDR detected')).toBeInTheDocument();
    });
  });
});
