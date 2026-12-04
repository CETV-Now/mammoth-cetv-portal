import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextRequest, type NextFetchEvent } from "next/server";
import { isScreenCloudHost } from "@/lib/screencloud-shared";

const isPublicRoute = createRouteMatcher([
  "/sign-in(.*)",
  "/sign-up(.*)",
  "/invite(.*)",
  "/screencloud",
  "/api/webhooks/clerk(.*)",
]);

const clerk = clerkMiddleware(async (auth, req) => {
  // screencloud.cetvnow.com (the ScreenCloud App Store listing's link): signed-out
  // visitors to "/" get the public ScreenCloud landing page instead of sign-in.
  if (req.nextUrl.pathname === "/" && isScreenCloudHost(req.headers.get("host"))) {
    const { userId } = await auth();
    if (!userId) {
      return NextResponse.rewrite(new URL("/screencloud", req.url));
    }
  }

  if (!isPublicRoute(req)) {
    await auth.protect();
  }
});

export default function middleware(request: NextRequest, event: NextFetchEvent) {
  return clerk(request, event);
}

export const config = {
  matcher: [
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
