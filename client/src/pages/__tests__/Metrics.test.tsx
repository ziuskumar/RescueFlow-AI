import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import { Metrics } from '../Metrics';

describe('Metrics', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('renders 4 cards with correct labels and numbers from API data', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            total: 100,
            contacted: 85,
            resolved: 61,
            rescued_pct: 72,
            avg_resolution_time_min: 4.2,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    render(<Metrics />);

    expect(screen.getByText('Total Contacted')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
    expect(screen.getByText('Rescue Rate')).toBeInTheDocument();
    expect(screen.getByText('Avg Time to Resolve')).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByText('85')).toBeInTheDocument();
      expect(screen.getByText('61')).toBeInTheDocument();
      expect(screen.getByText('72%')).toBeInTheDocument();
      expect(screen.getByText('4.2 min')).toBeInTheDocument();
    });

    const rescueCard = screen.getByTestId('metric-card-rescue-rate');
    expect(rescueCard.className).toContain('bg-mist-gray');
  });

  it('uses blush-peach background and sienna-brown text when rescue rate is below 50%', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            total: 50,
            contacted: 40,
            resolved: 15,
            rescued_pct: 37.5,
            avg_resolution_time_min: 6.1,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    render(<Metrics />);

    await waitFor(() => {
      expect(screen.getByText('37.5%')).toBeInTheDocument();
    });

    const rescueCard = screen.getByTestId('metric-card-rescue-rate');
    expect(rescueCard.className).toContain('bg-blush-peach');
    expect(rescueCard.className).toContain('text-sienna-brown');
  });
});
