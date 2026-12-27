import { useState } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Button } from '@/components/ui/button';

const PUBLIC_LINKS = [
  { to: '/platform', label: 'Platform' },
  { to: '/how-it-works', label: 'How it works' },
  { to: '/solutions', label: 'Solutions' },
  { to: '/chat', label: 'Try chat' },
] as const;

export function PublicNav() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-void border-b border-graphite">
      <div className="max-w-6xl mx-auto h-14 px-6 flex items-center justify-between">
        <Link to="/" className="flex items-center gap-2 font-sans text-base font-medium text-paper tracking-tight">
          <span className="w-5 h-5 rounded-sm bg-acid-lime text-void font-mono text-xs font-semibold flex items-center justify-center">
            R
          </span>
          <span>RescueFlow AI</span>
        </Link>

        <nav className="hidden md:flex items-center gap-6" aria-label="Public">
          {PUBLIC_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) =>
                isActive ? 'text-sm text-paper' : 'text-sm text-mist hover:text-paper'
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          <Link to="/login" className="text-sm text-mist hover:text-paper px-3 py-1">
            Sign in
          </Link>
          <Link to="/app">
            <Button
              variant="default"
              size="sm"
              className="bg-paper text-void hover:bg-bone rounded-full px-4"
            >
              Open console
            </Button>
          </Link>
        </div>

        <Button
          variant="ghost"
          size="icon"
          aria-label="Toggle navigation menu"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="md:hidden text-mist hover:text-paper"
        >
          {mobileOpen ? <X className="size-5" /> : <Menu className="size-5" />}
        </Button>
      </div>

      {mobileOpen ? (
        <div className="md:hidden border-t border-graphite bg-carbon px-6 py-4 flex flex-col gap-3">
          {PUBLIC_LINKS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                isActive ? 'text-sm text-paper py-1' : 'text-sm text-mist py-1'
              }
            >
              {item.label}
            </NavLink>
          ))}
          <div className="pt-3 border-t border-graphite flex items-center gap-3">
            <Link to="/login" onClick={() => setMobileOpen(false)} className="text-sm text-mist">
              Sign in
            </Link>
            <Link to="/app" onClick={() => setMobileOpen(false)}>
              <Button size="sm" className="bg-paper text-void rounded-full px-4">
                Open console
              </Button>
            </Link>
          </div>
        </div>
      ) : null}
    </header>
  );
}
