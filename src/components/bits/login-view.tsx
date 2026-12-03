"use client";

/**
 * BITS — login screen: brand panel (lg+), inline errors, one-tap demo accounts.
 */
import { useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLogin } from "@/lib/queries";
import { ApiError } from "@/lib/api-client";
import { Bug, LogIn } from "lucide-react";
import { toast } from "sonner";

const DEMO_ACCOUNTS = [
  { role: "System Admin", name: "Admin", email: "admin@bits.app" },
  { role: "Product / QA Lead", name: "Pisey Chan", email: "pm@bits.app" },
  { role: "Developer", name: "Dara Sok", email: "dev@bits.app" },
  { role: "Support Reporter", name: "Sopheak Ny", email: "reporter@bits.app" },
] as const;

const SHOW_DEMO = process.env.NODE_ENV !== "production";

export function LoginView({ onLoggedIn }: { onLoggedIn?: () => void }) {
  const login = useLogin();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Please enter both email and password.");
      return;
    }
    login.mutate(
      { email: email.trim(), password },
      {
        onSuccess: (res) => {
          toast.success(`Welcome back, ${res.user.fullName}`);
          onLoggedIn?.();
        },
        onError: (err) => {
          if (err instanceof ApiError && err.status === 401) {
            setError("Invalid email or password");
          } else {
            setError(err instanceof Error ? err.message : "Login failed");
          }
        },
      },
    );
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      {/* Brand panel — desktop only */}
      <aside className="hidden flex-col justify-between bg-primary p-10 text-primary-foreground lg:flex xl:p-14">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-md bg-primary-foreground/15">
            <Bug className="size-5" aria-hidden />
          </span>
          <span className="text-lg font-semibold tracking-tight">BITS</span>
        </div>
        <div className="max-w-md space-y-4">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight text-balance">
            Log it. Triage it. Fix it. Verify it.
          </h2>
          <p className="text-sm leading-relaxed text-primary-foreground/80">
            One shared grid for support, QA and engineering across Cambodia and Laos — with
            role-based workflow from first report to verified fix.
          </p>
        </div>
        <p className="text-xs text-primary-foreground/70">
          All timestamps displayed in ICT (UTC+7)
        </p>
      </aside>

      <main className="flex items-start justify-center px-4 py-8 sm:items-center sm:px-6 sm:py-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center gap-3 lg:hidden">
            <span className="flex size-10 items-center justify-center rounded-md bg-primary text-primary-foreground">
              <Bug className="size-5" aria-hidden />
            </span>
            <div className="leading-tight">
              <p className="text-lg font-semibold tracking-tight">BITS</p>
              <p className="text-xs text-muted-foreground">Bug &amp; Issue Tracking System</p>
            </div>
          </div>

          <div className="space-y-1">
            <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
            <p className="text-sm text-muted-foreground">
              Use your BITS account to continue.
            </p>
          </div>

          <form onSubmit={submit} className="space-y-4" noValidate>
            {error && (
              <Alert variant="destructive" role="alert">
                <AlertTitle>Sign in failed</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}
            <div className="space-y-1.5">
              <Label htmlFor="login-email">Email</Label>
              <Input
                id="login-email"
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                placeholder="you@bits.app"
                className="h-10"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={login.isPending}
                aria-invalid={!!error}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="login-password">Password</Label>
              <Input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                className="h-10"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={login.isPending}
                aria-invalid={!!error}
              />
            </div>
            <Button type="submit" className="h-10 w-full" disabled={login.isPending}>
              {login.isPending ? (
                <>
                  <span
                    className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                    aria-hidden
                  />
                  Signing in...
                </>
              ) : (
                <>
                  <LogIn className="size-4" aria-hidden />
                  Sign in
                </>
              )}
            </Button>
          </form>

          {SHOW_DEMO && (
            <section aria-labelledby="demo-heading" className="space-y-3 border-t pt-5">
              <div>
                <h2 id="demo-heading" className="text-sm font-medium">
                  Demo accounts
                </h2>
                <p className="text-xs text-muted-foreground">
                  Password for all: <span className="font-mono">bits1234</span>. Tap one to fill
                  the form.
                </p>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {DEMO_ACCOUNTS.map((account) => (
                  <li key={account.email}>
                    <button
                      type="button"
                      disabled={login.isPending}
                      onClick={() => {
                        setEmail(account.email);
                        setPassword("bits1234");
                        setError(null);
                      }}
                      className="flex min-h-12 w-full flex-col items-start rounded-md border bg-card px-3 py-2 text-left transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                    >
                      <span className="text-xs font-medium">{account.role}</span>
                      <span className="w-full truncate text-xs text-muted-foreground">
                        {account.email}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </main>
    </div>
  );
}
