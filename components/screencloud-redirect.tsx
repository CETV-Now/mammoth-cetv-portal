import { redirect } from "next/navigation";
import { getCurrentAccount, isScreenCloudAccount } from "@/lib/screencloud";

// Segment layout for sections ScreenCloud accounts don't use (content,
// playlists, channels, layouts): those are managed in ScreenCloud.
export async function NotForScreenCloud({ children }: { children: React.ReactNode }) {
  if (isScreenCloudAccount(await getCurrentAccount())) {
    redirect("/screens");
  }
  return <>{children}</>;
}
