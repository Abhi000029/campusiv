import type { InputHTMLAttributes, ReactNode } from "react";

interface InputFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  id: string;
  error?: string;
  hint?: string;
  leftIcon?: ReactNode;
}

export function InputField({
  label,
  id,
  error,
  hint,
  leftIcon,
  className = "",
  ...props
}: InputFieldProps) {
  return (
    <div className="space-y-1.5">
      <label
        htmlFor={id}
        className="block text-xs font-semibold uppercase tracking-wide text-slate-600"
      >
        {label}
      </label>
      <div className="relative">
        {leftIcon && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-slate-400"
          >
            {leftIcon}
          </div>
        )}
        <input
          id={id}
          aria-invalid={Boolean(error)}
          aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
          className={[
            "w-full rounded-xl border bg-slate-50/70 py-2.5 text-sm text-navy placeholder:text-slate-400 transition-colors",
            leftIcon ? "pl-10 pr-3.5" : "px-3.5",
            error
              ? "border-rose-400 bg-rose-50/30 focus:border-rose-500 focus:ring-rose-200"
              : "border-slate-200 hover:border-slate-300 focus:border-brand-blue focus:bg-white",
            className,
          ].join(" ")}
          {...props}
        />
      </div>
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-rose-600">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="text-xs text-slate-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
}
