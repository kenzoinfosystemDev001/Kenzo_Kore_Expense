import React, { useCallback, useEffect, useRef } from 'react';
import { useApp } from '../AppContext';
import { CheckCircle2 } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Badge, Button, Modal, formatINR } from './ui';

export const ApprovedExpenseModal: React.FC = () => {
  const { currentUser, approvedPopups, dismissApprovedPopup } = useApp();

  // First approved popup for the signed-in user
  const userPopup = approvedPopups.find(
    p =>
      (currentUser?.id && p.employeeId === currentUser.id) ||
      (currentUser?.name && p.employeeName && p.employeeName.toLowerCase() === currentUser.name.toLowerCase()),
  );

  useEffect(() => {
    if (userPopup) {
      confetti({
        particleCount: 100,
        spread: 80,
        origin: { y: 0.5 },
      });
    }
  }, [userPopup?.id]);

  // Stable close handler (the context re-renders on every poll)
  const popupIdRef = useRef<string | undefined>(userPopup?.id);
  popupIdRef.current = userPopup?.id;
  const dismissRef = useRef(dismissApprovedPopup);
  dismissRef.current = dismissApprovedPopup;
  const handleClose = useCallback(() => {
    if (popupIdRef.current) dismissRef.current(popupIdRef.current);
  }, []);

  return (
    <Modal
      open={!!userPopup}
      onClose={handleClose}
      size="sm"
      title="Expense approved"
      footer={
        <Button onClick={handleClose} className="w-full sm:w-auto">
          Got it
        </Button>
      }
    >
      {userPopup && (
        <div className="space-y-5">
          <div className="flex items-center gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-success-soft text-success">
              <CheckCircle2 className="w-6 h-6" />
            </div>
            <div className="min-w-0">
              <p className="text-sm text-muted">Your claim has been reviewed and approved.</p>
              <p className="mt-0.5 text-2xl font-semibold tracking-tight text-ink tabular">{formatINR(userPopup.amount)}</p>
            </div>
          </div>

          <dl className="divide-y divide-line rounded-md border border-line text-sm">
            <div className="grid grid-cols-3 gap-3 px-4 py-2.5">
              <dt className="text-muted">Title</dt>
              <dd className="col-span-2 font-medium text-ink break-words">{userPopup.title}</dd>
            </div>
            <div className="grid grid-cols-3 gap-3 px-4 py-2.5">
              <dt className="text-muted">Category</dt>
              <dd className="col-span-2">
                <Badge tone="neutral">{userPopup.category}</Badge>
              </dd>
            </div>
            {userPopup.description && (
              <div className="grid grid-cols-3 gap-3 px-4 py-2.5">
                <dt className="text-muted">Purpose</dt>
                <dd className="col-span-2 text-ink leading-relaxed break-words">{userPopup.description}</dd>
              </div>
            )}
          </dl>

          {userPopup.comment && (
            <div className="rounded-md border border-line bg-slate-50 px-4 py-3">
              <p className="text-xs font-medium text-muted">Reviewer comment</p>
              <p className="mt-1 text-sm text-ink">“{userPopup.comment}”</p>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
};
