import { useEffect } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { BrandLogo } from "./BrandLogo";

interface SplashScreenProps {
  onComplete: () => void;
}

const SPLASH_DURATION_MS = 2900;
const REDUCED_MOTION_DURATION_MS = 900;

export function SplashScreen({ onComplete }: SplashScreenProps) {
  const prefersReducedMotion = useReducedMotion();

  useEffect(() => {
    const duration = prefersReducedMotion
      ? REDUCED_MOTION_DURATION_MS
      : SPLASH_DURATION_MS;
    const timer = window.setTimeout(onComplete, duration);
    return () => window.clearTimeout(timer);
  }, [onComplete, prefersReducedMotion]);

  return (
    <motion.div
      key="splash"
      role="status"
      aria-label="Loading CampusIV"
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden bg-navy text-white"
      initial={{ opacity: 1 }}
      exit={
        prefersReducedMotion
          ? { opacity: 0, transition: { duration: 0.25 } }
          : { opacity: 0, y: -24, transition: { duration: 0.55, ease: [0.4, 0, 0.2, 1] } }
      }
    >
      {/* Subtle animated gradient orbs */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="animate-shimmer-drift absolute -left-24 -top-24 h-96 w-96 rounded-full bg-brand-blue/25 blur-3xl" />
        <div
          className="animate-shimmer-drift absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-brand-teal/20 blur-3xl"
          style={{ animationDelay: "-4s" }}
        />
        <div className="bg-brand-grid absolute inset-0 opacity-60" />
      </div>

      {/* Centered brand mark + tagline */}
      <div className="relative z-10 flex flex-col items-center px-6 text-center">
        <BrandLogo animated size="lg" theme="light" showWordmark />

        <motion.p
          className="mt-5 font-sans text-base font-medium tracking-wide text-slate-300 sm:text-lg"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 10 }}
          animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.55, delay: 1.05, ease: [0.22, 1, 0.36, 1] }}
        >
          Plan smarter.{" "}
          <span className="text-brand-teal">Visit better.</span>
        </motion.p>

        {/* Minimal progress bar */}
        <div className="mt-10 h-1 w-44 overflow-hidden rounded-full bg-white/10">
          <motion.div
            className="h-full rounded-full bg-gradient-to-r from-brand-blue to-brand-teal"
            initial={prefersReducedMotion ? { scaleX: 1 } : { scaleX: 0 }}
            animate={{ scaleX: 1 }}
            transition={{
              duration: prefersReducedMotion ? 0.1 : 2.35,
              delay: prefersReducedMotion ? 0 : 0.2,
              ease: [0.22, 1, 0.36, 1],
            }}
            style={{ transformOrigin: "left" }}
          />
        </div>
      </div>
    </motion.div>
  );
}
