import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ClerkProvider } from "@clerk/nextjs";
import { auth } from "@clerk/nextjs/server";
import { LayoutWrapper, type InitialSession } from "@/components/layout-wrapper";
import { getCurrentAccount } from "@/lib/screencloud";
import { Toaster } from "@/components/ui/sonner";
import { PostHogProvider } from "@/providers/posthog";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "CETV Portal",
  description: "CETV Self-Service Portal",
};

async function getInitialSession(): Promise<InitialSession> {
  // auth() stays outside the try: it signals dynamic rendering by throwing
  const { userId } = await auth();
  if (!userId) return { userId: null, extPartner: null };
  try {
    const account = await getCurrentAccount();
    return { userId, extPartner: account?.ext_partner ?? null };
  } catch (err) {
    // a failed lookup shouldn't take every page down; the sidebar shows everything
    console.error("[root layout] account lookup failed:", err);
    return { userId, extPartner: null };
  }
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const initial = await getInitialSession();

  return (
    <ClerkProvider>
      <html lang="en">
        <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
          <PostHogProvider>
            <LayoutWrapper initial={initial}>{children}</LayoutWrapper>
            <Toaster />
          </PostHogProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
