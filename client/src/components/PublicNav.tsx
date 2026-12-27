import { Link, NavLink } from 'react-router-dom';
import { Button } from '@/components/ui/button';

export function PublicNav() {
  return (
    <header className="sticky top-0 z-40 h-14 bg-void border-b border-graphite">
      <div className="max-w-6xl mx-auto h-full px-6 flex items-center justify-between">
        <Link to="/" className="font-sans text-base font-medium text-paper tracking-tight">
          RescueFlow AI
        </Link>

        <nav className="hidden md:flex items-center gap-6" aria-label="Public">
          <NavLink
            to="/platform"
            className={({ isActive }) =>
              isActive ? 'text-sm text-paper' : 'text-sm text-mist hover:text-paper'
            }
          >
            Platform
          </NavLink>
          <NavLink
            to="/how-it-works"
            className={({ isActive }) =>
              isActive ? 'text-sm text-paper' : 'text-sm text-mist hover:text-paper'
            }
          >
            How it works
          </NavLink>
          <NavLink
            to="/solutions"
            className={({ isActive }) =>
              isActive ? 'text-sm text-paper' : 'text-sm text-mist hover:text-paper'
            }
          >
            Solutions
          </NavLink>
          <NavLink
            to="/chat"
            className={({ isActive }) =>
              isActive ? 'text-sm text-paper' : 'text-sm text-mist hover:text-paper'
            }
          >
            Try Chat
          </NavLink>
        </nav>

        <div className="flex items-center gap-3">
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
      </div>
    </header>
  );
}
