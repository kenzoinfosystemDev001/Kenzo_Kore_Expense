import React from 'react';
import { useApp } from '../AppContext';
import { KenzoLogo } from './KenzoLogo';
import { Avatar, cn } from './ui';
import {
  LayoutDashboard,
  Receipt,
  FilePlus2,
  CheckSquare,
  BarChart3,
  Sparkles,
  Settings,
  ChevronsLeft,
  ChevronsRight,
  X,
} from 'lucide-react';

interface SidebarProps {
  /** Desktop: icon-only rail */
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  /** Mobile: drawer visibility */
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
}

interface NavItem {
  id: string;
  name: string;
  icon: React.ElementType;
  badge?: number;
}

export const Sidebar: React.FC<SidebarProps> = ({ collapsed, setCollapsed, mobileOpen, setMobileOpen }) => {
  const { currentTab, setCurrentTab, currentUser, expenses } = useApp();
  const isEmployee = currentUser.role === 'Employee';

  const pendingCount = expenses.filter(
    e => e.status === 'Submitted' || e.status === 'Pending Manager' || e.status === 'Pending Finance',
  ).length;

  const sections: { label: string; items: NavItem[] }[] = isEmployee
    ? [
        {
          label: 'Workspace',
          items: [
            { id: 'dashboard', name: 'Dashboard', icon: LayoutDashboard },
            { id: 'expenses', name: 'My Expenses', icon: Receipt },
            { id: 'new-expense', name: 'New Expense', icon: FilePlus2 },
            { id: 'assistant', name: 'AI Assistant', icon: Sparkles },
          ],
        },
      ]
    : [
        {
          label: 'Overview',
          items: [
            { id: 'dashboard', name: 'Dashboard', icon: LayoutDashboard },
            { id: 'analytics', name: 'Reports & Analytics', icon: BarChart3 },
            { id: 'assistant', name: 'AI Assistant', icon: Sparkles },
          ],
        },
        {
          label: 'Spend',
          items: [
            { id: 'expenses', name: 'All Expenses', icon: Receipt },
            { id: 'approvals', name: 'Approvals', icon: CheckSquare, badge: pendingCount },
          ],
        },
        {
          label: 'Administration',
          items: [{ id: 'settings', name: 'Settings', icon: Settings }],
        },
      ];

  const go = (id: string) => {
    setCurrentTab(id);
    setMobileOpen(false);
  };

  // On mobile the drawer always shows labels
  const showLabels = !collapsed || mobileOpen;

  return (
    <aside
      aria-label="Primary navigation"
      className={cn(
        'fixed inset-y-0 left-0 z-50 flex h-screen flex-col bg-navy-700 text-navy-100 transition-[width,transform] duration-200',
        'lg:sticky lg:top-0 lg:translate-x-0 shrink-0',
        mobileOpen ? 'translate-x-0 w-64' : '-translate-x-full w-64',
        collapsed ? 'lg:w-[72px]' : 'lg:w-60',
      )}
    >
      {/* Brand */}
      <div className={cn('flex h-16 items-center gap-2.5 border-b border-white/10 px-4', !showLabels && 'lg:justify-center lg:px-0')}>
        <KenzoLogo size={30} className="w-[30px] h-[30px]" />
        {showLabels && (
          <div className="min-w-0 leading-tight">
            <div className="text-sm font-semibold text-white tracking-tight">Kenzo Kore</div>
            <div className="text-2xs text-navy-200">Expense Management</div>
          </div>
        )}
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="ml-auto rounded-md p-1.5 text-navy-200 hover:bg-white/10 hover:text-white lg:hidden cursor-pointer"
          aria-label="Close navigation"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {sections.map(section => (
          <div key={section.label}>
            {showLabels ? (
              <div className="px-2.5 pb-1.5 text-2xs font-medium uppercase tracking-wider text-navy-300">{section.label}</div>
            ) : (
              <div className="mx-auto mb-2 h-px w-6 bg-white/10" aria-hidden />
            )}
            <ul className="space-y-0.5">
              {section.items.map(item => {
                const Icon = item.icon;
                const active = currentTab === item.id;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => go(item.id)}
                      aria-current={active ? 'page' : undefined}
                      title={!showLabels ? item.name : undefined}
                      className={cn(
                        'group relative flex w-full items-center gap-3 rounded-md px-2.5 py-2 text-sm transition-colors cursor-pointer',
                        'focus-visible:ring-offset-navy-700',
                        active ? 'bg-white/10 text-white font-medium' : 'text-navy-200 hover:bg-white/5 hover:text-white',
                        !showLabels && 'lg:justify-center lg:px-0',
                      )}
                    >
                      {active && <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-r bg-teal-400" aria-hidden />}
                      <Icon className={cn('w-[18px] h-[18px] shrink-0', active ? 'text-teal-300' : 'text-navy-300 group-hover:text-white')} />
                      {showLabels && <span className="truncate">{item.name}</span>}
                      {!!item.badge && item.badge > 0 && (
                        <span
                          className={cn(
                            'rounded-full bg-teal-600 px-1.5 text-2xs font-semibold text-white tabular',
                            showLabels ? 'ml-auto py-px' : 'absolute top-0.5 right-1.5 min-w-4 text-center leading-4',
                          )}
                          aria-label={`${item.badge} pending`}
                        >
                          {item.badge > 99 ? '99+' : item.badge}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      {/* User + collapse control */}
      <div className="border-t border-white/10 p-3 space-y-2">
        <div className={cn('flex items-center gap-2.5 px-1', !showLabels && 'lg:justify-center lg:px-0')}>
          <Avatar src={currentUser.avatar} name={currentUser.name} size={32} className="ring-1 ring-white/20" />
          {showLabels && (
            <div className="min-w-0">
              <div className="truncate text-sm font-medium text-white">{currentUser.name}</div>
              <div className="truncate text-2xs text-navy-200">{currentUser.role}</div>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={() => setCollapsed(!collapsed)}
          className="hidden lg:flex w-full items-center justify-center gap-2 rounded-md py-1.5 text-xs text-navy-200 hover:bg-white/5 hover:text-white cursor-pointer"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronsRight className="w-4 h-4" /> : <><ChevronsLeft className="w-4 h-4" /> Collapse</>}
        </button>
      </div>
    </aside>
  );
};
