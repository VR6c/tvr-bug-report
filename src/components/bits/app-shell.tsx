"use client";

/**
 * BITS — authenticated app shell: sticky header, role-aware nav (top tabs on
 * desktop, fixed bottom tab bar on mobile), notifications and user menu.
 */
import { useEffect } from "react";
import { cn, initials } from "@/lib/utils";
import { AnimatePresence, motion } from "framer-motion";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import dynamic from "next/dynamic";
import { Skeleton } from "@/components/ui/skeleton";
import { RoleBadge } from "@/components/bits/badges";
import { BugDetailDialog } from "@/components/bits/bug-detail-dialog";
import { BugGrid } from "@/components/bits/bug-grid";
import { NotificationsBell } from "@/components/bits/notifications-bell";
import { canCreate } from "@/components/bits/permissions";
import { useLogout } from "@/lib/queries";
import type { SessionUser } from "@/lib/types";

// Tab views are split out so each loads only when its tab is first opened.
const viewLoading = () => <Skeleton className="h-64 w-full" />;
const AdminPanel = dynamic(
  () => import("@/components/bits/admin-panel").then((m) => m.AdminPanel),
  { loading: viewLoading },
);
const BugForm = dynamic(() => import("@/components/bits/bug-form").then((m) => m.BugForm), {
  loading: viewLoading,
});
const ByFeatureView = dynamic(
  () => import("@/components/bits/by-feature-view").then((m) => m.ByFeatureView),
  { loading: viewLoading },
);
const MyQueue = dynamic(() => import("@/components/bits/my-queue").then((m) => m.MyQueue), {
  loading: viewLoading,
});
import type { ViewKey } from "@/store/ui";
import { useUiStore } from "@/store/ui";
import {
  FilePlus2,
  Inbox,
  Layers,
  LogOut,
  Moon,
  Settings2,
  Sun,
  Table2,
  type LucideIcon,
} from "lucide-react";
import { useTheme } from "next-themes";

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      className="size-10 sm:size-9"
      aria-label="Toggle theme"
    >
      <Sun className="hidden size-4 dark:block" aria-hidden />
      <Moon className="size-4 dark:hidden" aria-hidden />
    </Button>
  );
}

const NAV_ITEMS: Array<{
  key: ViewKey;
  label: string;
  /** Compact label for the mobile tab bar and mid-width header. */
  short: string;
  icon: LucideIcon;
}> = [
    { key: "grid", label: "Bug Grid", short: "Grid", icon: Table2 },
    { key: "by-feature", label: "By Feature", short: "Features", icon: Layers },
    { key: "new", label: "New Report", short: "New", icon: FilePlus2 },
    { key: "queue", label: "My Queue", short: "Queue", icon: Inbox },
    { key: "admin", label: "Admin", short: "Admin", icon: Settings2 },
  ];

function navVisible(key: ViewKey, user: SessionUser): boolean {
  switch (key) {
    case "grid":
    case "by-feature":
    case "queue":
      return true;
    case "new":
      return canCreate(user);
    case "admin":
      return user.role === "ADMIN";
    default:
      return true;
  }
}

export function AppShell({ user }: { user: SessionUser }) {
  const view = useUiStore((s) => s.view);
  const setView = useUiStore((s) => s.setView);
  const resetUi = useUiStore((s) => s.resetUi);
  const logout = useLogout();

  /* If the active view is not allowed for this role, fall back to the grid. */
  useEffect(() => {
    if (!navVisible(view, user)) setView("grid");
  }, [view, user, setView]);

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSuccess: () => resetUi(), // useLogout resets the query cache (incl. "me")
    });
  };

  const renderView = () => {
    switch (view) {
      case "grid":
        return <BugGrid user={user} />;
      case "by-feature":
        return <ByFeatureView />;
      case "new":
        return canCreate(user) ? <BugForm mode="create" /> : <BugGrid user={user} />;
      case "queue":
        return <MyQueue user={user} />;
      case "admin":
        return user.role === "ADMIN" ? (
          <AdminPanel user={user} />
        ) : (
          <BugGrid user={user} />
        );
    }
  };

  const navItems = NAV_ITEMS.filter((item) => navVisible(item.key, user));

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50 focus:rounded-md focus:bg-primary focus:px-3 focus:py-2 focus:text-sm focus:text-primary-foreground"
      >
        Skip to content
      </a>
      <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
        <div className="mx-auto flex h-14 w-full max-w-[1400px] items-center gap-3 px-3 sm:px-4 lg:gap-6">
          {/* Brand */}
          <div className="flex shrink-0 items-center gap-2.5">
            <img src="/bug.png" alt="" className="size-8 rounded-md" />
            <div className="leading-tight">
              <p className="text-sm font-semibold tracking-tight">tvr-bug-report</p>
              <p className="hidden text-[11px] text-muted-foreground xl:block">
                Bug &amp; Issue Tracking
              </p>
            </div>
          </div>

          {/* Primary nav — desktop; mobile uses the bottom tab bar */}
          <nav className="hidden min-w-0 flex-1 md:block" aria-label="Primary navigation">
            <ul className="flex items-center gap-1">
              {navItems.map((item) => {
                const active = view === item.key;
                const Icon = item.icon;
                return (
                  <li key={item.key}>
                    <Button
                      variant={active ? "secondary" : "ghost"}
                      size="sm"
                      className={cn(
                        "h-9",
                        active && "font-semibold text-primary",
                        !active && "text-muted-foreground hover:text-foreground",
                      )}
                      aria-current={active ? "page" : undefined}
                      onClick={() => setView(item.key)}
                    >
                      <Icon className="size-4" aria-hidden />
                      <span className="hidden lg:inline">{item.label}</span>
                      <span className="lg:hidden">{item.short}</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          </nav>

          {/* Mobile: current view title */}
          <p className="min-w-0 flex-1 truncate text-sm font-medium md:hidden" aria-hidden>
            {NAV_ITEMS.find((i) => i.key === view)?.label}
          </p>

          {/* Right side */}
          <div className="flex shrink-0 items-center gap-0.5 sm:gap-1">
            <ThemeToggle />
            <NotificationsBell />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  className="h-10 gap-2 px-1.5 sm:h-9 sm:px-2"
                  aria-label={`Account menu for ${user.fullName}`}
                >
                  <Avatar className="size-7">
                    <AvatarFallback className="bg-accent text-[10px] font-semibold text-accent-foreground">
                      {initials(user.fullName)}
                    </AvatarFallback>
                  </Avatar>
                  <span className="hidden max-w-[140px] truncate text-sm xl:block">
                    {user.fullName}
                  </span>
                  <RoleBadge role={user.role} className="hidden text-[10px] xl:inline-flex" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-64">
                <DropdownMenuLabel className="space-y-1">
                  <p className="truncate text-sm font-medium">{user.fullName}</p>
                  <p className="truncate text-xs font-normal text-muted-foreground">
                    {user.email}
                  </p>
                  <RoleBadge role={user.role} className="text-[10px]" />
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  onSelect={handleLogout}
                  disabled={logout.isPending}
                >
                  <LogOut className="size-4" aria-hidden />
                  Log out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </header>

      <main
        id="main"
        className="mx-auto w-full max-w-[1400px] flex-1 px-3 py-4 pb-24 sm:px-4 sm:py-6 md:pb-6"
      >
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={view}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
          >
            {renderView()}
          </motion.div>
        </AnimatePresence>
      </main>

      <footer className="hidden border-t bg-background px-4 py-3 text-xs text-muted-foreground md:block">
        <div className="mx-auto flex w-full max-w-[1400px] items-center justify-between gap-4">
          <span>tvr-bug-report v1.2 — Bug &amp; Issue Tracking System</span>
          <span>Made By TVR Agent</span>
        </div>
      </footer>

      {/* Mobile bottom tab bar */}
      <nav
        aria-label="Primary navigation"
        className="pb-safe fixed inset-x-0 bottom-0 z-40 border-t bg-background/95 backdrop-blur md:hidden"
      >
        <ul
          className="mx-auto grid max-w-lg"
          style={{ gridTemplateColumns: `repeat(${navItems.length}, minmax(0, 1fr))` }}
        >
          {navItems.map((item) => {
            const active = view === item.key;
            const Icon = item.icon;
            return (
              <li key={item.key}>
                <button
                  type="button"
                  onClick={() => setView(item.key)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex h-14 w-full flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  <span
                    className={cn(
                      "flex h-7 w-12 items-center justify-center rounded-full transition-colors",
                      active && "bg-primary/12",
                    )}
                  >
                    <Icon className="size-5" aria-hidden />
                  </span>
                  <span className="max-w-full truncate px-1">{item.short}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </nav>

      {/* Global ticket detail dialog — opened from any view */}
      <BugDetailDialog />
    </div>
  );
}
