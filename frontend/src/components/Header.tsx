import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../AppContext';
import { Avatar, Button, RoleBadge, cn, useToast } from './ui';
import { Menu, Bell, LogOut, Camera, KeyRound, CheckSquare, ChevronDown, AlertTriangle, Info, CheckCircle2 } from 'lucide-react';

interface HeaderProps {
  onMenuClick: () => void;
}

const PAGE_TITLES: Record<string, { title: string; employeeTitle?: string }> = {
  dashboard: { title: 'Dashboard' },
  expenses: { title: 'All Expenses', employeeTitle: 'My Expenses' },
  'new-expense': { title: 'New Expense' },
  approvals: { title: 'Approvals' },
  analytics: { title: 'Reports & Analytics' },
  settings: { title: 'Settings' },
};

/** Closes a popover on outside click or Escape. */
const useDismiss = (open: boolean, close: () => void) => {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, close]);
  return ref;
};

export const Header: React.FC<HeaderProps> = ({ onMenuClick }) => {
  const { currentUser, expenses, logout, updateUserAvatar, uploadAvatarImage, openPasswordModal, currentTab, setCurrentTab } = useApp();
  const toast = useToast();
  const [bellOpen, setBellOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const bellRef = useDismiss(bellOpen, () => setBellOpen(false));
  const menuRef = useDismiss(menuOpen, () => setMenuOpen(false));

  const isEmployee = currentUser?.role === 'Employee';
  const page = PAGE_TITLES[currentTab] || PAGE_TITLES.dashboard;
  const title = isEmployee && page.employeeTitle ? page.employeeTitle : page.title;

  const handleAvatarUpload = async (file: File) => {
    if (!currentUser) return;
    setUploadingAvatar(true);
    try {
      const avatarUrl = await uploadAvatarImage(file);
      await updateUserAvatar(currentUser.id, avatarUrl);
      toast.success('Profile photo updated');
    } catch (err: any) {
      console.error('Header avatar upload error:', err);
      toast.error('Could not update profile photo', err?.message);
    } finally {
      setUploadingAvatar(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  // Notifications derived from live expense data
  const pendingApprovalsCount = expenses.filter(
    e => e.status === 'Submitted' || e.status === 'Pending Manager' || e.status === 'Pending Finance',
  ).length;
  const returnedCount = expenses.filter(e => e.status === 'Returned' && e.employeeId === currentUser?.id).length;
  const rejectedCount = expenses.filter(e => e.status === 'Rejected' && e.employeeId === currentUser?.id).length;

  const notifications: { id: string; title: string; text: string; tone: 'warning' | 'info' | 'danger'; tab: string }[] = [];
  if (returnedCount > 0)
    notifications.push({
      id: 'returned',
      title: 'Claims returned for changes',
      text: `${returnedCount} of your claim${returnedCount === 1 ? ' was' : 's were'} returned for corrections.`,
      tone: 'warning',
      tab: 'expenses',
    });
  if (rejectedCount > 0 && isEmployee)
    notifications.push({
      id: 'rejected',
      title: 'Claims rejected',
      text: `${rejectedCount} of your claim${rejectedCount === 1 ? ' was' : 's were'} rejected.`,
      tone: 'danger',
      tab: 'expenses',
    });
  if (!isEmployee && pendingApprovalsCount > 0)
    notifications.push({
      id: 'approvals',
      title: 'Approvals waiting',
      text: `${pendingApprovalsCount} expense${pendingApprovalsCount === 1 ? '' : 's'} awaiting review.`,
      tone: 'info',
      tab: 'approvals',
    });

  const toneIcon = {
    warning: <AlertTriangle className="w-4 h-4 text-warning" />,
    danger: <AlertTriangle className="w-4 h-4 text-danger" />,
    info: <Info className="w-4 h-4 text-info" />,
  };

  return (
    <header className="sticky top-0 z-40 flex h-16 w-full items-center gap-3 border-b border-line bg-white/95 px-4 backdrop-blur-sm md:px-6">
      <button
        type="button"
        onClick={onMenuClick}
        className="rounded-md p-2 text-muted hover:bg-slate-100 hover:text-ink lg:hidden cursor-pointer"
        aria-label="Open navigation"
      >
        <Menu className="w-5 h-5" />
      </button>

      <h1 className="truncate text-base font-semibold text-ink">{title}</h1>

      <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
        {/* Contextual primary action */}
        {!isEmployee && currentTab !== 'approvals' && pendingApprovalsCount > 0 && (
          <Button size="sm" variant="secondary" icon={<CheckSquare />} onClick={() => setCurrentTab('approvals')}>
            <span className="hidden sm:inline">Review queue</span>
            <span className="rounded bg-teal-50 px-1.5 text-2xs font-semibold text-teal-800 tabular">{pendingApprovalsCount}</span>
          </Button>
        )}

        {/* Notifications */}
        <div className="relative" ref={bellRef}>
          <button
            type="button"
            onClick={() => setBellOpen(o => !o)}
            className="relative rounded-md p-2 text-muted hover:bg-slate-100 hover:text-ink cursor-pointer"
            aria-label={`Notifications${notifications.length ? `, ${notifications.length} new` : ''}`}
            aria-expanded={bellOpen}
            aria-haspopup="true"
          >
            <Bell className="w-[18px] h-[18px]" />
            {notifications.length > 0 && <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-danger ring-2 ring-white" />}
          </button>
          {bellOpen && (
            <div className="absolute right-0 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-white shadow-overlay animate-slide-up">
              <div className="border-b border-line px-4 py-3 text-sm font-semibold text-ink">Notifications</div>
              {notifications.length === 0 ? (
                <div className="flex flex-col items-center gap-2 px-4 py-8 text-center text-sm text-muted">
                  <CheckCircle2 className="w-5 h-5 text-success" />
                  You're all caught up.
                </div>
              ) : (
                <ul className="max-h-72 divide-y divide-line overflow-y-auto">
                  {notifications.map(n => (
                    <li key={n.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setCurrentTab(n.tab);
                          setBellOpen(false);
                        }}
                        className="flex w-full gap-3 px-4 py-3 text-left hover:bg-slate-50 cursor-pointer"
                      >
                        <span className="mt-0.5">{toneIcon[n.tone]}</span>
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-ink">{n.title}</span>
                          <span className="block text-xs text-muted mt-0.5">{n.text}</span>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        {/* Profile menu */}
        {currentUser && (
          <div className="relative" ref={menuRef}>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={e => e.target.files?.[0] && handleAvatarUpload(e.target.files[0])}
            />
            <button
              type="button"
              onClick={() => setMenuOpen(o => !o)}
              className="flex items-center gap-2 rounded-md py-1 pl-1 pr-1.5 hover:bg-slate-100 cursor-pointer"
              aria-label="Account menu"
              aria-expanded={menuOpen}
              aria-haspopup="menu"
            >
              <Avatar src={currentUser.avatar} name={currentUser.name} size={30} className={cn(uploadingAvatar && 'opacity-50')} />
              <span className="hidden lg:block text-left leading-tight">
                <span className="block max-w-[140px] truncate text-sm font-medium text-ink">{currentUser.name}</span>
                <span className="block text-2xs text-muted">{currentUser.role}</span>
              </span>
              <ChevronDown className="hidden lg:block w-4 h-4 text-muted" />
            </button>
            {menuOpen && (
              <div role="menu" className="absolute right-0 mt-2 w-64 rounded-lg border border-line bg-white py-1 shadow-overlay animate-slide-up">
                <div className="flex items-center gap-3 border-b border-line px-4 py-3">
                  <Avatar src={currentUser.avatar} name={currentUser.name} size={36} />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-ink">{currentUser.name}</div>
                    <div className="truncate text-xs text-muted">{currentUser.email}</div>
                    <RoleBadge role={currentUser.role} className="mt-1" />
                  </div>
                </div>
                {[
                  {
                    label: uploadingAvatar ? 'Uploading photo…' : 'Change profile photo',
                    icon: Camera,
                    onClick: () => fileRef.current?.click(),
                  },
                  { label: 'Change password', icon: KeyRound, onClick: openPasswordModal },
                ].map(item => (
                  <button
                    key={item.label}
                    role="menuitem"
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => {
                      item.onClick();
                      setMenuOpen(false);
                    }}
                    className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-ink hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                  >
                    <item.icon className="w-4 h-4 text-muted" />
                    {item.label}
                  </button>
                ))}
                <div className="my-1 border-t border-line" />
                <button
                  role="menuitem"
                  type="button"
                  onClick={logout}
                  className="flex w-full items-center gap-2.5 px-4 py-2 text-sm text-danger hover:bg-danger-soft cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  Log out
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </header>
  );
};
