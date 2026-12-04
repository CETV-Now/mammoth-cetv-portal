"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { ImageIcon, MoreHorizontal } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FillerImageInput, ScreenIdInput } from "@/components/screencloud-fields";
import { isValidScreenId, normalizeScreenId } from "@/lib/screencloud-shared";
import type { ScreenRow } from "./screens-page";

// Screens of a ScreenCloud account. There's no device: content, playlists and
// layouts live in ScreenCloud, and the CETV Now app plays one ad per turn in
// the customer's playlist. So no playlist/layout/audio/reboot/reload/timezone
// here, and status comes from last_request (written by the ad server on every
// /ads), not `connected` (socket-based, never true for these screens).

const RECENT_MS = 60 * 60 * 1000;

function timeAgo(iso: string, now: number): string {
  const mins = Math.max(0, Math.round((now - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 48) return `${hours} hour${hours === 1 ? "" : "s"} ago`;
  const days = Math.round(hours / 24);
  return `${days} days ago`;
}

function ScreenCloudStatus({ screen, now }: { screen: ScreenRow; now: number }) {
  if (!screen.ext_id) return <Badge variant="outline">Not linked</Badge>;
  if (!screen.last_request) return <Badge variant="secondary">Waiting for app</Badge>;
  const recent = now - new Date(screen.last_request).getTime() < RECENT_MS;
  return recent ? (
    <Badge className="bg-green-100 text-green-800 hover:bg-green-100">Playing</Badge>
  ) : (
    <Badge variant="secondary">Not seen recently</Badge>
  );
}

// `now` is the server's render time, so server and client render the same text.
export function ScreenCloudScreenTable({ screens, now }: { screens: ScreenRow[]; now: number }) {
  return (
    <div className="rounded-md border">
      <table className="w-full text-sm table-fixed">
        <colgroup>
          <col className="w-64" />
          <col className="w-80" />
          <col className="w-36" />
          <col className="w-36" />
          <col className="w-24" />
          <col className="w-10" />
        </colgroup>
        <thead>
          <tr className="border-b bg-muted/50">
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Screen Name</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">ScreenCloud Screen ID</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Status</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Last seen</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Filler</th>
            <th className="px-4 py-3 text-right font-medium text-muted-foreground"></th>
          </tr>
        </thead>
        <tbody>
          {screens.length === 0 ? (
            <tr>
              <td colSpan={6} className="px-4 py-6 text-center text-sm text-muted-foreground">
                This location does not have any screens yet.
              </td>
            </tr>
          ) : (
            screens.map((screen, index) => (
              <ScreenCloudScreenRow key={screen._id} screen={screen} now={now} isLast={index === screens.length - 1} />
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

function ScreenCloudScreenRow({ screen, now, isLast }: { screen: ScreenRow; now: number; isLast: boolean }) {
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  return (
    <tr className={isLast ? "" : "border-b"}>
      <td className="px-4 py-3 font-medium truncate">{screen.screen_name}</td>
      <td className="px-4 py-3 font-mono text-xs text-muted-foreground truncate">
        {screen.ext_id ?? <span className="text-muted-foreground/50">—</span>}
      </td>
      <td className="px-4 py-3">
        <ScreenCloudStatus screen={screen} now={now} />
      </td>
      <td className="px-4 py-3 text-muted-foreground">
        {screen.last_request ? timeAgo(screen.last_request, now) : <span className="text-muted-foreground/50">Never</span>}
      </td>
      <td className="px-4 py-3">
        {screen.filler_image_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={screen.filler_image_url} alt="Filler" className="h-8 aspect-video rounded border object-contain bg-muted/40" />
        ) : (
          <ImageIcon className="size-4 text-muted-foreground/50" />
        )}
      </td>
      <td className="px-4 py-3 text-right">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 w-7 p-0">
              <MoreHorizontal className="size-4" />
              <span className="sr-only">Open menu</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditOpen(true)}>Edit Screen</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => setDeleteOpen(true)} className="text-destructive focus:text-destructive">
              Delete Screen
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <EditScreenCloudScreenDialog screen={screen} open={editOpen} onOpenChange={setEditOpen} />
        <DeleteScreenCloudScreenDialog screen={screen} open={deleteOpen} onOpenChange={setDeleteOpen} />
      </td>
    </tr>
  );
}

function EditScreenCloudScreenDialog({
  screen,
  open,
  onOpenChange,
}: {
  screen: ScreenRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [name, setName] = React.useState(screen.screen_name);
  const [extId, setExtId] = React.useState(screen.ext_id ?? "");
  const [fillerUrl, setFillerUrl] = React.useState<string | null>(screen.filler_image_url);
  const [uploading, setUploading] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setName(screen.screen_name);
      setExtId(screen.ext_id ?? "");
      setFillerUrl(screen.filler_image_url);
    }
  }, [open, screen]);

  async function handleSave() {
    if (!name.trim()) {
      toast.error("Screen name is required");
      return;
    }
    if (!isValidScreenId(extId)) {
      toast.error("Enter the screen's ScreenCloud Screen ID");
      return;
    }
    const body: Record<string, unknown> = {};
    if (name.trim() !== screen.screen_name) body.screen_name = name.trim();
    if (normalizeScreenId(extId) !== screen.ext_id) body.ext_id = extId;
    if (fillerUrl !== screen.filler_image_url) body.filler_image_url = fillerUrl;
    if (Object.keys(body).length === 0) {
      onOpenChange(false);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch(`/api/screens/${screen._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Failed to save screen");
      }
      toast.success("Screen saved");
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setSaving(false);
    }
  }

  const screenIdChanged = !!screen.ext_id && normalizeScreenId(extId) !== screen.ext_id;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md text-left">
        <DialogHeader>
          <DialogTitle>Edit Screen</DialogTitle>
        </DialogHeader>
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor={`name-${screen._id}`}>Screen Name</Label>
            <Input id={`name-${screen._id}`} value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <ScreenIdInput id={`ext-${screen._id}`} value={extId} onChange={setExtId} disabled={saving} />
          {screenIdChanged && (
            <p className="text-xs text-muted-foreground">
              The ScreenCloud screen it was linked to stops showing ads within about 4 hours.
            </p>
          )}
          <FillerImageInput value={fillerUrl} onChange={setFillerUrl} onUploadingChange={setUploading} disabled={saving} />
        </div>
        <div className="flex gap-2 justify-end pt-1">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleSave} disabled={saving || uploading}>{saving ? "Saving..." : "Save"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function DeleteScreenCloudScreenDialog({
  screen,
  open,
  onOpenChange,
}: {
  screen: ScreenRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = React.useState(false);

  async function handleDelete() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/screens/${screen._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "deleted" }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error ?? "Failed to delete screen");
      }
      toast.success("Screen deleted");
      onOpenChange(false);
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setDeleting(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm text-left">
        <DialogHeader>
          <DialogTitle>Delete {screen.screen_name}?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          The CETV Now app on this ScreenCloud screen stops showing ads and shows &quot;Not linked&quot;. You can
          add the screen again later with the same Screen ID.
        </p>
        <div className="flex gap-2 justify-end pt-1">
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
            {deleting ? "Deleting..." : "Delete"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
