import React, { useCallback, useRef, useState } from 'react';
import { useApp } from '../AppContext';
import { Lock, Mail, CheckCircle2, ShieldCheck, Check, RotateCcw, ArrowRight } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Alert, Button, FormField, Input, Label, Modal, cn } from './ui';
import { PasswordToggle } from './ChangePasswordModal';

interface ForgotPasswordModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ForgotPasswordModal: React.FC<ForgotPasswordModalProps> = ({ isOpen, onClose }) => {
  const { forgotPassword, resetPassword } = useApp();

  const [step, setStep] = useState<'EMAIL' | 'VERIFY_AND_RESET' | 'SUCCESS'>('EMAIL');
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  const handleRequestOtp = async (e: React.FormEvent | React.MouseEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    try {
      const res = await forgotPassword(email);
      setLoading(false);
      if (res.success) {
        setInfoMsg(res.message);
        setStep('VERIFY_AND_RESET');
      } else {
        setError(res.message || 'Unable to process reset request.');
      }
    } catch {
      setLoading(false);
      setError('Connection error. Please try again.');
    }
  };

  // Password policy validators
  const hasMinLength = newPassword.length >= 8;
  const hasUpper = /[A-Z]/.test(newPassword);
  const hasLower = /[a-z]/.test(newPassword);
  const hasNumber = /\d/.test(newPassword);
  const hasSpecial = /[@$!%*?&#^()_+=-]/.test(newPassword);
  const isPasswordValid = hasMinLength && hasUpper && hasLower && hasNumber && hasSpecial;
  const isMatching = newPassword && confirmPassword && newPassword === confirmPassword;

  const handleResetSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!isPasswordValid) {
      setError('Please ensure your new password satisfies all security requirements.');
      return;
    }

    if (!isMatching) {
      setError('New password and confirmation do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await resetPassword(email, otp, newPassword);
      setLoading(false);
      if (res.success) {
        confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
        setStep('SUCCESS');
      } else {
        setError(res.message || 'Failed to reset password. Please check your verification code.');
      }
    } catch {
      setLoading(false);
      setError('Connection error. Please check your network.');
    }
  };

  // Stable close handler so the dialog doesn't re-run its focus logic on every parent render
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const handleClose = useCallback(() => {
    setStep('EMAIL');
    setEmail('');
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    setInfoMsg('');
    onCloseRef.current();
  }, []);

  const rules = [
    { ok: hasMinLength, label: '8+ characters' },
    { ok: hasUpper, label: 'Uppercase (A–Z)' },
    { ok: hasLower, label: 'Lowercase (a–z)' },
    { ok: hasNumber, label: 'Number (0–9)' },
    { ok: hasSpecial, label: 'Special character (@$!%*?&#)' },
  ];

  const footer =
    step === 'EMAIL' ? (
      <>
        <Button variant="secondary" onClick={handleClose}>
          Cancel
        </Button>
        <Button type="submit" form="forgot-email-form" loading={loading}>
          {loading ? 'Sending code…' : 'Send verification code'}
          {!loading && <ArrowRight />}
        </Button>
      </>
    ) : step === 'VERIFY_AND_RESET' ? (
      <>
        <Button variant="secondary" onClick={handleClose}>
          Cancel
        </Button>
        <Button
          type="submit"
          form="forgot-reset-form"
          loading={loading}
          disabled={!isPasswordValid || !isMatching || otp.length !== 6}
        >
          {loading ? 'Updating…' : 'Reset password'}
        </Button>
      </>
    ) : (
      <Button onClick={handleClose} className="w-full sm:w-auto">
        Return to sign in
      </Button>
    );

  return (
    <Modal
      open={isOpen}
      onClose={handleClose}
      size="sm"
      title={step === 'SUCCESS' ? 'Password reset' : 'Reset your password'}
      description={
        step === 'EMAIL'
          ? "Enter your company email and we'll send you a verification code."
          : step === 'VERIFY_AND_RESET'
          ? `Enter the code sent to ${email} and choose a new password.`
          : undefined
      }
      footer={footer}
    >
      <div className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}

        {infoMsg && step === 'VERIFY_AND_RESET' && (
          <Alert tone="info" icon={<CheckCircle2 />}>
            {infoMsg}
          </Alert>
        )}

        {/* Step 1: email */}
        {step === 'EMAIL' && (
          <form id="forgot-email-form" onSubmit={handleRequestOtp}>
            <FormField label="Company email" required hint="Sign in with a username instead of an email? Ask your admin to reset your password.">
              {id => (
                <Input
                  id={id}
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  placeholder="name@kenzoinfosystems.com"
                  leadingIcon={<Mail />}
                />
              )}
            </FormField>
          </form>
        )}

        {/* Step 2: code + new password */}
        {step === 'VERIFY_AND_RESET' && (
          <form id="forgot-reset-form" onSubmit={handleResetSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="forgot-otp" required>
                  6-digit verification code
                </Label>
                <button
                  type="button"
                  onClick={handleRequestOtp}
                  disabled={loading}
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 hover:underline underline-offset-2 disabled:opacity-50 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" /> Resend code
                </button>
              </div>
              <Input
                id="forgot-otp"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                required
                value={otp}
                onChange={e => setOtp(e.target.value.replace(/\D/g, ''))}
                placeholder="123456"
                leadingIcon={<ShieldCheck />}
                className="font-mono tracking-[0.3em] tabular"
              />
            </div>

            <FormField label="New password" required>
              {id => (
                <Input
                  id={id}
                  type={showNewPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  placeholder="Create a strong password"
                  leadingIcon={<Lock />}
                  trailing={<PasswordToggle shown={showNewPassword} onToggle={() => setShowNewPassword(!showNewPassword)} />}
                />
              )}
            </FormField>

            <FormField label="Confirm new password" required error={confirmPassword && !isMatching ? 'Passwords do not match.' : undefined}>
              {id => (
                <Input
                  id={id}
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  value={confirmPassword}
                  onChange={e => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter the new password"
                  leadingIcon={<Lock />}
                  invalid={!!confirmPassword && !isMatching}
                  trailing={<PasswordToggle shown={showConfirmPassword} onToggle={() => setShowConfirmPassword(!showConfirmPassword)} />}
                />
              )}
            </FormField>

            {/* Password requirements */}
            <div className="rounded-md border border-line bg-slate-50 px-3 py-2.5">
              <p className="text-xs font-medium text-ink">Password requirements</p>
              <ul className="mt-1.5 grid grid-cols-1 gap-1 sm:grid-cols-2">
                {rules.map(r => (
                  <li key={r.label} className={cn('flex items-center gap-1.5 text-xs', r.ok ? 'text-success-strong' : 'text-muted')}>
                    <Check className={cn('w-3.5 h-3.5', r.ok ? 'text-success' : 'text-slate-300')} aria-hidden />
                    {r.label}
                    <span className="sr-only">{r.ok ? '(met)' : '(not met)'}</span>
                  </li>
                ))}
              </ul>
            </div>
          </form>
        )}

        {/* Step 3: success */}
        {step === 'SUCCESS' && (
          <div className="flex flex-col items-center py-4 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <p className="mt-4 text-sm font-medium text-ink">Your password has been reset</p>
            <p className="mt-1 text-sm text-muted">You can now sign in with your new password.</p>
          </div>
        )}
      </div>
    </Modal>
  );
};
