import Image from "next/image";
import Link from "next/link";
import { auth } from "@clerk/nextjs/server";
import { Button } from "@/components/ui/button";

// Public landing page for ScreenCloud customers. screencloud.cetvnow.com/ is
// rewritten here for signed-out visitors (middleware.ts). Copy is a first draft.

const steps = [
  {
    title: "Add the CETV Now app to your playlist",
    description:
      "In ScreenCloud Studio, install CETV Now from the App Store and add it to your screen's playlist as a 15-second item.",
  },
  {
    title: "Create your CETV Now account",
    description: "Sign up, tell us where the screen is, and paste in your ScreenCloud Screen ID.",
  },
  {
    title: "Earn from every ad",
    description:
      "Each time the app comes round in your playlist it plays one ad. When there's no ad, it shows your own image instead.",
  },
];

export default async function ScreenCloudLandingPage() {
  const { userId } = await auth();

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-6 py-16 flex flex-col items-center text-center gap-10">
        <Image src="/cetv_logo.png" alt="CETV Now" width={180} height={68} priority />

        <div className="flex flex-col gap-4">
          <h1 className="text-4xl font-bold tracking-tight">Earn ad revenue on your ScreenCloud screens</h1>
          <p className="text-lg text-muted-foreground leading-relaxed">
            CETV Now plays short ads in your existing ScreenCloud playlist. You keep full control of your content;
            we fill one 15-second slot.
          </p>
        </div>

        <div className="flex gap-3">
          {userId ? (
            <Button asChild size="lg">
              <Link href="/screens">Go to your screens</Link>
            </Button>
          ) : (
            <>
              <Button asChild size="lg">
                <Link href="/sign-up">Sign up</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link href="/sign-in">Sign in</Link>
              </Button>
            </>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-3 text-left w-full">
          {steps.map((step, i) => (
            <div key={step.title} className="rounded-xl border bg-card p-5 flex flex-col gap-2">
              <div className="flex items-center justify-center size-8 rounded-full bg-primary/10 text-primary font-semibold text-sm">
                {i + 1}
              </div>
              <h2 className="font-semibold">{step.title}</h2>
              <p className="text-sm text-muted-foreground">{step.description}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
