"use client";

import { useMe } from "@/lib/queries";
import { LoginView } from "@/components/bits/login-view";
import { AppShell } from "@/components/bits/app-shell";
import { Loader2 } from "lucide-react";

export default function Home() {
  const { data, isLoading, isError, refetch } = useMe();

  if (isLoading) {
    return (
      <div
        className="flex min-h-screen flex-col items-center justify-center gap-3 bg-background"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="size-8 animate-spin text-muted-foreground" aria-hidden />
        <p className="text-sm text-muted-foreground">Loading TVR - Bug Report...</p>
      </div>
    );
  }

  if (isError || !data?.user) {
    return <LoginView onLoggedIn={() => void refetch()} />;
  }

  return <AppShell user={data.user} />;
}
