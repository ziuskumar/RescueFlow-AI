import { Link } from 'react-router-dom';

export function PublicFooter() {
  return (
    <footer className="border-t border-graphite bg-void py-12">
      <div className="max-w-6xl mx-auto px-6 grid grid-cols-1 md:grid-cols-4 gap-8 text-xs">
        <div className="flex flex-col gap-2">
          <div className="flex items-center gap-2 text-paper font-medium text-sm">
            <span className="w-4 h-4 rounded-sm bg-acid-lime text-void font-mono text-[10px] font-semibold flex items-center justify-center">
              R
            </span>
            <span>RescueFlow AI</span>
          </div>
          <p className="text-fog leading-relaxed">
            Every failed delivery deserves another chance.
          </p>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-paper font-medium uppercase tracking-wide">Product</span>
          <Link to="/platform" className="text-fog hover:text-paper">Platform</Link>
          <Link to="/how-it-works" className="text-fog hover:text-paper">How it works</Link>
          <Link to="/solutions" className="text-fog hover:text-paper">Solutions</Link>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-paper font-medium uppercase tracking-wide">Experiences</span>
          <Link to="/chat" className="text-fog hover:text-paper">Customer Recovery Chat</Link>
          <Link to="/app" className="text-fog hover:text-paper">Operations Console</Link>
          <Link to="/login" className="text-fog hover:text-paper">Operator Sign In</Link>
        </div>

        <div className="flex flex-col gap-2">
          <span className="text-paper font-medium uppercase tracking-wide">Architecture</span>
          <span className="text-fog">Dellivery TMS Integration</span>
          <span className="text-fog">Neon PostgreSQL Persistence</span>
          <span className="text-fog">© {new Date().getFullYear()} RescueFlow AI</span>
        </div>
      </div>
    </footer>
  );
}
