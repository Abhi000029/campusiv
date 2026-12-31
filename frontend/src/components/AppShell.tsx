import { useState, type ReactNode } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import {
  BedDouble,
  Building2,
  ClipboardCheck,
  LayoutDashboard,
  LogOut,
  Map,
  Menu,
  ShieldCheck,
  Sparkles,
  User as UserIcon,
  Users,
  Wand2,
  X,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { BrandLogo } from "./BrandLogo";
import { Button } from "./Button";
import { GlobalSearchBar } from "./GlobalSearchBar";
import { VoiceAgentWidget } from "./VoiceAgentWidget";

const BASE_NAV_ITEMS = [
  { to: "/dashboard", label: "Home", icon: LayoutDashboard },
  { to: "/gemini", label: "Gemini", icon: Sparkles },
  { to: "/auto-plan", label: "Auto-Plan", icon: Wand2 },
  { to: "/companies", label: "Companies", icon: Building2 },
  { to: "/hotels", label: "Hotels", icon: BedDouble },
  { to: "/map", label: "Map", icon: Map },
  { to: "/decisions", label: "Decisions", icon: ClipboardCheck },
  { to: "/trips", label: "Trips", icon: Users },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = async () => {
    setIsLoggingOut(true);
    try {
      await logout();
      showToast("You have been signed out.", "info");
      navigate("/login", { replace: true });
    } catch {
      showToast("Error signing out. Please try again.", "error");
      setIsLoggingOut(false);
    }
  };

  if (!user) return null;

  const canAccessAdmin = Boolean(user.is_admin || user.role === "coordinator");
  const navItems = canAccessAdmin
    ? [...BASE_NAV_ITEMS, { to: "/admin", label: "Admin", icon: ShieldCheck }]
    : BASE_NAV_ITEMS;
  const mobileNavItems = [...navItems, { to: "/profile", label: "Details", icon: UserIcon }];

  return (
    <div className="min-h-screen bg-surface pb-20">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <NavLink to="/dashboard" className="shrink-0 focus-visible:rounded-lg">
              <BrandLogo size="sm" theme="dark" />
            </NavLink>

            <nav aria-label="Primary navigation" className="hidden items-center gap-0.5 lg:flex">
              {navItems.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    [
                      "inline-flex items-center gap-1 whitespace-nowrap rounded-xl px-2 py-1.5 text-[11px] font-semibold transition-colors xl:px-2.5 xl:text-xs",
                      isActive
                        ? "bg-blue-50 text-brand-blue"
                        : "text-slate-600 hover:bg-slate-100 hover:text-navy",
                    ].join(" ")
                  }
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex flex-1 items-center justify-end gap-2">
            <div className="hidden w-full max-w-[190px] sm:block xl:max-w-[230px]">
              <GlobalSearchBar />
            </div>

            <NavLink
              to="/profile"
              title="Student Details & Profile"
              aria-label="Student Details & Profile"
              className={({ isActive }) =>
                [
                  "hidden h-8 w-8 shrink-0 items-center justify-center rounded-xl border transition-colors lg:inline-flex",
                  isActive
                    ? "border-brand-blue bg-blue-50 text-brand-blue"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-navy",
                ].join(" ")
              }
            >
              <UserIcon className="h-4 w-4" aria-hidden="true" />
            </NavLink>

            <div className="hidden lg:block">
              <Button
                variant="secondary"
                fullWidth={false}
                isLoading={isLoggingOut}
                onClick={handleLogout}
                className="!px-2.5 !py-1.5 !text-xs"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Exit</span>
              </Button>
            </div>
            <button
              type="button"
              onClick={() => setMobileOpen((open) => !open)}
              aria-label={mobileOpen ? "Close menu" : "Open menu"}
              className="rounded-xl border border-slate-200 p-2 text-navy hover:bg-slate-50 lg:hidden"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Search + Drawer */}
        {mobileOpen && (
          <div className="space-y-3 border-t border-slate-100 bg-white px-4 py-3 lg:hidden">
            <div className="sm:hidden">
              <GlobalSearchBar />
            </div>
            <nav className="grid grid-cols-2 gap-1.5">
              {mobileNavItems.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  onClick={() => setMobileOpen(false)}
                  className={({ isActive }) =>
                    [
                      "flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold",
                      isActive ? "bg-blue-50 text-brand-blue" : "text-slate-600 hover:bg-slate-50",
                    ].join(" ")
                  }
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
            <button
              type="button"
              onClick={handleLogout}
              className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-navy hover:bg-slate-50"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-7 sm:px-6 sm:py-9">{children}</main>

      {/* Persistent Interactive AI Voice Agent */}
      <VoiceAgentWidget />
    </div>
  );
}
