import { Suspense, lazy, useEffect, useRef, useState } from 'react';
import { useApp } from './AppContext';
import { Sidebar } from './components/Sidebar';
import { Header } from './components/Header';
import { ApprovedExpenseModal } from './components/ApprovedExpenseModal';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { AuthView } from './components/AuthView';
import { KenzoLogo } from './components/KenzoLogo';
import { Spinner } from './components/ui';

// Each screen is its own download, so signing in doesn't load charts, exports etc. up front
const DashboardView = lazy(() => import('./components/DashboardView').then(m => ({ default: m.DashboardView })));
const ExpenseListView = lazy(() => import('./components/ExpenseListView').then(m => ({ default: m.ExpenseListView })));
const CreateExpenseView = lazy(() => import('./components/CreateExpenseView').then(m => ({ default: m.CreateExpenseView })));
const ApprovalQueueView = lazy(() => import('./components/ApprovalQueueView').then(m => ({ default: m.ApprovalQueueView })));
const AnalyticsView = lazy(() => import('./components/AnalyticsView').then(m => ({ default: m.AnalyticsView })));
const SettingsView = lazy(() => import('./components/SettingsView').then(m => ({ default: m.SettingsView })));
const AssistantView = lazy(() => import('./components/AssistantView').then(m => ({ default: m.AssistantView })));

const ADMIN_ONLY_TABS = ['approvals', 'analytics', 'settings'];

function App() {
  const { currentTab, setCurrentTab, currentUser, isAuthenticated, authLoading, isPasswordModalOpen, closePasswordModal } = useApp();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // A new sign-in always starts on the dashboard, not the previous user's last screen
  const lastUserId = useRef<string | undefined>(undefined);
  useEffect(() => {
    const id = isAuthenticated ? currentUser?.id : undefined;
    if (id && lastUserId.current !== undefined && lastUserId.current !== id) setCurrentTab('dashboard');
    if (!isAuthenticated) setCurrentTab('dashboard');
    if (id) lastUserId.current = id;
  }, [isAuthenticated, currentUser?.id, setCurrentTab]);

  // Employees never land on admin-only screens
  useEffect(() => {
    if (currentUser?.role === 'Employee' && ADMIN_ONLY_TABS.includes(currentTab)) setCurrentTab('dashboard');
  }, [currentUser?.role, currentTab, setCurrentTab]);

  // Scroll to top when switching screens
  useEffect(() => {
    document.getElementById('app-scroll')?.scrollTo({ top: 0 });
  }, [currentTab]);

  if (authLoading) {
    return (
      <div className="min-h-screen bg-canvas flex flex-col items-center justify-center gap-4">
        <KenzoLogo size={40} className="w-10 h-10" />
        <div className="flex items-center gap-2 text-sm text-muted">
          <Spinner className="w-4 h-4" />
          Loading your workspace…
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <AuthView />;
  }

  const renderActiveView = () => {
    switch (currentTab) {
      case 'dashboard':
        return <DashboardView />;
      case 'expenses':
        return <ExpenseListView />;
      case 'new-expense':
        return <CreateExpenseView />;
      case 'approvals':
        return <ApprovalQueueView />;
      case 'analytics':
        return <AnalyticsView />;
      case 'assistant':
        return <AssistantView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <div className="flex min-h-screen bg-canvas">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[80] focus:rounded-md focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:shadow-raised"
      >
        Skip to content
      </a>

      <ApprovedExpenseModal />
      <ChangePasswordModal isOpen={isPasswordModalOpen} onClose={closePasswordModal} />
      <canvas id="confetti-canvas" className="pointer-events-none fixed inset-0 z-[90] h-screen w-screen" />

      {mobileOpen && <div className="fixed inset-0 z-40 bg-navy-900/50 lg:hidden" onClick={() => setMobileOpen(false)} aria-hidden />}

      <Sidebar collapsed={collapsed} setCollapsed={setCollapsed} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen} />

      <div id="app-scroll" className="relative flex h-screen min-w-0 flex-1 flex-col overflow-y-auto">
        <Header onMenuClick={() => setMobileOpen(true)} />
        <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8 focus:outline-none">
          <Suspense
            fallback={
              <div className="flex items-center justify-center gap-2 py-24 text-sm text-muted">
                <Spinner className="w-4 h-4" />
                Loading…
              </div>
            }
          >
            {renderActiveView()}
          </Suspense>
        </main>
      </div>
    </div>
  );
}

export default App;
