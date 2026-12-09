import React, { useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from './utils';

const control =
  'w-full rounded-md border border-line bg-white text-sm text-ink shadow-sm transition-colors ' +
  'placeholder:text-slate-400 hover:border-slate-300 ' +
  'focus:outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-600/20 ' +
  'disabled:bg-slate-50 disabled:text-muted disabled:cursor-not-allowed ' +
  'aria-[invalid=true]:border-danger aria-[invalid=true]:focus:ring-danger/20';

export const Label: React.FC<React.LabelHTMLAttributes<HTMLLabelElement> & { required?: boolean }> = ({
  className,
  children,
  required,
  ...rest
}) => (
  <label className={cn('block text-xs font-medium text-ink', className)} {...rest}>
    {children}
    {required && <span className="text-danger ml-0.5" aria-hidden>*</span>}
  </label>
);

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  /** Icon shown inside the field on the left */
  leadingIcon?: React.ReactNode;
  /** Element shown inside the field on the right (e.g. show-password button) */
  trailing?: React.ReactNode;
  invalid?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, leadingIcon, trailing, invalid, ...rest }, ref) => (
    <div className="relative">
      {leadingIcon && (
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 [&_svg]:w-4 [&_svg]:h-4">
          {leadingIcon}
        </span>
      )}
      <input
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(control, 'h-9 px-3', leadingIcon && 'pl-9', trailing && 'pr-10', className)}
        {...rest}
      />
      {trailing && <span className="absolute right-1.5 top-1/2 -translate-y-1/2">{trailing}</span>}
    </div>
  ),
);
Input.displayName = 'Input';

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(
  ({ className, children, invalid, ...rest }, ref) => (
    <div className="relative">
      <select
        ref={ref}
        aria-invalid={invalid || undefined}
        className={cn(control, 'h-9 pl-3 pr-9 appearance-none cursor-pointer', className)}
        {...rest}
      >
        {children}
      </select>
      <ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" aria-hidden />
    </div>
  ),
);
Select.displayName = 'Select';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  ({ className, invalid, rows = 3, ...rest }, ref) => (
    <textarea
      ref={ref}
      rows={rows}
      aria-invalid={invalid || undefined}
      className={cn(control, 'px-3 py-2 resize-y', className)}
      {...rest}
    />
  ),
);
Textarea.displayName = 'Textarea';

interface FormFieldProps {
  label: React.ReactNode;
  /** Help text under the control */
  hint?: React.ReactNode;
  error?: React.ReactNode;
  required?: boolean;
  className?: string;
  /** Render-prop receives the generated id so label and control are linked */
  children: (id: string) => React.ReactNode;
}

/** Label + control + hint/error, with accessible wiring. */
export const FormField: React.FC<FormFieldProps> = ({ label, hint, error, required, className, children }) => {
  const id = useId();
  return (
    <div className={cn('space-y-1.5', className)}>
      <Label htmlFor={id} required={required}>
        {label}
      </Label>
      {children(id)}
      {error ? (
        <p className="text-xs text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
};
