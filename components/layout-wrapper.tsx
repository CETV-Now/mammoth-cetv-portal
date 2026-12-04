"use client";

import * as React from "react";
import { useAuth } from "@clerk/nextjs";
import { usePathname } from "next/navigation";
import { SidebarProvider, SidebarInset } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/app-sidebar";

// What the root layout knew about the user when the page was loaded.
export interface InitialSession {
  userId: string | null;
  extPartner: string | null;
}

export function LayoutWrapper({ children, initial }: { children: React.ReactNode; initial: InitialSession }) {
  const pathname = usePathname();
  const { isLoaded, isSignedIn, userId } = useAuth();
  const [extPartner, setExtPartner] = React.useState(initial.extPartner);

  // The root layout isn't re-rendered on client navigations, so if the user
  // changed since this page loaded (signed in or out), look the account up again.
  React.useEffect(() => {
    if (!isLoaded || userId === initial.userId) return;
    if (!userId) {
      setExtPartner(null);
      return;
    }
    let cancelled = false;
    fetch("/api/account/partner")
      .then((r) => (r.ok ? r.json() : { ext_partner: null }))
      .then((data) => {
        if (!cancelled) setExtPartner(data.ext_partner ?? null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isLoaded, userId, initial.userId]);

  const isAuthPage = pathname?.startsWith("/sign-in") || pathname?.startsWith("/sign-up");
  const isOnboardingPage = pathname?.startsWith("/onboarding");
  const isInvitePage = pathname?.startsWith("/invite");
  const isLandingPage = pathname?.startsWith("/screencloud");
  // screencloud.cetvnow.com/ is rewritten to the public landing page for
  // signed-out visitors, so the path alone doesn't tell us.
  const signedIn = isLoaded ? isSignedIn : initial.userId !== null;

  if (isAuthPage || isOnboardingPage || isInvitePage || isLandingPage || !signedIn) {
    return <>{children}</>;
  }

  return (
    <SidebarProvider>
      <AppSidebar extPartner={extPartner} />
      <SidebarInset>
        <div className="flex flex-1 flex-col gap-4 p-4">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
