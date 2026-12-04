"use client";

import { useState } from "react";
import { usePostHog } from "posthog-js/react";
import { CheckCircle2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FillerImageInput, ScreenIdInput } from "@/components/screencloud-fields";
import { isValidScreenId } from "@/lib/screencloud-shared";

// Onboarding step 3 for ScreenCloud accounts: link the screen created in step 2
// to a ScreenCloud screen by its Screen ID. Replaces "Order Device".
export function StepScreenCloud({ screenId }: { screenId: string | null }) {
  const ph = usePostHog();
  const [extId, setExtId] = useState("");
  const [screenName, setScreenName] = useState("");
  const [fillerUrl, setFillerUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [linked, setLinked] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!isValidScreenId(extId)) {
      toast.error("Please enter the screen's ScreenCloud Screen ID.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await fetch("/api/onboarding/screencloud", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          screenId,
          ext_id: extId,
          screen_name: screenName.trim() || undefined,
          filler_image_url: fillerUrl,
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error ?? "Failed to link your screen");
      }
      ph?.capture("onboarding_screencloud_completed");
      setLinked(true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (linked) {
    return (
      <div className="flex flex-col items-center gap-4 py-6 text-center">
        <CheckCircle2 className="size-12 text-green-500" />
        <div>
          <h2 className="text-lg font-semibold">Your screen is linked</h2>
          <p className="text-sm text-muted-foreground mt-1">
            It starts showing ads the next time the CETV Now app comes round in its playlist. There&apos;s nothing to
            restart.
          </p>
        </div>
        {/* full load, so the layout picks up the finished onboarding */}
        <Button onClick={() => (window.location.href = "/screens")}>Go to my screens</Button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold">Connect ScreenCloud</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Add the CETV Now app to your screen&apos;s playlist in ScreenCloud as a 15-second item, then enter the
          screen&apos;s Screen ID below.
        </p>
      </div>

      <ScreenIdInput value={extId} onChange={setExtId} disabled={isSubmitting} />

      <div className="space-y-2">
        <Label htmlFor="screenName">Screen name (optional)</Label>
        <Input
          id="screenName"
          placeholder="e.g. Front Counter"
          value={screenName}
          onChange={(e) => setScreenName(e.target.value)}
          disabled={isSubmitting}
        />
      </div>

      <FillerImageInput value={fillerUrl} onChange={setFillerUrl} onUploadingChange={setUploading} disabled={isSubmitting} />

      <Button type="submit" className="w-full" disabled={isSubmitting || uploading}>
        {isSubmitting ? "Linking..." : "Link Screen"}
      </Button>
    </form>
  );
}
