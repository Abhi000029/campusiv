import { useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  BarChart3,
  Building2,
  ClipboardCheck,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useToast } from "../hooks/useToast";
import { BrandLogo } from "./BrandLogo";

export type AdminSection = "overview" | "queue" | "catalog" | "users" | "audit";

const SIDEBAR_ITEMS: Array<{
  id: AdminSection;
  label: string;
  icon: typeof BarChart3;
}> = [
  { id: "overview", label: "Overview & Analytics", icon: BarChart3 },
  { id: "queue", label: "Verification Queue", icon: ShieldCheck },
  { id: "catalog", label: "Catalog Directory", icon: Building2 },
  { id: "users", label: "Users & Roles", icon: Users },
  { id: "audit", label: "Trips & IV Audit", icon: ClipboardCheck },
];

export function AdminShell({
  activeSection,
  onSelectSection,
  pendingCount = 0,
  children,
}: {
  activeSection: AdminSection;
  onSelectSection: (section: AdminSection) => void;
  pendingCount?: number;
  children: ReactNode;
}) {
  const { user, logout } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();
  const [drawerOpen, setDrawerOpen] = useState(false);

  const handleLogout = async () => {
    try {
      await logout();
      showToast("Signed out of Admin Console.", "info");
      navigate("/admin/login", { replace: true });
    } catch {
      showToast("Could not sign out.", "error");
    }
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-navy text-white">
      <div className="flex h-16 items-center justify-between border-b border-white/10 px-5">
        <div className="flex items-center gap-2.5">
          <BrandLogo size="sm" theme="light" />
          <span className="rounded-md bg-brand-teal/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-200">
            Admin
          </span>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close sidebar"
          className="rounded-lg p-1 text-slate-300 hover:bg-white/10 lg:hidden"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav aria-label="Admin navigation" className="flex-1 space-y-1 p-3">
        {SIDEBAR_ITEMS.map(({ id, label, icon: Icon }) => {
          const isActive = activeSection === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => {
                onSelectSection(id);
                setDrawerOpen(false);
              }}
              className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-semibold transition-colors ${
                isActive
                  ? "bg-brand-blue text-white shadow-soft"
                  : "text-slate-300 hover:bg-white/10 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{label}</span>
              </span>
              {id === "queue" && pendingCount > 0 && (
                <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-navy">
                  {pendingCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="space-y-2 border-t border-white/10 p-4">
        {user && (
          <div className="rounded-xl bg-white/5 px-3 py-2.5">
            <p className="truncate text-xs font-bold text-white">{user.full_name}</p>
            <p className="truncate text-[11px] text-slate-400">{user.email}</p>
            <span className="mt-1 inline-block rounded bg-brand-teal/20 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-teal-200">
              {user.is_admin ? "Super Admin" : user.role}
            </span>
          </div>
        )}
        <Link
          to="/dashboard"
          className="flex w-full items-center gap-2 rounded-xl border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Back to Student App</span>
        </Link>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="flex w-full items-center gap-2 rounded-xl bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 transition-colors hover:bg-rose-500/25"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-slate-100">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-navy/60 backdrop-blur-sm"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 h-full w-64">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open admin menu"
              className="rounded-xl border border-slate-200 p-2 text-navy hover:bg-slate-50 lg:hidden"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div>
              <p className="font-display text-sm font-bold text-navy">
                CampusIV Admin Console
              </p>
              <p className="text-[11px] text-slate-500">
                Separate platform management portal
              </p>
            </div>
          </div>

          <Link
            to="/dashboard"
            className="hidden items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-navy hover:bg-slate-100 sm:inline-flex"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Student View
          </Link>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
