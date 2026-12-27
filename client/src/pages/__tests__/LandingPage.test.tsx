import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LandingPage } from '../LandingPage';

describe('LandingPage', () => {
  it('renders hero headline, supporting copy, and working CTAs', () => {
    render(
      <MemoryRouter>
        <LandingPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByText('Failed delivery? Rescue it on WhatsApp.'),
    ).toBeInTheDocument();

    const chatLinks = screen.getAllByRole('link', { name: 'Try the chat' });
    expect(chatLinks[0]).toHaveAttribute('href', '/chat');

    const consoleLinks = screen.getAllByRole('link', { name: 'Open console' });
    expect(consoleLinks[0]).toHaveAttribute('href', '/app');

    expect(screen.getByText(/Illustrative Example/i)).toBeInTheDocument();
  });
});
