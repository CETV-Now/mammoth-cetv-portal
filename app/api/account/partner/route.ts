import { auth } from "@clerk/nextjs/server";
import { getCurrentAccount } from "@/lib/screencloud";

// The signed-in account's ext_partner, for the sidebar when the user changes
// without a full page load (e.g. signing in). The root layout passes it
// server-side on every full load.
export async function GET() {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  const account = await getCurrentAccount();
  return Response.json({ ext_partner: account?.ext_partner ?? null });
}
