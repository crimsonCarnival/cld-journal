'use client';

import { ArrowRight, LoaderCircle, LockKeyhole, Mail } from 'lucide-react';
import { useId, useState, type InputHTMLAttributes } from 'react';

type TextFieldProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  error?: string;
  hint?: string;
};

export function TextField({ label, error, hint, ...input }: TextFieldProps) {
  const id = useId();
  const [focused, setFocused] = useState(false);
  const Icon = input.type === 'password' ? LockKeyhole : Mail;
  const describedBy = error || hint ? `${id}-note` : undefined;
  return (
    <div className="mb-4">
      <label htmlFor={id} className="font-body mb-2 block text-base text-text">
        {label}
      </label>
      <div
        className={`flex min-h-[52px] items-center gap-3 rounded-lg bg-surface px-4 ${focused ? 'border-2' : 'border'} ${error ? 'border-danger' : focused ? 'border-accent' : 'border-border-strong'}`}
      >
        <Icon className={focused ? 'text-accent' : 'text-muted'} size={18} aria-hidden />
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className="font-body min-h-12 flex-1 bg-transparent text-base text-text outline-none placeholder:text-muted"
          {...input}
          onFocus={(event) => {
            setFocused(true);
            input.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            input.onBlur?.(event);
          }}
        />
      </div>
      {error ? (
        <p id={describedBy} aria-live="polite" className="font-body mt-1 text-sm text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={describedBy} className="font-body mt-1 text-sm text-muted">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function PrimaryButton({ label, loading = false }: { label: string; loading?: boolean }) {
  return (
    <button
      type="submit"
      aria-busy={loading}
      disabled={loading}
      className="mt-2 flex min-h-[54px] w-full cursor-pointer items-center justify-center gap-3 rounded-full bg-accent px-4 hover:opacity-90 active:opacity-80 disabled:cursor-default"
    >
      {loading ? (
        <LoaderCircle className="animate-spin text-on-accent" size={22} aria-hidden />
      ) : (
        <>
          <span className="font-label text-center text-lg text-on-accent">{label}</span>
          <ArrowRight className="text-on-accent" size={20} aria-hidden />
        </>
      )}
    </button>
  );
}

export function TextButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-12 w-full cursor-pointer items-center justify-center px-4 hover:opacity-80 active:opacity-60"
    >
      <span className="font-label text-center text-base text-accent">{label}</span>
    </button>
  );
}

/** Form-level error (e.g. wrong password). Announced by screen readers when it appears. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="font-body mb-4 rounded-lg border border-danger px-3 py-2 text-base text-danger"
    >
      {message}
    </p>
  );
}
