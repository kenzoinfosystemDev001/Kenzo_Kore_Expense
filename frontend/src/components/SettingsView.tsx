import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../AppContext';
import { Plus, Trash2, Users, KeyRound, Camera, Tags, UserCircle, Eye, EyeOff, Search, Upload } from 'lucide-react';
import type { ExpenseCategory, User } from '../types';
import {
  Alert,
  Avatar,
  Button,
  Card,
  CardBody,
  CardHeader,
  DataTable,
  EmptyState,
  FormField,
  Input,
  Modal,
  PageHeader,
  RoleBadge,
  Select,
  cn,
  formatDate,
  formatINR,
  useConfirm,
  useToast,
  type Column,
} from './ui';

/** Every category the expense form offers (mirrors the ExpenseCategory type). */
const ALL_CATEGORIES: ExpenseCategory[] = [
  'Travel', 'Meals', 'Accommodation', 'Fuel', 'Parking', 'Toll', 'Taxi', 'Flight', 'Train',
  'Office Supplies', 'Software Subscription', 'Cloud Services', 'Internet', 'Mobile', 'Laptop Accessories',
  'Marketing', 'Recruitment', 'Medical', 'Training', 'Conference', 'Entertainment', 'Utilities',
  'Client Meeting', 'Project Expense', 'Courier', 'Printing', 'Office Rent', 'Maintenance', 'Other',
];

// Sign-in ID: an email address, or a simple username like "sujalkumar" (same rule as the server)
const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,49}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const isValidLoginId = (value: string) => USERNAME_PATTERN.test(value) || (value.length <= 254 && EMAIL_PATTERN.test(value));

const DEFAULT_AVATAR = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&h=150&q=80';

type SettingsTab = 'employees' | 'categories' | 'profile';

export const SettingsView: React.FC = () => {
  const { users, addUser, deleteUser, updateUserAvatar, uploadAvatarImage, currentUser, openPasswordModal, expenses } = useApp();
  const toast = useToast();
  const confirm = useConfirm();

  const [tab, setTab] = useState<SettingsTab>('employees');
  const [userSearch, setUserSearch] = useState('');

  // Add User Form States
  const [showAddForm, setShowAddForm] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<'Employee' | 'Admin'>('Employee');
  const [designation, setDesignation] = useState('');
  const [departmentId] = useState('dept_eng');
  const [avatar, setAvatar] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingSelfAvatar, setUploadingSelfAvatar] = useState(false);
  const [uploadingUserId, setUploadingUserId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const selfFileRef = useRef<HTMLInputElement>(null);
  const formFileRef = useRef<HTMLInputElement>(null);

  const handleSelfAvatarUpload = async (file: File) => {
    if (!currentUser) return;
    setUploadingSelfAvatar(true);
    try {
      const avatarUrl = await uploadAvatarImage(file);
      await updateUserAvatar(currentUser.id, avatarUrl);
      toast.success('Profile photo updated');
    } catch (err: any) {
      console.error('Self avatar upload error:', err);
      toast.error('Could not update profile photo', err?.message);
    } finally {
      setUploadingSelfAvatar(false);
      if (selfFileRef.current) selfFileRef.current.value = '';
    }
  };

  const handleDeviceAvatarUpload = async (userId: string, file: File) => {
    setUploadingUserId(userId);
    try {
      const avatarUrl = await uploadAvatarImage(file);
      await updateUserAvatar(userId, avatarUrl);
      toast.success('Employee photo updated');
    } catch (err: any) {
      console.error('Avatar device upload error:', err);
      toast.error('Could not update employee photo', err?.message);
    } finally {
      setUploadingUserId(null);
    }
  };

  const handleFormAvatarUpload = async (file: File) => {
    setUploadingAvatar(true);
    try {
      const avatarUrl = await uploadAvatarImage(file);
      setAvatar(avatarUrl);
    } catch (err: any) {
      console.error('Form avatar upload error:', err);
      toast.error('Could not load image', err?.message);
    } finally {
      setUploadingAvatar(false);
      if (formFileRef.current) formFileRef.current.value = '';
    }
  };

  const resetForm = () => {
    setName('');
    setEmail('');
    setPassword('');
    setDesignation('');
    setAvatar('');
    setRole('Employee');
    setFormError('');
    setShowPassword(false);
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const loginId = email.trim().toLowerCase();
    if (!name.trim() || !loginId || !designation.trim() || !password) {
      setFormError('Please fill in name, username or email, designation and password.');
      return;
    }
    if (!isValidLoginId(loginId)) {
      setFormError(
        /\s/.test(loginId)
          ? 'Usernames cannot contain spaces. Try something like ' + (loginId.replace(/\s+/g, '') || 'sujalkumar') + '.'
          : 'Use an email address, or a username of 3 to 50 letters or numbers (dot, underscore and hyphen are allowed), e.g. sujalkumar.',
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await addUser({
        name,
        email: loginId,
        password,
        role,
        designation,
        departmentId,
        avatar: avatar && avatar.trim() ? avatar.trim() : DEFAULT_AVATAR,
      });

      if (res.success) {
        toast.success('Employee created', `${name} can sign in immediately.`);
        resetForm();
        setShowAddForm(false);
      } else {
        setFormError(res.message || 'Failed to register employee.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteUser = async (userId: string, userName: string) => {
    if (currentUser?.id === userId) {
      toast.error('You cannot delete your own account');
      return;
    }
    const ok = await confirm({
      title: `Delete ${userName}?`,
      description: 'This permanently removes the employee account and all of their expense records. This cannot be undone.',
      confirmLabel: 'Delete employee',
      tone: 'danger',
    });
    if (!ok) return;
    const res = await deleteUser(userId);
    if (res?.success) toast.success('Employee deleted', `${userName} was removed.`);
    else toast.error('Could not delete employee', res?.message);
  };

  // Per-employee and per-category totals from real expense data
  const claimsByUser = useMemo(() => {
    const map: Record<string, { count: number; total: number }> = {};
    expenses.forEach(e => {
      const m = (map[e.employeeId] ||= { count: 0, total: 0 });
      m.count += 1;
      m.total += Number(e.amount) || 0;
    });
    return map;
  }, [expenses]);

  const categoryRows = useMemo(() => {
    const map: Record<string, { count: number; total: number; pending: number }> = {};
    ALL_CATEGORIES.forEach(c => (map[c] = { count: 0, total: 0, pending: 0 }));
    expenses.forEach(e => {
      const m = (map[e.category] ||= { count: 0, total: 0, pending: 0 });
      m.count += 1;
      m.total += Number(e.amount) || 0;
      if (['Submitted', 'Pending Manager', 'Pending Finance'].includes(e.status)) m.pending += 1;
    });
    return Object.entries(map).map(([name, v]) => ({ name, ...v }));
  }, [expenses]);
  const grandTotal = categoryRows.reduce((s, r) => s + r.total, 0);
  const usedCategories = categoryRows.filter(r => r.count > 0).length;

  const filteredUsers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return users;
    return users.filter(u => [u.name, u.email, u.designation, u.role].some(v => (v || '').toLowerCase().includes(q)));
  }, [users, userSearch]);

  const userColumns: Column<User>[] = [
    {
      key: 'name',
      header: 'Employee',
      sortValue: u => u.name.toLowerCase(),
      cell: u => (
        <div className="flex items-center gap-3 min-w-0">
          <Avatar src={u.avatar} name={u.name} size={32} className={cn(uploadingUserId === u.id && 'opacity-50')} />
          <div className="min-w-0">
            <div className="font-medium text-ink truncate">{u.name}</div>
            <div className="text-xs text-muted truncate">{u.email}</div>
          </div>
        </div>
      ),
    },
    { key: 'designation', header: 'Designation', hideBelow: 'xl', sortValue: u => (u.designation || '').toLowerCase(), cell: u => <span className="text-muted">{u.designation || '—'}</span> },
    { key: 'role', header: 'Role', sortValue: u => u.role, cell: u => <RoleBadge role={u.role} /> },
    {
      key: 'joined',
      header: 'Joined',
      hideBelow: 'xl',
      sortValue: u => u.joiningDate || '',
      cell: u => <span className="text-muted whitespace-nowrap">{formatDate(u.joiningDate)}</span>,
    },
    {
      key: 'claims',
      header: 'Claims',
      align: 'right',
      hideBelow: 'sm',
      sortValue: u => claimsByUser[u.id]?.total || 0,
      cell: u => (
        <div className="text-right">
          <div className="tabular">{formatINR(claimsByUser[u.id]?.total || 0)}</div>
          <div className="text-2xs text-muted">{claimsByUser[u.id]?.count || 0} claim{(claimsByUser[u.id]?.count || 0) === 1 ? '' : 's'}</div>
        </div>
      ),
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: u => (
        <div className="flex items-center justify-end gap-1">
          <input
            type="file"
            id={`avatar-upload-${u.id}`}
            accept="image/*"
            className="hidden"
            onChange={e => {
              if (e.target.files?.[0]) handleDeviceAvatarUpload(u.id, e.target.files[0]);
              e.target.value = '';
            }}
          />
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={() => document.getElementById(`avatar-upload-${u.id}`)?.click()}
            aria-label={`Upload photo for ${u.name}`}
            title="Upload profile photo"
            loading={uploadingUserId === u.id}
          >
            {uploadingUserId !== u.id && <Upload />}
          </Button>
          {u.id !== currentUser?.id ? (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => handleDeleteUser(u.id, u.name)}
              aria-label={`Delete ${u.name}`}
              title="Delete employee"
              className="hover:text-danger hover:bg-danger-soft"
            >
              <Trash2 />
            </Button>
          ) : (
            <span className="w-8 text-center text-2xs text-muted">You</span>
          )}
        </div>
      ),
    },
  ];

  const categoryColumns: Column<(typeof categoryRows)[number]>[] = [
    { key: 'name', header: 'Category', sortValue: r => r.name, cell: r => <span className="font-medium text-ink">{r.name}</span> },
    { key: 'count', header: 'Claims', align: 'right', sortValue: r => r.count, cell: r => <span className="tabular">{r.count}</span> },
    {
      key: 'pending',
      header: 'Pending',
      align: 'right',
      hideBelow: 'sm',
      sortValue: r => r.pending,
      cell: r => <span className={cn('tabular', r.pending ? 'text-warning-strong' : 'text-muted')}>{r.pending}</span>,
    },
    { key: 'total', header: 'Total spend', align: 'right', sortValue: r => r.total, cell: r => <span className="tabular">{formatINR(r.total)}</span> },
    {
      key: 'share',
      header: 'Share',
      hideBelow: 'md',
      sortValue: r => r.total,
      cell: r => {
        const pct = grandTotal ? (r.total / grandTotal) * 100 : 0;
        return (
          <div className="flex items-center gap-2 min-w-[120px]">
            <div className="h-1.5 flex-1 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full rounded-full bg-teal-600" style={{ width: `${pct}%` }} />
            </div>
            <span className="w-10 text-right text-xs text-muted tabular">{pct.toFixed(0)}%</span>
          </div>
        );
      },
    },
  ];

  const tabs: { id: SettingsTab; label: string; icon: React.ElementType }[] = [
    { id: 'employees', label: 'Employees', icon: Users },
    { id: 'categories', label: 'Expense categories', icon: Tags },
    { id: 'profile', label: 'My profile', icon: UserCircle },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Settings"
        description="Manage employee accounts, review expense categories and update your own profile."
        actions={
          tab === 'employees' && (
            <Button icon={<Plus />} onClick={() => setShowAddForm(true)}>
              Add employee
            </Button>
          )
        }
      />

      {/* Section tabs */}
      <div role="tablist" aria-label="Settings sections" className="flex gap-1 border-b border-line">
        {tabs.map(t => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={active}
              onClick={() => setTab(t.id)}
              className={cn(
                '-mb-px flex flex-1 sm:flex-none items-center justify-center gap-2 border-b-2 px-2 sm:px-3 py-2.5 text-[13px] sm:text-sm text-center leading-tight sm:whitespace-nowrap transition-colors cursor-pointer',
                active ? 'border-teal-700 text-ink font-medium' : 'border-transparent text-muted hover:text-ink',
              )}
            >
              <t.icon className="hidden sm:block w-4 h-4" />
              {t.label}
            </button>
          );
        })}
      </div>

      {tab === 'employees' && (
        <Card className="overflow-hidden">
          <CardHeader
            title="Employee directory"
            description={`${users.length} account${users.length === 1 ? '' : 's'}. Employees sign in with the username or email and password you set.`}
            actions={
              <div className="w-64 max-w-full">
                <Input
                  leadingIcon={<Search />}
                  placeholder="Search employees"
                  value={userSearch}
                  onChange={e => setUserSearch(e.target.value)}
                  aria-label="Search employees"
                  className="h-8 text-sm"
                />
              </div>
            }
          />
          <DataTable
            columns={userColumns}
            rows={filteredUsers}
            rowKey={u => u.id}
            pageSize={10}
            initialSort={{ key: 'name', direction: 'asc' }}
            caption="Employee directory"
            empty={
              <EmptyState
                icon={<Users />}
                title={userSearch ? 'No employees match your search' : 'No employees yet'}
                action={!userSearch && <Button icon={<Plus />} onClick={() => setShowAddForm(true)}>Add employee</Button>}
              />
            }
          />
        </Card>
      )}

      {tab === 'categories' && (
        <Card className="overflow-hidden">
          <CardHeader
            title="Expense categories"
            description={`${ALL_CATEGORIES.length} categories available to employees · ${usedCategories} in use · ${formatINR(grandTotal)} total`}
          />
          <DataTable
            columns={categoryColumns}
            rows={categoryRows}
            rowKey={r => r.name}
            pageSize={10}
            pageSizeOptions={[10, 25, 50]}
            initialSort={{ key: 'total', direction: 'desc' }}
            caption="Expense categories"
          />
        </Card>
      )}

      {tab === 'profile' && currentUser && (
        <Card>
          <CardHeader title="My profile" description="Your photo and sign-in security." />
          <CardBody className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <Avatar src={currentUser.avatar} name={currentUser.name} size={64} className={cn(uploadingSelfAvatar && 'opacity-50')} />
              <div className="min-w-0 flex-1">
                <div className="text-base font-semibold text-ink">{currentUser.name}</div>
                <div className="text-sm text-muted">{currentUser.email}</div>
                <div className="mt-1.5 flex items-center gap-2">
                  <RoleBadge role={currentUser.role} />
                  {currentUser.designation && <span className="text-xs text-muted">{currentUser.designation}</span>}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 border-t border-line pt-5">
              <input
                ref={selfFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => e.target.files?.[0] && handleSelfAvatarUpload(e.target.files[0])}
              />
              <Button variant="secondary" icon={<Camera />} loading={uploadingSelfAvatar} onClick={() => selfFileRef.current?.click()}>
                {uploadingSelfAvatar ? 'Uploading…' : 'Change photo'}
              </Button>
              <Button variant="secondary" icon={<KeyRound />} onClick={openPasswordModal}>
                Change password
              </Button>
            </div>
          </CardBody>
        </Card>
      )}

      {/* Add employee dialog */}
      <Modal
        open={showAddForm}
        onClose={() => {
          setShowAddForm(false);
          resetForm();
        }}
        dismissible={!submitting}
        title="Add employee"
        description="Create an account the employee can sign in with straight away."
        footer={
          <>
            <Button
              variant="secondary"
              disabled={submitting}
              onClick={() => {
                setShowAddForm(false);
                resetForm();
              }}
            >
              Cancel
            </Button>
            <Button type="submit" form="add-employee-form" loading={submitting} disabled={uploadingAvatar}>
              Create employee
            </Button>
          </>
        }
      >
        <form id="add-employee-form" onSubmit={handleAddUser} className="space-y-4">
          {formError && <Alert tone="danger">{formError}</Alert>}

          <div className="flex items-center gap-4">
            <Avatar src={avatar || undefined} name={name || '?'} size={48} />
            <div>
              <input
                ref={formFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={e => e.target.files?.[0] && handleFormAvatarUpload(e.target.files[0])}
              />
              <Button size="sm" variant="secondary" icon={<Camera />} loading={uploadingAvatar} onClick={() => formFileRef.current?.click()}>
                {avatar ? 'Change photo' : 'Upload photo'}
              </Button>
              <p className="mt-1 text-xs text-muted">Optional. A default photo is used if none is uploaded.</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <FormField label="Full name" required>
              {id => <Input id={id} value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Priya Sharma" required autoComplete="off" />}
            </FormField>
            <FormField label="Username or email" required hint="Used to sign in, e.g. sujalkumar or name@company.com">
              {id => (
                <Input
                  id={id}
                  type="text"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="e.g. sujalkumar"
                  required
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                />
              )}
            </FormField>
            <FormField label="Designation" required>
              {id => <Input id={id} value={designation} onChange={e => setDesignation(e.target.value)} placeholder="e.g. Software Engineer" required />}
            </FormField>
            <FormField label="Role">
              {id => (
                <Select id={id} value={role} onChange={e => setRole(e.target.value as 'Employee' | 'Admin')}>
                  <option value="Employee">Employee</option>
                  {currentUser?.role === 'Super Admin' && <option value="Admin">Admin</option>}
                </Select>
              )}
            </FormField>
            <FormField
              label="Password"
              required
              className="sm:col-span-2"
              hint="8+ characters with an uppercase letter, a lowercase letter, a number and a special character."
            >
              {id => (
                <Input
                  id={id}
                  type={showPassword ? 'text' : 'password'}
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  required
                  autoComplete="new-password"
                  trailing={
                    <button
                      type="button"
                      onClick={() => setShowPassword(s => !s)}
                      className="rounded p-1.5 text-muted hover:text-ink cursor-pointer"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  }
                />
              )}
            </FormField>
          </div>
        </form>
      </Modal>
    </div>
  );
};
