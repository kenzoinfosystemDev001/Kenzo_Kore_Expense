import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { KenzoLogo } from './KenzoLogo';
import { ForgotPasswordModal } from './ForgotPasswordModal';
import { UserRound, Lock, Eye, EyeOff, Receipt, CheckSquare, FileBarChart } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Alert, Button, FormField, Input, Label } from './ui';

const CAPABILITIES = [
  { icon: Receipt, title: 'Submit and track claims', text: 'Capture receipts, file expenses and follow every claim to reimbursement.' },
  { icon: CheckSquare, title: 'Approval workflow', text: 'Reviewers approve, return or reject claims with a full audit trail.' },
  { icon: FileBarChart, title: 'Reports and exports', text: 'Spend by category and department, exported to Excel, PDF or CSV.' },
];

export const AuthView: React.FC = () => {
  const { login } = useApp();

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [isForgotModalOpen, setIsForgotModalOpen] = useState(false);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');

    try {
      const res = await login(loginEmail, loginPassword);
      setLoginLoading(false);
      if (res.success) {
        confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 }
        });
      } else {
        setLoginError(res.message || 'Invalid username, email or password.');
      }
    } catch {
      setLoginLoading(false);
      setLoginError('Connection to authentication service failed. Please check backend server.');
    }
  };

  return (
    <div className="min-h-screen bg-canvas lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <ForgotPasswordModal isOpen={isForgotModalOpen} onClose={() => setIsForgotModalOpen(false)} />

      {/* Brand panel */}
      <aside className="hidden lg:flex flex-col justify-between bg-navy-700 px-12 py-10 text-navy-100">
        <div className="flex items-center gap-3">
          <KenzoLogo size={36} className="w-9 h-9" />
          <div className="leading-tight">
            <div className="text-base font-semibold text-white tracking-tight">Kenzo Kore</div>
            <div className="text-xs text-navy-200">Expense Management</div>
          </div>
        </div>

        <div className="max-w-md">
          <h1 className="text-3xl font-semibold tracking-tight text-white leading-tight">
            Company spend, claims and approvals in one place.
          </h1>
          <ul className="mt-10 space-y-6">
            {CAPABILITIES.map(c => (
              <li key={c.title} className="flex gap-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-white/10 text-teal-300">
                  <c.icon className="w-[18px] h-[18px]" />
                </span>
                <div>
                  <p className="text-sm font-medium text-white">{c.title}</p>
                  <p className="mt-0.5 text-sm text-navy-200 leading-relaxed">{c.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-navy-300">© {new Date().getFullYear()} Kenzo Infosystems</p>
      </aside>

      {/* Sign-in panel */}
      <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6 lg:bg-white">
        <div className="w-full max-w-sm">
          <div className="mb-8 flex items-center gap-3 lg:hidden">
            <KenzoLogo size={32} className="w-8 h-8" />
            <div className="leading-tight">
              <div className="text-base font-semibold text-ink tracking-tight">Kenzo Kore</div>
              <div className="text-xs text-muted">Expense Management</div>
            </div>
          </div>

          <div className="rounded-xl border border-line bg-white p-6 shadow-card sm:p-8 lg:border-0 lg:p-0 lg:shadow-none">
            <h2 className="text-xl font-semibold tracking-tight text-ink">Sign in</h2>
            <p className="mt-1 text-sm text-muted">Use your username or company email and password.</p>

            {loginError && (
              <Alert tone="danger" className="mt-5">
                {loginError}
              </Alert>
            )}

            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4" noValidate={false}>
              <FormField label="Username or email">
                {id => (
                  <Input
                    id={id}
                    type="text"
                    autoComplete="username"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    value={loginEmail}
                    onChange={e => setLoginEmail(e.target.value)}
                    placeholder="e.g. sujalkumar or name@company.com"
                    leadingIcon={<UserRound />}
                    className="h-10"
                    required
                  />
                )}
              </FormField>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <Label htmlFor="login-password">Password</Label>
                  <button
                    type="button"
                    onClick={() => setIsForgotModalOpen(true)}
                    className="text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline underline-offset-2 cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </div>
                <Input
                  id="login-password"
                  type={showLoginPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={loginPassword}
                  onChange={e => setLoginPassword(e.target.value)}
                  placeholder="Enter your password"
                  leadingIcon={<Lock />}
                  className="h-10"
                  required
                  trailing={
                    <button
                      type="button"
                      onClick={() => setShowLoginPassword(!showLoginPassword)}
                      className="rounded p-1.5 text-slate-400 hover:text-ink cursor-pointer"
                      aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showLoginPassword}
                    >
                      {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  }
                />
              </div>

              <Button type="submit" size="lg" loading={loginLoading} className="w-full">
                {loginLoading ? 'Signing in…' : 'Sign in'}
              </Button>
            </form>

            <p className="mt-6 border-t border-line pt-5 text-center text-xs text-muted">
              Don't have an account? Ask your administrator to create one for you.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
};
