import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";
import { useToast } from "../hooks/useToast";

const variantStyles = {
  success: {
    container: "border-teal-200 bg-white text-navy",
    icon: "text-brand-teal",
    Icon: CheckCircle2,
  },
  error: {
    container: "border-rose-200 bg-white text-navy",
    icon: "text-rose-500",
    Icon: AlertCircle,
  },
  info: {
    container: "border-blue-200 bg-white text-navy",
    icon: "text-brand-blue",
    Icon: Info,
  },
};

export function ToastContainer() {
  const { toasts, dismissToast } = useToast();

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed right-4 top-4 z-[60] flex w-full max-w-sm flex-col gap-2.5 sm:right-6 sm:top-6"
    >
      <AnimatePresence initial={false}>
        {toasts.map((toast) => {
          const config = variantStyles[toast.variant];
          const Icon = config.Icon;
          return (
            <motion.div
              key={toast.id}
              layout
              initial={{ opacity: 0, y: -12, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.96 }}
              transition={{ duration: 0.2 }}
              className={`pointer-events-auto flex items-start gap-3 rounded-xl border p-3.5 shadow-soft ${config.container}`}
              role="alert"
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 ${config.icon}`} aria-hidden="true" />
              <p className="flex-1 text-sm font-medium leading-snug text-navy">
                {toast.message}
              </p>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                aria-label="Dismiss notification"
                className="rounded-md p-0.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-navy"
              >
                <X className="h-4 w-4" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
