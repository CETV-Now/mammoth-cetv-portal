"use client";

import * as React from "react";
import { ChevronDown, ImageIcon, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FILLER_IMAGE_TYPES, isValidScreenId } from "@/lib/screencloud-shared";

const MAX_FILLER_BYTES = 10 * 1024 * 1024;

// The ScreenCloud Screen ID field, with help on where to find it.
export function ScreenIdInput({
  id = "screencloud-screen-id",
  value,
  onChange,
  disabled,
}: {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}) {
  const [helpOpen, setHelpOpen] = React.useState(false);
  const showError = value.trim() !== "" && !isValidScreenId(value);

  return (
    <div className="flex flex-col gap-2">
      <Label htmlFor={id}>ScreenCloud Screen ID</Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder="e.g. 3f2a9c1e-7b4d-4e8a-9c2f-1a2b3c4d5e6f"
        autoComplete="off"
        spellCheck={false}
        disabled={disabled}
        className="font-mono text-sm"
      />
      {showError && (
        <p className="text-xs text-destructive">
          That doesn&apos;t look like a Screen ID. It has 36 characters, like the example.
        </p>
      )}
      <button
        type="button"
        onClick={() => setHelpOpen((o) => !o)}
        className="flex items-center gap-1 text-xs text-primary hover:underline w-fit"
      >
        Where do I find it?
        <ChevronDown className={`size-3 transition-transform ${helpOpen ? "rotate-180" : ""}`} />
      </button>
      {helpOpen && (
        <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground space-y-2">
          <p>
            <span className="font-medium text-foreground">On the screen:</span> add the CETV Now app to the
            screen&apos;s playlist as a 15-second item. Until it&apos;s linked, the app shows{" "}
            <span className="font-mono">Not linked to CETV Now - ScreenCloud &lt;id&gt;</span>. Copy that ID here.
          </p>
          <p>
            <span className="font-medium text-foreground">In ScreenCloud Studio:</span> open Screens, choose the
            screen, and copy its <span className="font-medium text-foreground">Screen ID</span> (not the Device ID).
          </p>
        </div>
      )}
    </div>
  );
}

async function uploadFiller(file: File): Promise<string> {
  const res = await fetch("/api/screens/filler-upload-url", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contentType: file.type }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Failed to start upload");
  }
  const { uploadUrl, s3Url } = await res.json();
  const put = await fetch(uploadUrl, { method: "PUT", headers: { "Content-Type": file.type }, body: file });
  if (!put.ok) throw new Error("Upload failed");
  return s3Url;
}

// Optional filler image: what the app shows when there's no ad. Uploads on
// pick and reports the new https URL (or null when removed).
export function FillerImageInput({
  value,
  onChange,
  onUploadingChange,
  disabled,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  onUploadingChange?: (uploading: boolean) => void;
  disabled?: boolean;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = React.useState(false);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    if (!FILLER_IMAGE_TYPES.includes(file.type)) {
      toast.error("Use a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > MAX_FILLER_BYTES) {
      toast.error("That image is over 10 MB.");
      return;
    }
    setUploading(true);
    onUploadingChange?.(true);
    try {
      onChange(await uploadFiller(file));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      onUploadingChange?.(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <Label>Filler image (optional)</Label>
      <p className="text-xs text-muted-foreground">
        Shown when there&apos;s no ad to play. Landscape 1920×1080, JPG, PNG or WebP. Without one, the app shows a
        CETV Now image.
      </p>
      <div className="flex items-center gap-3">
        <div className="flex items-center justify-center w-32 aspect-video rounded-md border bg-muted/40 overflow-hidden shrink-0">
          {uploading ? (
            <Loader2 className="size-5 animate-spin text-muted-foreground" />
          ) : value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="Filler" className="w-full h-full object-contain" />
          ) : (
            <ImageIcon className="size-5 text-muted-foreground" />
          )}
        </div>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
          >
            {value ? "Replace" : "Upload"}
          </Button>
          {value && (
            <Button type="button" variant="ghost" size="sm" disabled={disabled || uploading} onClick={() => onChange(null)}>
              <X className="size-4" />
              Remove
            </Button>
          )}
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={FILLER_IMAGE_TYPES.join(",")}
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>
    </div>
  );
}
