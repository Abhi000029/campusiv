import type { ReactNode } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { Compass, ShieldCheck, Sparkles } from "lucide-react";
import { BrandLogo } from "./BrandLogo";

interface AuthLayoutProps {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}

const HIGHLIGHTS = [
  {
    icon: Compass,
    title: "Curated Company Discovery",
    desc: "Verified industrial partners matched to every academic department.",
  },
  {
    icon: Sparkles,
    title: "AI Itinerary Builder",
    desc: "Schedule visits, travel blocks, and debriefs in seconds.",
  },
  {
    icon: ShieldCheck,
    title: "Passwordless Security",
    desc: "One-time email verification with encrypted, single-use codes.",
  },
];

export function AuthLayout({ title, subtitle, children, footer }: AuthLayoutProps) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="min-h-screen w-full bg-surface lg:grid lg:grid-cols-12">
      {/* Left Desktop Brand Panel */}
      <aside className="relative hidden overflow-hidden bg-navy p-10 text-white lg:col-span-5 lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          <div className="absolute -left-20 top-0 h-80 w-80 rounded-full bg-brand-blue/25 blur-3xl" />
          <div className="absolute bottom-0 right-0 h-80 w-80 rounded-full bg-brand-teal/20 blur-3xl" />
          <div className="bg-brand-grid absolute inset-0 opacity-70" />
        </div>

        <div className="relative z-10">
          <BrandLogo size="md" theme="light" />
        </div>

        <div className="relative z-10 max-w-md space-y-8">
          <div className="space-y-3">
            <span className="inline-flex items-center rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-medium text-teal-200">
              AI-Powered Industrial Visit Platform
            </span>
            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-white xl:text-4xl">
              Plan smarter.
              <br />
              <span className="text-brand-teal">Visit better.</span>
            </h1>
            <p className="text-sm leading-relaxed text-slate-300">
              Built for college coordinators and students to organize meaningful,
              well-scheduled industrial visits without spreadsheet chaos.
            </p>
          </div>

          <ul className="space-y-4">
            {HIGHLIGHTS.map((item) => {
              const Icon = item.icon;
              return (
                <li key={item.title} className="flex items-start gap-3.5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/10 text-brand-teal">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-white">{item.title}</p>
                    <p className="text-xs leading-relaxed text-slate-300">{item.desc}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        <p className="relative z-10 text-xs text-slate-400">
          © {new Date().getFullYear()} CampusIV · Phase 1 Authentication &amp; Identity
        </p>
      </aside>

      {/* Right Auth Content Area */}
      <main className="flex min-h-screen flex-col items-center justify-center px-4 py-10 sm:px-8 lg:col-span-7">
        <div className="mb-8 lg:hidden">
          <BrandLogo size="md" theme="dark" />
        </div>

        <motion.div
          className="w-full max-w-md rounded-card border border-slate-200/80 bg-white p-6 shadow-card sm:p-8"
          initial={prefersReducedMotion ? false : { opacity: 0, y: 18 }}
          animate={prefersReducedMotion ? undefined : { opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        >
          <div className="mb-6">
            <h2 className="font-display text-2xl font-bold tracking-tight text-navy">
              {title}
            </h2>
            <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>
          </div>

          {children}

          {footer && (
            <div className="mt-6 border-t border-slate-100 pt-5 text-center text-sm text-slate-500">
              {footer}
            </div>
          )}
        </motion.div>

        <p className="mt-6 text-center text-xs text-slate-400 lg:hidden">
          Plan smarter. Visit better.
        </p>
      </main>
    </div>
  );
}
