import { useEffect, useState } from 'react';
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  ChevronLeft,
  ChevronRight,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquare,
  Package,
  Search,
  Settings,
  X,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToastProvider } from '@/components/ui/toast';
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
  { to: '/app', label: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/app/shipments', label: 'Shipments', icon: Package, end: false },
  { to: '/app/conversations', label: 'Conversations', icon: MessageSquare, end: false },
  { to: '/app/interventions', label: 'Interventions', icon: AlertTriangle, end: false },
  { to: '/app/analytics', label: 'Analytics', icon: BarChart3, end: false },
  { to: '/app/settings', label: 'Settings', icon: Settings, end: false },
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
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [quickAwb, setQuickAwb] = useState('');
  const [statusMeta, setStatusMeta] = useState<{
    tmsConfigured: boolean;
    escalatedCount: number;
  }>({ tmsConfigured: false, escalatedCount: 0 });

  useEffect(() => {
    let cancelled = false;
    async function loadMeta() {
      try {
        const res = await fetch('/api/metrics');
        if (!res.ok) return;
        const json = (await res.json()) as {
          tms_configured?: boolean;
          human_intervention?: number;
        };
        if (!cancelled) {
          setStatusMeta({
            tmsConfigured: Boolean(json.tms_configured),
            escalatedCount: json.human_intervention ?? 0,
          });
        }
      } catch {
        // Ignore network errors in shell status bar
      }
    }
    void loadMeta();
    return () => {
      cancelled = true;
    };
  }, [location.pathname]);

  const activeItem =
    OPS_NAV_ITEMS.find((item) =>
      item.end ? location.pathname === item.to : location.pathname.startsWith(item.to),
    ) ?? OPS_NAV_ITEMS[0];

  const evalEnabled = import.meta.env.VITE_EVAL_ENABLED === 'true';

  function handleQuickSearch(e: React.FormEvent) {
    e.preventDefault();
    const awb = quickAwb.trim();
    if (!awb) return;
    setQuickAwb('');
    navigate(`/app/shipments/${encodeURIComponent(awb)}`);
  }

  return (
    <div className="min-h-screen bg-void text-mist flex overflow-x-hidden">
      {/* Desktop Sidebar */}
      <aside
        className={`hidden md:flex fixed inset-y-0 left-0 bg-carbon border-r border-graphite flex-col justify-between z-30 ${
          collapsed ? 'w-16' : 'w-60'
        }`}
      >
        <div>
          <div className="h-14 px-4 flex items-center justify-between border-b border-graphite">
            {!collapsed ? (
              <Link to="/" className="flex items-center gap-2 font-sans text-sm font-medium text-paper">
                <span className="w-5 h-5 rounded-sm bg-acid-lime text-void font-mono text-xs font-semibold flex items-center justify-center">
                  R
                </span>
                <span>RescueFlow AI</span>
              </Link>
            ) : (
              <Link
                to="/"
                className="mx-auto w-6 h-6 rounded-sm bg-acid-lime text-void font-mono text-xs font-semibold flex items-center justify-center"
              >
                R
              </Link>
            )}
            <button
              type="button"
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              onClick={() => setCollapsed((c) => !c)}
              className="text-fog hover:text-paper hidden lg:inline-flex"
            >
              {collapsed ? <ChevronRight className="size-4" /> : <ChevronLeft className="size-4" />}
            </button>
          </div>

          <nav className="p-3 flex flex-col gap-1" aria-label="Primary">
            {OPS_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    isActive
                      ? 'flex items-center gap-3 px-3 py-2 text-sm text-paper bg-obsidian border-l-2 border-acid-lime rounded-r-sm'
                      : 'flex items-center gap-3 px-3 py-2 text-sm text-mist hover:text-paper hover:bg-obsidian/50 border-l-2 border-transparent rounded-r-sm'
                  }
                >
                  <Icon className="size-4 shrink-0" />
                  {!collapsed ? <span>{item.label}</span> : null}
                </NavLink>
              );
            })}
          </nav>
        </div>

        <div className="p-3 border-t border-graphite flex flex-col gap-2 text-xs">
          {!collapsed ? (
            <>
              <div className="text-mist truncate">{user?.email}</div>
              <div className="flex items-center justify-between">
                <Badge variant="outline" className="text-fog border-graphite rounded-sm uppercase">
                  {user?.role ?? 'operator'}
                </Badge>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={logout}
                  className="text-fog hover:text-paper h-6 px-2"
                >
                  <LogOut className="size-3.5 mr-1" />
                  Sign out
                </Button>
              </div>
            </>
          ) : (
            <Button
              variant="ghost"
              size="icon"
              aria-label="Sign out"
              onClick={logout}
              className="mx-auto text-fog hover:text-paper"
            >
              <LogOut className="size-4" />
            </Button>
          )}
        </div>
      </aside>

      {/* Mobile Navigation Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div className="w-64 bg-carbon border-r border-graphite flex flex-col justify-between p-4">
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between pb-3 border-b border-graphite">
                <span className="font-sans text-sm font-medium text-paper">RescueFlow AI</span>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Close navigation"
                  onClick={() => setMobileOpen(false)}
                  className="text-fog hover:text-paper"
                >
                  <X className="size-4" />
                </Button>
              </div>
              <nav className="flex flex-col gap-1">
                {OPS_NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        isActive
                          ? 'flex items-center gap-3 px-3 py-2 text-sm text-paper bg-obsidian border-l-2 border-acid-lime'
                          : 'flex items-center gap-3 px-3 py-2 text-sm text-mist hover:text-paper'
                      }
                    >
                      <Icon className="size-4" />
                      <span>{item.label}</span>
                    </NavLink>
                  );
                })}
              </nav>
            </div>
            <Button variant="outline" size="sm" onClick={logout} className="border-graphite text-mist">
              Sign out
            </Button>
          </div>
          <div className="flex-1 bg-void/70" onClick={() => setMobileOpen(false)} />
        </div>
      ) : null}

      {/* Main Content Wrapper */}
      <div
        className={`flex-1 flex flex-col min-h-screen bg-void min-w-0 ${
          collapsed ? 'md:ml-16' : 'md:ml-60'
        }`}
      >
        <header className="h-14 px-4 md:px-6 bg-void border-b border-graphite flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              variant="ghost"
              size="icon"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="md:hidden text-mist hover:text-paper"
            >
              <Menu className="size-4" />
            </Button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-fog hidden sm:inline">Console</span>
              <span className="text-graphite hidden sm:inline">/</span>
              <h1 className="text-paper font-medium truncate">{activeItem.label}</h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <form onSubmit={handleQuickSearch} className="hidden lg:flex items-center relative">
              <Search className="size-3.5 text-fog absolute left-2.5 pointer-events-none" />
              <Input
                placeholder="Jump to AWB..."
                value={quickAwb}
                onChange={(e) => setQuickAwb(e.target.value)}
                className="w-44 pl-8 h-8 bg-carbon border-graphite text-xs text-mist placeholder:text-fog rounded-md"
              />
            </form>

            <div className="hidden sm:flex items-center gap-1.5 text-xs text-fog">
              <span
                className={`w-2 h-2 rounded-full ${
                  statusMeta.tmsConfigured ? 'bg-pulse-green' : 'bg-coral-red'
                }`}
              />
              <span>{statusMeta.tmsConfigured ? 'TMS Ready' : 'TMS Off'}</span>
            </div>

            <Link
              to="/app/interventions"
              aria-label="Escalation notifications"
              className="relative p-1.5 text-fog hover:text-paper"
            >
              <Bell className="size-4" />
              {statusMeta.escalatedCount > 0 ? (
                <span className="absolute -top-0.5 -right-0.5 min-w-4 h-4 px-1 rounded-full bg-coral-red text-paper text-[10px] flex items-center justify-center">
                  {statusMeta.escalatedCount}
                </span>
              ) : null}
            </Link>

            <Link to="/chat" className="text-xs text-mist hover:text-paper hidden sm:inline">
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

        <main className="bg-void p-4 md:p-6 flex-1 min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function App() {
  return (
    <ToastProvider>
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
    </ToastProvider>
  );
}

export default App;
