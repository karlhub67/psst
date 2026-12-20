import {
  useEffect, useId,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode,
  type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { Link } from "../lib/router";

const base =
  "press inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-6 py-2.5 text-sm font-semibold tracking-[.01em] transition duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blush-700 disabled:cursor-not-allowed disabled:opacity-50";
const variants = {
  primary: "bg-blush-700 text-white shadow-md shadow-blush-700/25 hover:-translate-y-px hover:shadow-lg hover:shadow-blush-700/30 hover:brightness-110",
  outline: "border border-blush-300 bg-white/80 text-blush-700 hover:border-blush-500 hover:bg-blush-100",
  ghost: "text-blush-700 hover:bg-blush-100",
  danger: "border border-red-300 bg-white text-red-700 hover:bg-red-50",
};
type Variant = keyof typeof variants;

export function Button({ variant = "primary", className = "", ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return <button type="button" className={`${base} ${variants[variant]} ${className}`} {...p} />;
}

export function ButtonLink({ to, variant = "primary", className = "", children }: { to: string; variant?: Variant; className?: string; children: ReactNode }) {
  return (
    <Link to={to} className={`${base} ${variants[variant]} ${className}`}>
      {children}
    </Link>
  );
}

const inputCls =
  "mt-1.5 block min-h-11 w-full rounded-2xl border border-blush-300/70 bg-white px-4 py-2.5 text-base text-ink shadow-[inset_0_1px_2px_rgb(165_46_101/.04)] transition placeholder:text-ink/50 focus-visible:border-blush-500 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-blush-100 aria-[invalid=true]:border-red-400";
const labelCls = "block text-sm font-semibold text-ink/90";

type FieldProps = { label: string; optional?: boolean; hint?: string; error?: string; wrapperClass?: string };

function FieldShell({ id, label, optional, hint, error, wrapperClass = "", children }: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className={wrapperClass}>
      <label htmlFor={id} className={labelCls}>
        {label}
        {optional && <span className="font-normal text-ink/70"> (optional)</span>}
      </label>
      {children}
      {hint && <p id={id + "-h"} className="mt-1 text-xs text-ink/70">{hint}</p>}
      {error && <p id={id + "-e"} role="alert" className="mt-1 text-xs font-medium text-red-700">{error}</p>}
    </div>
  );
}
const describe = (id: string, hint?: string, error?: string) =>
  [hint ? id + "-h" : "", error ? id + "-e" : ""].filter(Boolean).join(" ") || undefined;

/**
 * Props that keep the browser's autofill / password-manager bar (key, card and pin icons above the keyboard) away.
 * The field gets an autocomplete of "off" and a neutral generated name (never "name", "email", "address", "user"...), which is
 * what the browser's guesser looks at. Pass your own autoComplete/name to override (a real login form, or a gift password).
 * The phone's own keyboard toolbar (Gboard grid, GIF, mic) is not something a website can change.
 */
export function noAutofill(id: string): Record<string, unknown> {
  return { autoComplete: "off", name: "fld" + id.replace(/[^a-z0-9]/gi, ""), "data-lpignore": "true", "data-1p-ignore": true, "data-form-type": "other" };
}

export function TextField({ label, optional, hint, error, wrapperClass, ...p }: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <FieldShell {...{ id, label, optional, hint, error, wrapperClass }}>
      <input id={id} className={inputCls} aria-invalid={!!error} aria-describedby={describe(id, hint, error)} autoCorrect="off" spellCheck={false} {...noAutofill(id)} {...p} />
    </FieldShell>
  );
}

export function TextArea({ label, optional, hint, error, wrapperClass, ...p }: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  return (
    <FieldShell {...{ id, label, optional, hint, error, wrapperClass }}>
      <textarea id={id} className={inputCls + " min-h-32"} aria-invalid={!!error} aria-describedby={describe(id, hint, error)} {...noAutofill(id)} {...p} />
    </FieldShell>
  );
}

export function SelectField({ label, optional, hint, error, wrapperClass, children, ...p }: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const id = useId();
  return (
    <FieldShell {...{ id, label, optional, hint, error, wrapperClass }}>
      <select id={id} className={inputCls} aria-invalid={!!error} aria-describedby={describe(id, hint, error)} {...p}>
        {children}
      </select>
    </FieldShell>
  );
}

export function Card({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`rounded-3xl border border-blush-100 bg-white p-5 shadow-card sm:p-6 ${className}`}>{children}</div>;
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn"; children: ReactNode }) {
  const c = tone === "warn" ? "border-amber-300 bg-amber-50 text-amber-900" : "border-lilac-300 bg-lilac-100 text-ink";
  return <div role="note" className={`rounded-2xl border px-4 py-3 text-sm ${c}`}>{children}</div>;
}

export function HeartIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z" fill="currentColor" />
    </svg>
  );
}

export function Sparkle({ className = "h-5 w-5", delay = 0 }: { className?: string; delay?: number }) {
  return (
    <svg viewBox="0 0 24 24" className={`a-twinkle ${className}`} style={{ animationDelay: `${delay}s` }} aria-hidden="true">
      <path d="M12 0 L14.5 9.5 L24 12 L14.5 14.5 L12 24 L9.5 14.5 L0 12 L9.5 9.5Z" fill="currentColor" />
    </svg>
  );
}

/** The PSST! mark: Dancing Script in deep berry with a small dusty-rose heart. */
export function Logo({ className = "text-3xl" }: { className?: string }) {
  return (
    <span className={`inline-flex items-baseline gap-1 font-script font-bold leading-none text-blush-700 ${className}`}>
      Psst!<HeartIcon className="h-[0.42em] w-[0.42em] translate-y-[-0.1em] text-blush-500" />
    </span>
  );
}

/** The small uppercase line under the logo. */
export function Tagline({ className = "" }: { className?: string }) {
  return <span className={`eyebrow block text-ink/70 ${className}`}>A little space for your thoughts</span>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="a-fade fixed inset-0 z-50 grid place-items-center overflow-y-auto bg-ink/35 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className="a-pop max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-3xl border border-blush-100 bg-white p-6 shadow-lift" onClick={(e) => e.stopPropagation()}>
        <h2 className="font-display text-2xl font-semibold text-blush-700">{title}</h2>
        <div className="mt-3 space-y-4 text-sm">{children}</div>
      </div>
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  const id = useId();
  return (
    <label htmlFor={id} className="flex min-h-11 cursor-pointer items-start justify-between gap-4 py-2">
      <span>
        <span className="block text-sm font-semibold">{label}</span>
        {hint && <span className="block text-xs text-ink/70">{hint}</span>}
      </span>
      <input id={id} type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 h-5 w-5 accent-blush-700" />
    </label>
  );
}
