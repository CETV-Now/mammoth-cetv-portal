import { SignUp } from "@clerk/nextjs";
import { headers } from "next/headers";
import Image from "next/image";
import { SCREENCLOUD, isScreenCloudHost } from "@/lib/screencloud-shared";

export default async function SignUpPage() {
  // Signing up at screencloud.cetvnow.com makes a ScreenCloud account. The Clerk
  // webhook reads this from unsafe_metadata; after sign-up the UI follows
  // accounts.ext_partner, never the host.
  const host = (await headers()).get("host");
  const screenCloud = isScreenCloudHost(host);

  return (
    <div className="min-h-screen flex items-center justify-center bg-background">
      <div className="flex flex-col items-center gap-6">
        <Image src="/cetv_logo.png" alt="CETV Now" width={160} height={60} priority />
        {screenCloud && (
          <p className="text-sm text-muted-foreground">Earn ad revenue on your ScreenCloud screens</p>
        )}
        <SignUp
          unsafeMetadata={screenCloud ? { ext_partner: SCREENCLOUD } : undefined}
          appearance={{
            variables: { colorPrimary: "#000000" },
            elements: { logoBox: { display: "none" } },
          }}
        />
      </div>
    </div>
  );
}
