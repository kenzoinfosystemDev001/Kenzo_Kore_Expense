import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, ReactNode } from 'react';
import { User, Expense, ExpenseStatus, ExpenseCategory, PaymentMethod, ExpenseItem, ApprovedPopup } from './types';
import { API_BASE_URL, TOKEN_KEY, apiRequest, getToken, setUnauthorizedHandler } from './api/client';

export { API_BASE_URL };

/** Result of an action that changes data on the server. */
export interface ActionResult {
  success: boolean;
  message: string;
}

interface AppContextProps {
  currentUser: User | null;
  isAuthenticated: boolean;
  authLoading: boolean;
  users: User[];
  expenses: Expense[];
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  login: (email: string, password: string) => Promise<{ success: boolean; message?: string }>;
  logout: () => void;
  // Password Recovery Methods
  forgotPassword: (email: string) => Promise<{ success: boolean; message: string }>;
  resetPassword: (email: string, otp: string, newPassword: string) => Promise<{ success: boolean; message: string }>;
  addUser: (userData: { name: string; email: string; password?: string; role?: string; designation?: string; departmentId?: string; avatar?: string }) => Promise<{ success: boolean; message?: string; user?: any }>;
  deleteUser: (userId: string) => Promise<{ success: boolean; message?: string }>;
  updateUserPassword: (userId: string, newPassword: string, currentPassword?: string) => Promise<{ success: boolean; message?: string }>;
  updateUserAvatar: (userId: string, avatarUrl: string) => Promise<boolean>;
  uploadAvatarImage: (file: File) => Promise<string>;
  createExpense: (expenseData: {
    title: string;
    category: ExpenseCategory;
    amount: number;
    currency: string;
    date: string;
    paymentMethod: PaymentMethod;
    merchant: string;
    businessPurpose: string;
    billable: boolean;
    location: string;
    description: string;
    receiptUrl?: string;
    taxAmount: number;
    referenceNumber?: string;
    tags: string[];
    items: ExpenseItem[];
    isDraft?: boolean;
  }) => Promise<ActionResult>;
  /** Approve / return / reject. `status` in the result is the claim's real new status. */
  updateExpenseStatus: (
    expenseId: string,
    status: ExpenseStatus,
    comment?: string,
  ) => Promise<ActionResult & { newStatus?: ExpenseStatus }>;
  updateExpense: (expenseId: string, expenseData: Partial<Expense>) => Promise<ActionResult>;
  deleteExpense: (expenseId: string) => Promise<ActionResult>;
  approvedPopups: ApprovedPopup[];
  dismissApprovedPopup: (id: string) => void;
  isPasswordModalOpen: boolean;
  openPasswordModal: () => void;
  closePasswordModal: () => void;
}

const AppContext = createContext<AppContextProps | undefined>(undefined);

const DEFAULT_AVATAR = 'https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?auto=format&fit=crop&w=150&h=150&q=80';
const POLL_INTERVAL_MS = 15_000;
const SYNC_CHANNEL = 'kenzo_kore_realtime_sync';

const STATUS_FROM_API: Record<string, ExpenseStatus> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  PENDING_MANAGER: 'Pending Manager',
  PENDING_FINANCE: 'Pending Finance',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
  REIMBURSED: 'Reimbursed',
  RETURNED: 'Returned',
};

const toDisplayRole = (role: string): User['role'] =>
  (role === 'SUPER_ADMIN' ? 'Super Admin' : role === 'ADMIN' ? 'Admin' : 'Employee') as User['role'];

/** Local calendar date (YYYY-MM-DD), not UTC: avoids "yesterday" before 05:30 IST. */
export const todayLocal = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Turns a data URL into a Blob so a compressed image can be uploaded as a file. */
const dataUrlToBlob = (dataUrl: string): Blob => {
  const [head, b64] = dataUrl.split(',');
  const mime = /data:([^;]+)/.exec(head)?.[1] || 'image/jpeg';
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Blob([bytes], { type: mime });
};

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(false);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [userList, setUserList] = useState<User[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [currentTab, setCurrentTab] = useState<string>('dashboard');

  const previousExpensesRef = useRef<Record<string, string>>({});
  const currentUserRef = useRef<User | null>(currentUser);
  currentUserRef.current = currentUser;

  // Raw responses from the last refresh: unchanged data doesn't re-render the whole app
  const lastUsersJsonRef = useRef('');
  const lastExpensesJsonRef = useRef('');
  // One refresh at a time; a refresh started before logout/login must not write into the new session
  const refreshInFlightRef = useRef<Promise<void> | null>(null);
  const refreshQueuedRef = useRef(false);
  const sessionGenerationRef = useRef(0);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const [approvedPopups, setApprovedPopups] = useState<ApprovedPopup[]>(() => {
    try {
      const saved = localStorage.getItem('kenzo_approved_popups');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const clearSessionState = useCallback(() => {
    sessionGenerationRef.current++;
    localStorage.removeItem(TOKEN_KEY);
    setCurrentUser(null);
    setIsAuthenticated(false);
    setUserList([]);
    setExpenses([]);
    previousExpensesRef.current = {};
    lastUsersJsonRef.current = '';
    lastExpensesJsonRef.current = '';
  }, []);

  // Any 401 from the API (account deleted, password changed elsewhere, token expired) signs out
  useEffect(() => {
    setUnauthorizedHandler(clearSessionState);
    return () => setUnauthorizedHandler(null);
  }, [clearSessionState]);

  /** Tell other open tabs that data changed (this tab's own listener does not receive it). */
  const notifyRealtimeSync = () => {
    try {
      channelRef.current?.postMessage({ type: 'DATA_UPDATED', timestamp: Date.now() });
    } catch {
      /* channel closed */
    }
  };

  const doRefresh = async () => {
    if (!getToken()) return;
    const generation = sessionGenerationRef.current;

    const [usersRes, expensesRes] = await Promise.all([apiRequest<any[]>('/auth/users'), apiRequest<any[]>('/expenses')]);
    // Signed out (or someone else signed in) while this was loading: drop the result
    if (generation !== sessionGenerationRef.current) return;

    let users: any[] | null = null;
    if (usersRes.ok && Array.isArray(usersRes.data)) {
      users = usersRes.data;
      const json = JSON.stringify(users);
      if (json !== lastUsersJsonRef.current) {
        lastUsersJsonRef.current = json;
        setUserList(
          users.map((u: any) => ({
            id: u.id,
            name: u.name,
            email: u.email || '',
            avatar: u.avatar || DEFAULT_AVATAR,
            role: toDisplayRole(u.role),
            designation: u.designation,
            departmentId: u.departmentId,
            costCenterId: u.costCenterId,
            joiningDate: u.joiningDate ? u.joiningDate.split('T')[0] : '',
          })) as User[],
        );
      }
    }

    if (!expensesRes.ok || !Array.isArray(expensesRes.data)) return;
    const expensesData = expensesRes.data;
    const json = JSON.stringify(expensesData);
    if (json === lastExpensesJsonRef.current) return;
    lastExpensesJsonRef.current = json;

    const nameById = new Map<string, string>(
      (users || JSON.parse(lastUsersJsonRef.current || '[]')).map((u: any) => [u.id, u.name]),
    );
    const prevStatuses = previousExpensesRef.current;
    const updatedStatuses: Record<string, string> = {};
    const activeUser = currentUserRef.current;

    const mappedExpenses: Expense[] = expensesData.map((e: any): Expense => {
      const statusMapped: ExpenseStatus = STATUS_FROM_API[e.status] || 'Draft';
      updatedStatuses[e.id] = statusMapped;

      // Real-time approval notification for the claim's owner
      const prevStatus = prevStatuses[e.id];
      if (
        prevStatus &&
        prevStatus !== 'Approved' &&
        prevStatus !== 'Reimbursed' &&
        (statusMapped === 'Approved' || statusMapped === 'Reimbursed') &&
        activeUser &&
        e.employeeId === activeUser.id
      ) {
        const lastApproval = e.approvals && e.approvals.length > 0 ? e.approvals[e.approvals.length - 1] : null;
        const newPopup: ApprovedPopup = {
          id: e.id + '_' + Date.now(),
          expenseId: e.id,
          employeeId: e.employeeId,
          employeeName: e.employee?.name || activeUser.name,
          title: e.title,
          description: e.businessPurpose || e.description || 'Expense claim verified and approved by Admin.',
          category: e.category,
          amount: e.amount,
          comment: lastApproval?.comment || 'Verified & Approved',
          approvedAt: new Date().toISOString(),
        };
        setApprovedPopups(prev => {
          if (prev.some(p => p.expenseId === e.id)) return prev;
          const updated = [newPopup, ...prev];
          localStorage.setItem('kenzo_approved_popups', JSON.stringify(updated));
          return updated;
        });
      }

      return {
        id: e.id,
        title: e.title,
        employeeId: e.employeeId,
        employeeName: e.employee ? e.employee.name : 'Corporate Staff',
        departmentName: e.department?.name || '',
        departmentId: e.departmentId,
        costCenterId: e.costCenterId,
        category: e.category || 'Other',
        amount: e.amount,
        currency: e.currency || 'INR',
        date: e.date ? e.date.split('T')[0] : '',
        paymentMethod: e.paymentMethod || 'UPI',
        status: statusMapped,
        merchant: e.merchant || '',
        businessPurpose: e.businessPurpose || '',
        billable: e.billable || false,
        location: e.location || '',
        description: e.description || '',
        receiptUrl: e.receiptUrl,
        taxAmount: e.taxAmount || 0,
        referenceNumber: e.referenceNumber,
        tags: e.tags || [],
        items: e.items || [],
        policyViolations: [],
        duplicateDetected: false,
        history:
          [...(e.approvals || [])]
            .sort((a: any, b: any) => String(a.createdAt).localeCompare(String(b.createdAt)))
            .map((a: any) => ({
              id: a.id,
              status: STATUS_FROM_API[a.status] || 'Submitted',
              updatedBy: nameById.get(a.approverId) || 'Reviewer',
              updatedAt: a.createdAt,
              comment: a.comment,
            })) || [],
      };
    });

    previousExpensesRef.current = updatedStatuses;
    setExpenses(mappedExpenses);
  };

  /** Refresh from the server. Calls made while one is running are merged into a single follow-up. */
  const refreshData = async (): Promise<void> => {
    if (refreshInFlightRef.current) {
      refreshQueuedRef.current = true;
      return refreshInFlightRef.current;
    }
    const run = (async () => {
      try {
        do {
          refreshQueuedRef.current = false;
          await doRefresh();
        } while (refreshQueuedRef.current);
      } catch (err) {
        console.error('Failed to refresh data:', err);
      } finally {
        refreshInFlightRef.current = null;
      }
    })();
    refreshInFlightRef.current = run;
    return run;
  };
  const refreshRef = useRef(refreshData);
  refreshRef.current = refreshData;

  useEffect(() => {
    const initAuth = async () => {
      if (getToken()) {
        const res = await apiRequest('/auth/me');
        if (res.ok && res.data) {
          setCurrentUser(res.data);
          setIsAuthenticated(true);
          await refreshRef.current();
        } else if (res.status === 401 || res.status === 403) {
          clearSessionState();
        }
      }
      setAuthLoading(false);
    };
    initAuth();
  }, [clearSessionState]);

  // Background sync: poll while the tab is visible, refresh when it comes back, listen to other tabs
  useEffect(() => {
    if (!isAuthenticated) return;

    const tick = () => {
      if (document.visibilityState === 'visible') refreshRef.current();
    };
    const syncInterval = window.setInterval(tick, POLL_INTERVAL_MS);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshRef.current();
    };
    document.addEventListener('visibilitychange', onVisibility);

    if ('BroadcastChannel' in window) {
      try {
        const bc = new BroadcastChannel(SYNC_CHANNEL);
        bc.onmessage = event => {
          if (event.data?.type === 'DATA_UPDATED') refreshRef.current();
        };
        channelRef.current = bc;
      } catch {
        channelRef.current = null;
      }
    }

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'kenzo_approved_popups' && e.newValue) {
        try {
          setApprovedPopups(JSON.parse(e.newValue));
        } catch {
          /* ignore */
        }
      }
    };
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.clearInterval(syncInterval);
      document.removeEventListener('visibilitychange', onVisibility);
      channelRef.current?.close();
      channelRef.current = null;
      window.removeEventListener('storage', handleStorageChange);
    };
  }, [isAuthenticated]);

  // ==========================================
  // AUTHENTICATION: LOGIN & LOGOUT
  // ==========================================

  const login = async (email: string, password: string): Promise<{ success: boolean; message?: string }> => {
    const res = await apiRequest('/auth/login', { method: 'POST', body: { email, password }, auth: false });
    if (!res.ok) {
      return { success: false, message: res.status === 0 ? res.message : res.data?.message || 'Invalid username, email or password.' };
    }
    if (res.data?.user && res.data?.accessToken) {
      clearSessionState(); // drop anything left from a previous session in this tab
      localStorage.setItem(TOKEN_KEY, res.data.accessToken);
      currentUserRef.current = res.data.user;
      setCurrentUser(res.data.user);
      // Load data before showing the app, so the dashboard doesn't flash empty totals
      await refreshData();
      setIsAuthenticated(true);
      return { success: true };
    }
    return { success: false, message: 'Invalid username, email or password.' };
  };

  const logout = () => {
    clearSessionState();
  };

  // ==========================================
  // PASSWORD RECOVERY
  // ==========================================

  const forgotPassword = async (email: string) => {
    const res = await apiRequest('/auth/forgot-password', { method: 'POST', body: { email }, auth: false });
    return { success: res.ok, message: res.ok ? res.data?.message || 'Password reset request processed.' : res.message };
  };

  const resetPassword = async (email: string, otp: string, newPassword: string) => {
    const res = await apiRequest('/auth/reset-password', { method: 'POST', body: { email, otp, newPassword }, auth: false });
    return { success: res.ok, message: res.ok ? res.data?.message || 'Password reset successfully' : res.message };
  };

  // ==========================================
  // USER ADMINISTRATION
  // ==========================================

  const addUser: AppContextProps['addUser'] = async userData => {
    const res = await apiRequest('/auth/register', {
      method: 'POST',
      body: {
        name: userData.name,
        email: userData.email,
        password: userData.password ? userData.password.trim() : '',
        role: userData.role || 'Employee',
        designation: userData.designation || 'Corporate Staff',
        departmentId: userData.departmentId,
        avatar: userData.avatar && userData.avatar.trim() ? userData.avatar.trim() : DEFAULT_AVATAR,
      },
    });
    if (!res.ok) return { success: false, message: res.message || 'Failed to register employee' };
    notifyRealtimeSync();
    await refreshData();
    return { success: true, message: res.data?.message, user: res.data?.user };
  };

  const deleteUser = async (userId: string): Promise<{ success: boolean; message?: string }> => {
    const res = await apiRequest(`/auth/users/${userId}`, { method: 'DELETE' });
    if (!res.ok) return { success: false, message: res.message || 'Failed to delete user' };
    notifyRealtimeSync();
    await refreshData();
    return { success: true, message: res.data?.message };
  };

  const updateUserPassword = async (
    userId: string,
    newPassword: string,
    currentPassword?: string,
  ): Promise<{ success: boolean; message?: string }> => {
    const res = await apiRequest(`/auth/users/${userId}/password`, {
      method: 'PUT',
      body: { password: newPassword, ...(currentPassword !== undefined ? { currentPassword } : {}) },
    });
    if (!res.ok) return { success: false, message: res.message || 'Failed to update password.' };
    // Changing your own password signs out other sessions; this one continues with a fresh token
    if (res.data?.accessToken) localStorage.setItem(TOKEN_KEY, res.data.accessToken);
    return { success: true, message: res.data?.message };
  };

  const uploadAvatarImage = async (file: File): Promise<string> => {
    if (!file || !file.type.startsWith('image/')) {
      throw new Error('Please select an image file (PNG, JPG, JPEG, WEBP)');
    }
    if (file.size > 10 * 1024 * 1024) {
      throw new Error('Image is too large. Please choose one under 10 MB.');
    }

    // 1. Shrink to a 320px JPEG in the browser
    const optimizedDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed reading image from local folder'));
      reader.onload = e => {
        const img = new Image();
        img.onerror = () => reject(new Error('Failed decoding image file'));
        img.onload = () => {
          const MAX_DIM = 320;
          let { width, height } = img;
          if (width > height && width > MAX_DIM) {
            height = Math.round((height * MAX_DIM) / width);
            width = MAX_DIM;
          } else if (height >= width && height > MAX_DIM) {
            width = Math.round((width * MAX_DIM) / height);
            height = MAX_DIM;
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(reader.result as string);
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', 0.88));
        };
        img.src = e.target?.result as string;
      };
      reader.readAsDataURL(file);
    });

    // 2. Upload the small version (not the original multi-MB photo)
    const formData = new FormData();
    formData.append('file', dataUrlToBlob(optimizedDataUrl), 'avatar.jpg');
    const res = await apiRequest('/receipts/upload', { method: 'POST', formData });
    if (res.ok && res.data?.fileUrl) return res.data.fileUrl;

    // 3. Storage unavailable: the small inline image is still fine for an avatar
    console.warn('Avatar upload failed, using inline image:', res.message);
    return optimizedDataUrl;
  };

  const updateUserAvatar = async (userId: string, avatarUrl: string): Promise<boolean> => {
    const res = await apiRequest(`/auth/users/${userId}`, { method: 'PUT', body: { avatar: avatarUrl } });
    if (!res.ok) return false;
    setCurrentUser(prev => (prev && prev.id === userId ? { ...prev, avatar: avatarUrl } : prev));
    setUserList(prev => prev.map(u => (u.id === userId ? { ...u, avatar: avatarUrl } : u)));
    notifyRealtimeSync();
    await refreshData();
    return true;
  };

  // ==========================================
  // EXPENSES
  // ==========================================

  const createExpense: AppContextProps['createExpense'] = async expenseData => {
    if (!currentUser) return { success: false, message: 'Please sign in again.' };
    const res = await apiRequest('/expenses', { method: 'POST', body: expenseData });
    if (!res.ok) return { success: false, message: res.message };
    notifyRealtimeSync();
    await refreshData();
    return { success: true, message: res.data?.message || 'Expense saved.' };
  };

  const dismissApprovedPopup = (id: string) => {
    setApprovedPopups(prev => {
      const updated = prev.filter(p => p.id !== id);
      localStorage.setItem('kenzo_approved_popups', JSON.stringify(updated));
      return updated;
    });
  };

  const updateExpenseStatus: AppContextProps['updateExpenseStatus'] = async (expenseId, status, comment) => {
    const endpoint = status === 'Returned' ? 'return' : status === 'Rejected' ? 'reject' : 'approve';
    const res = await apiRequest(`/approvals/${expenseId}/${endpoint}`, { method: 'POST', body: { comment } });
    // Refresh either way: on a conflict the claim's real status is shown
    notifyRealtimeSync();
    await refreshData();
    if (!res.ok) return { success: false, message: res.message };
    return {
      success: true,
      message: res.data?.message || 'Done.',
      newStatus: STATUS_FROM_API[res.data?.status] || undefined,
    };
  };

  const updateExpense = async (expenseId: string, expenseData: Partial<Expense>): Promise<ActionResult> => {
    const res = await apiRequest(`/expenses/${expenseId}`, { method: 'PUT', body: expenseData });
    if (!res.ok) return { success: false, message: res.message };
    notifyRealtimeSync();
    await refreshData();
    return { success: true, message: res.data?.message || 'Expense updated.' };
  };

  const deleteExpense = async (expenseId: string): Promise<ActionResult> => {
    const res = await apiRequest(`/expenses/${expenseId}`, { method: 'DELETE' });
    if (!res.ok) return { success: false, message: res.message };
    notifyRealtimeSync();
    await refreshData();
    return { success: true, message: res.data?.message || 'Expense deleted.' };
  };

  const [isPasswordModalOpen, setIsPasswordModalOpen] = useState(false);
  const openPasswordModal = useCallback(() => setIsPasswordModalOpen(true), []);
  const closePasswordModal = useCallback(() => setIsPasswordModalOpen(false), []);

  // Single light theme: clear any class left behind by the old dark-mode toggle
  useEffect(() => {
    document.documentElement.classList.remove('dark', 'light');
    localStorage.removeItem('kenzo_theme');
  }, []);

  // Functions are recreated each render but always call the latest code; the value object only
  // changes when data changes, so polling with no new data doesn't re-render every screen.
  const actionsRef = useRef({
    login, logout, forgotPassword, resetPassword, addUser, deleteUser, updateUserPassword,
    updateUserAvatar, uploadAvatarImage, createExpense, updateExpenseStatus, updateExpense,
    deleteExpense, dismissApprovedPopup,
  });
  actionsRef.current = {
    login, logout, forgotPassword, resetPassword, addUser, deleteUser, updateUserPassword,
    updateUserAvatar, uploadAvatarImage, createExpense, updateExpenseStatus, updateExpense,
    deleteExpense, dismissApprovedPopup,
  };
  const stableActions = useMemo(() => {
    const a = actionsRef;
    return {
      login: (...args: Parameters<typeof login>) => a.current.login(...args),
      logout: () => a.current.logout(),
      forgotPassword: (...args: Parameters<typeof forgotPassword>) => a.current.forgotPassword(...args),
      resetPassword: (...args: Parameters<typeof resetPassword>) => a.current.resetPassword(...args),
      addUser: (...args: Parameters<typeof addUser>) => a.current.addUser(...args),
      deleteUser: (...args: Parameters<typeof deleteUser>) => a.current.deleteUser(...args),
      updateUserPassword: (...args: Parameters<typeof updateUserPassword>) => a.current.updateUserPassword(...args),
      updateUserAvatar: (...args: Parameters<typeof updateUserAvatar>) => a.current.updateUserAvatar(...args),
      uploadAvatarImage: (...args: Parameters<typeof uploadAvatarImage>) => a.current.uploadAvatarImage(...args),
      createExpense: (...args: Parameters<typeof createExpense>) => a.current.createExpense(...args),
      updateExpenseStatus: (...args: Parameters<typeof updateExpenseStatus>) => a.current.updateExpenseStatus(...args),
      updateExpense: (...args: Parameters<typeof updateExpense>) => a.current.updateExpense(...args),
      deleteExpense: (...args: Parameters<typeof deleteExpense>) => a.current.deleteExpense(...args),
      dismissApprovedPopup: (...args: Parameters<typeof dismissApprovedPopup>) => a.current.dismissApprovedPopup(...args),
    };
  }, []);

  const value = useMemo<AppContextProps>(
    () => ({
      currentUser,
      isAuthenticated,
      authLoading,
      users: userList,
      expenses,
      currentTab,
      setCurrentTab,
      approvedPopups,
      isPasswordModalOpen,
      openPasswordModal,
      closePasswordModal,
      ...stableActions,
    }),
    [currentUser, isAuthenticated, authLoading, userList, expenses, currentTab, approvedPopups, isPasswordModalOpen, openPasswordModal, closePasswordModal, stableActions],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (context === undefined) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
