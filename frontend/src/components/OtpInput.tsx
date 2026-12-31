import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { motion, useReducedMotion } from "framer-motion";

interface OtpInputProps {
  value: string;
  onChange: (value: string) => void;
  length?: number;
  disabled?: boolean;
  hasError?: boolean;
  shakeKey?: number;
}

export function OtpInput({
  value,
  onChange,
  length = 6,
  disabled = false,
  hasError = false,
  shakeKey = 0,
}: OtpInputProps) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const prefersReducedMotion = useReducedMotion();

  const digits = Array.from({ length }, (_, idx) => value[idx] || "");

  const focusIndex = (index: number) => {
    const clamped = Math.max(0, Math.min(length - 1, index));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  };

  const updateAt = (index: number, char: string) => {
    const cleanChar = char.replace(/\D/g, "");
    const next = [...digits];
    if (!cleanChar) {
      next[index] = "";
      onChange(next.join(""));
      return;
    }

    // Handle multi-digit typing/autofill gracefully
    const chars = cleanChar.slice(0, length - index).split("");
    chars.forEach((digit, offset) => {
      next[index + offset] = digit;
    });
    onChange(next.join(""));
    focusIndex(index + chars.length);
  };

  const handleKeyDown = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      if (digits[index]) {
        updateAt(index, "");
      } else if (index > 0) {
        updateAt(index - 1, "");
        focusIndex(index - 1);
      }
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      focusIndex(index - 1);
    } else if (event.key === "ArrowRight") {
      event.preventDefault();
      focusIndex(index + 1);
    }
  };

  const handlePaste = (event: ClipboardEvent<HTMLInputElement>) => {
    event.preventDefault();
    const pasted = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, length);
    if (!pasted) return;
    onChange(pasted);
    focusIndex(Math.min(pasted.length, length - 1));
  };

  return (
    <motion.div
      key={shakeKey}
      className="flex items-center justify-between gap-2 sm:gap-3"
      role="group"
      aria-label="6-digit verification code"
      initial={false}
      animate={
        hasError && !prefersReducedMotion
          ? { x: [0, -8, 8, -5, 5, 0] }
          : { x: 0 }
      }
      transition={{ duration: 0.36 }}
    >
      {digits.map((digit, idx) => (
        <input
          key={idx}
          ref={(el) => {
            inputRefs.current[idx] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={idx === 0 ? "one-time-code" : "off"}
          pattern="\d*"
          maxLength={length}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${idx + 1} of ${length}`}
          aria-invalid={hasError}
          autoFocus={idx === 0}
          onChange={(e) => updateAt(idx, e.target.value)}
          onKeyDown={(e) => handleKeyDown(idx, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.currentTarget.select()}
          className={[
            "h-14 w-full rounded-xl border-2 bg-slate-50/70 text-center font-display text-2xl font-bold text-navy transition-all duration-150",
            "placeholder:text-slate-300 disabled:cursor-not-allowed disabled:opacity-60",
            hasError
              ? "border-rose-400 bg-rose-50/40 text-rose-700 focus:border-rose-500 focus:ring-rose-200"
              : digit
              ? "border-brand-blue bg-white shadow-sm focus:border-brand-blue"
              : "border-slate-200 hover:border-slate-300 focus:border-brand-blue focus:bg-white",
          ].join(" ")}
        />
      ))}
    </motion.div>
  );
}
