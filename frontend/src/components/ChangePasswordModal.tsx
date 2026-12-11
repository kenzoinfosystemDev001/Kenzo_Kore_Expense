import React, { useCallback, useRef, useState } from 'react';
import { useApp } from '../AppContext';
import { CheckCircle2, Eye, EyeOff, Lock, ShieldCheck } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Alert, Button, FormField, Input, Modal } from './ui';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

/** Show/hide toggle rendered inside password inputs. */
export const PasswordToggle: React.FC<{ shown: boolean; onToggle: () => void }> = ({ shown, onToggle }) => (
  <button
    type="button"
    onClick={onToggle}
    className="rounded p-1.5 text-slate-400 hover:text-ink cursor-pointer"
    aria-label={shown ? 'Hide password' : 'Show password'}
    aria-pressed={shown}
  >
    {shown ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
  </button>
);

export const ChangePasswordModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const { currentUser, updateUserPassword } = useApp();

  const [currentPassword, setCurrentPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Stable close handler so the dialog doesn't re-run its focus logic on every parent render
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const handleClose = useCallback(() => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
    onCloseRef.current();
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    setError('');
    setSuccessMsg('');

    if (!currentPassword) {
      setError('Please enter your current password.');
      return;
    }

    if (!newPassword || newPassword.length < 8) {
      setError('New password must be at least 8 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New password and confirm password do not match.');
      return;
    }

    setLoading(true);
    try {
      const result = await updateUserPassword(currentUser.id, newPassword, currentPassword);
      setLoading(false);

      if (result.success) {
        setSuccessMsg('Your password has been updated.');
        confetti({ particleCount: 80, spread: 60, origin: { y: 0.6 } });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setTimeout(() => {
          onCloseRef.current();
          setSuccessMsg('');
        }, 2000);
      } else {
        setError(result.message || 'Failed to update password.');
      }
    } catch (err) {
      setLoading(false);
      setError('An error occurred while updating your password.');
    }
  };

  return (
    <Modal
      open={isOpen && !!currentUser}
      onClose={handleClose}
      size="sm"
      title="Change password"
      description={
        currentUser && (
          <>
            For <span className="font-medium text-ink">{currentUser.email}</span>
          </>
        )
      }
      footer={
        <>
          <Button variant="secondary" onClick={handleClose}>
            Cancel
          </Button>
          <Button type="submit" form="change-password-form" loading={loading}>
            {loading ? 'Updating…' : 'Update password'}
          </Button>
        </>
      }
    >
      <form id="change-password-form" onSubmit={handleSubmit} className="space-y-4">
        {error && <Alert tone="danger">{error}</Alert>}
        {successMsg && (
          <Alert tone="success" icon={<CheckCircle2 />}>
            {successMsg}
          </Alert>
        )}

        <FormField label="Current password" required>
          {id => (
            <Input
              id={id}
              type={showCurrentPassword ? 'text' : 'password'}
              autoComplete="current-password"
              required
              value={currentPassword}
              onChange={e => setCurrentPassword(e.target.value)}
              placeholder="Enter your current password"
              leadingIcon={<Lock />}
              trailing={<PasswordToggle shown={showCurrentPassword} onToggle={() => setShowCurrentPassword(!showCurrentPassword)} />}
            />
          )}
        </FormField>

        <FormField label="New password" hint="8+ characters with an uppercase letter, a lowercase letter, a number and a special character." required>
          {id => (
            <Input
              id={id}
              type={showNewPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              placeholder="Enter a new password"
              leadingIcon={<Lock />}
              trailing={<PasswordToggle shown={showNewPassword} onToggle={() => setShowNewPassword(!showNewPassword)} />}
            />
          )}
        </FormField>

        <FormField label="Confirm new password" required>
          {id => (
            <Input
              id={id}
              type={showConfirmPassword ? 'text' : 'password'}
              autoComplete="new-password"
              required
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="Re-enter the new password"
              leadingIcon={<ShieldCheck />}
              invalid={!!confirmPassword && confirmPassword !== newPassword}
              trailing={<PasswordToggle shown={showConfirmPassword} onToggle={() => setShowConfirmPassword(!showConfirmPassword)} />}
            />
          )}
        </FormField>
      </form>
    </Modal>
  );
};
