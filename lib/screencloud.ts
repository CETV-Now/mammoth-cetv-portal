import { randomUUID } from "crypto";
import { cache } from "react";
import { auth } from "@clerk/nextjs/server";
import type { Db, Document, ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { logSystemEvent } from "@/lib/log-system-event";
import { SCREENCLOUD } from "@/lib/screencloud-shared";

export * from "@/lib/screencloud-shared";

export function isScreenCloudAccount(account: Document | null | undefined): boolean {
  return account?.ext_partner === SCREENCLOUD;
}

// The signed-in user's account, once per request (server components).
export const getCurrentAccount = cache(async (): Promise<Document | null> => {
  const { userId } = await auth();
  if (!userId) return null;
  const client = await clientPromise;
  const db = client.db(process.env.MONGODB_DB);
  const user = await db.collection("users").findOne({ clerk_user_id: userId }, { projection: { account_id: 1 } });
  if (!user) return null;
  return db.collection("accounts").findOne({ _id: user.account_id });
});

// For API routes ScreenCloud accounts don't use (content, playlists, channels,
// layouts, device orders, device commands). Returns a 403 to send, or null.
export async function rejectScreenCloudAccount(): Promise<Response | null> {
  const account = await getCurrentAccount();
  if (isScreenCloudAccount(account)) {
    return Response.json({ error: "Not available for ScreenCloud accounts" }, { status: 403 });
  }
  return null;
}

// Fields every screen of a ScreenCloud account gets at creation, on top of the
// normal portal fields. No installCode: there's no device to claim it.
// px_enabled/vengo_enabled stay off until the Vengo export's enable step.
export function screenCloudScreenFields(): Record<string, unknown> {
  return {
    ext_partner: SCREENCLOUD,
    token: randomUUID(),
    max_ad_duration: 15,
    cetv_direct_enabled: false,
    ve_enabled: false,
    px_enabled: false,
    vengo_enabled: false,
    audio_enabled: false,
    ad_serving_mode: "ad-supported",
  };
}

// Is this Screen ID already on another screen (any account, any network)?
// services' /screencloud/config looks screens up by {ext_id, ext_partner}, so
// it must be unique.
export async function isScreenIdTaken(db: Db, extId: string, exceptScreenId?: ObjectId): Promise<boolean> {
  const filter: Document = { ext_partner: SCREENCLOUD, ext_id: extId };
  if (exceptScreenId) filter._id = { $ne: exceptScreenId };
  return (await db.collection("screens").countDocuments(filter, { limit: 1 })) > 0;
}

export function isDuplicateKeyError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: number }).code === 11000;
}

// https only: the ad server ignores any other filler URL.
export function parseFillerUrl(value: unknown): { ok: true; url: string | null } | { ok: false } {
  if (value === null || value === undefined || value === "") return { ok: true, url: null };
  if (typeof value !== "string") return { ok: false };
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" ? { ok: true, url: url.toString() } : { ok: false };
  } catch {
    return { ok: false };
  }
}

// Tell ops a ScreenCloud customer linked a screen in the portal, so they
// include it in the next Vengo export. Only for onboarding step 3 and Add
// Screen; never for edits or screens created elsewhere.
export async function logScreenCloudScreenLinked(params: {
  account: Document;
  screen: { _id: ObjectId; screen_name: string; location_id: ObjectId; location_name: string };
  extId: string;
  onboarding: boolean;
}): Promise<void> {
  const { account, screen, extId, onboarding } = params;
  const accountName = account.companyName || account.name || "Unknown account";
  await logSystemEvent({
    type: "info",
    message: `New ScreenCloud customer screen: ${accountName} - ${screen.screen_name}`,
    meta_data: {
      account_id: account._id.toString(),
      account_name: accountName,
      screen_id: screen._id.toString(),
      screen_name: screen.screen_name,
      location_id: screen.location_id.toString(),
      location_name: screen.location_name,
      ext_id: extId,
      onboarding,
    },
  });
}
