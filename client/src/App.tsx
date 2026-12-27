import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
} from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { AuthProvider, useAuth } from '@/lib/auth';
import { LandingPage } from '@/pages/LandingPage';
import { PlatformPage } from '@/pages/PlatformPage';
import { HowItWorksPage } from '@/pages/HowItWorksPage';
import { SolutionsPage } from '@/pages/SolutionsPage';
import { LoginPage } from '@/pages/LoginPage';
import { CustomerChatPage } from '@/pages/CustomerChatPage';
import { OpsOverviewPage } from '@/pages/OpsOverviewPage';
import { ShipmentsPage } from '@/pages/ShipmentsPage';
import { ShipmentDetailPage } from '@/pages/ShipmentDetailPage';
import { ConversationList } from '@/pages/ConversationList';
import { ConversationDetail } from '@/pages/ConversationDetail';
import { InterventionsPage } from '@/pages/InterventionsPage';
import { AnalyticsPage } from '@/pages/AnalyticsPage';
import { SettingsPage } from '@/pages/SettingsPage';
import { Metrics } from '@/pages/Metrics';

const OPS_NAV_ITEMS = [
  { to: '/app', label: 'Overview', end: true },
  { to: '/app/shipments', label: 'Shipments', end: false },
  { to: '/app/conversations', label: 'Conversations', end: false },
  { to: '/app/interventions', label: 'Interventions', end: false },
  { to: '/app/analytics', label: 'Analytics', end: false },
  { to: '/app/settings', label: 'Settings', end: false },
] as const;

function RequireAuth() {
  const { token } = useAuth();
  if (!token) {
    return <Navigate to="/login" replace />;
  }
  return <Outlet />;
}

function OpsLayout() {
  const location = useLocation();
  const { user, logout } = useAuth();
  const activeItem =
    OPS_NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    ) ?? OPS_NAV_ITEMS[0];
  const evalEnabled = import.meta.env.VITE_EVAL_ENABLED === 'true';

  return (
    <div className="min-h-screen bg-void text-mist flex">
      <aside className="fixed inset-y-0 left-0 w-60 bg-carbon border-r border-graphite flex flex-col justify-between">
        <div>
          <div className="h-14 px-4 flex items-center justify-between border-b border-graphite">
            <Link to="/" className="font-sans text-base font-medium text-paper">
              RescueFlow AI
            </Link>
          </div>
          <nav className="p-4 flex flex-col gap-2" aria-label="Primary">
            {OPS_NAV_ITEMS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  isActive
                    ? 'px-3 py-2 text-sm text-paper border-l-2 border-acid-lime'
                    : 'px-3 py-2 text-sm text-mist hover:text-paper border-l-2 border-transparent'
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="p-4 border-t border-graphite flex flex-col gap-2 text-xs">
          <div className="text-mist truncate">{user?.email}</div>
          <div className="flex items-center justify-between">
            <span className="text-fog uppercase">{user?.role}</span>
            <Button
              variant="ghost"
              size="sm"
              onClick={logout}
              className="text-fog hover:text-paper h-6 px-2"
            >
              Sign out
            </Button>
          </div>
        </div>
      </aside>

      <div className="ml-60 flex-1 flex flex-col min-h-screen bg-void">
        <header className="h-14 px-6 bg-void border-b border-graphite flex items-center justify-between">
          <h1 className="text-mist text-sm font-normal">{activeItem.label}</h1>
          <div className="flex items-center gap-3">
            <Link to="/chat" className="text-xs text-fog hover:text-paper">
              Customer Chat
            </Link>
            <Badge
              variant="secondary"
              className={
                evalEnabled
                  ? 'bg-obsidian border border-graphite text-pulse-green rounded-sm'
                  : 'bg-obsidian border border-graphite text-mist rounded-sm'
              }
            >
              {evalEnabled ? 'EVAL: ON' : 'EVAL: OFF'}
            </Badge>
          </div>
        </header>

        <main className="bg-void p-6 flex-1">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          {/* Public website */}
          <Route path="/" element={<LandingPage />} />
          <Route path="/platform" element={<PlatformPage />} />
          <Route path="/how-it-works" element={<HowItWorksPage />} />
          <Route path="/solutions" element={<SolutionsPage />} />
          <Route path="/login" element={<LoginPage />} />

          {/* Customer experience */}
          <Route path="/chat" element={<CustomerChatPage />} />

          {/* Protected Operations Console */}
          <Route element={<RequireAuth />}>
            <Route path="/app" element={<OpsLayout />}>
              <Route index element={<OpsOverviewPage />} />
              <Route path="shipments" element={<ShipmentsPage />} />
              <Route path="shipments/:id" element={<ShipmentDetailPage />} />
              <Route path="conversations" element={<ConversationList />} />
              <Route path="conversations/:id" element={<ConversationDetail />} />
              <Route path="interventions" element={<InterventionsPage />} />
              <Route path="analytics" element={<AnalyticsPage />} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
          </Route>

          {/* Backwards-compatible aliases */}
          <Route path="/conversations" element={<ConversationList />} />
          <Route path="/conversations/:id" element={<ConversationDetail />} />
          <Route path="/metrics" element={<Metrics />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
