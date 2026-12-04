import { auth, clerkClient } from "@clerk/nextjs/server";
import { ObjectId } from "mongodb";
import { tasks } from "@trigger.dev/sdk";
import clientPromise from "@/lib/mongodb";
import {
  SCREEN_ID_TAKEN_ERROR,
  isDuplicateKeyError,
  isScreenCloudAccount,
  isScreenIdTaken,
  isValidScreenId,
  logScreenCloudScreenLinked,
  normalizeScreenId,
  parseFillerUrl,
} from "@/lib/screencloud";

// Onboarding step 3 for ScreenCloud accounts ("Connect ScreenCloud"): sets the
// Screen ID on the screen step 2 created, then completes onboarding the way
// /api/onboarding/order does, without Stripe or a device order.
export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json().catch(() => ({}));
  if (!isValidScreenId(body.ext_id)) {
    return Response.json({ error: "Enter the screen's ScreenCloud Screen ID" }, { status: 400 });
  }
  const extId = normalizeScreenId(body.ext_id);
  const screenName = typeof body.screen_name === "string" ? body.screen_name.trim() : "";
  const filler = parseFillerUrl(body.filler_image_url);
  if (!filler.ok) {
    return Response.json({ error: "Invalid filler image" }, { status: 400 });
  }

  const client = await clientPromise;
  const db = client.db(process.env.MONGODB_DB);

  const user = await db.collection("users").findOne({ clerk_user_id: userId });
  if (!user) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }
  const account = await db.collection("accounts").findOne({ _id: user.account_id });
  if (!account) {
    return Response.json({ error: "Account not found" }, { status: 404 });
  }
  if (!isScreenCloudAccount(account)) {
    return Response.json({ error: "Only for ScreenCloud accounts" }, { status: 403 });
  }
  if (account.onboardingComplete) {
    return Response.json({ error: "Onboarding is already complete" }, { status: 409 });
  }

  // The screen from step 2: the one the wizard passed, else (after a reload)
  // the account's newest screen. It must belong to this account.
  let screenFilter: Record<string, unknown> = { account_id: account._id, status: { $ne: "deleted" } };
  if (body.screenId) {
    try {
      screenFilter = { ...screenFilter, _id: new ObjectId(body.screenId) };
    } catch {
      return Response.json({ error: "Invalid screenId" }, { status: 400 });
    }
  }
  const screen = await db.collection("screens").findOne(screenFilter, { sort: { created_at: -1 } });
  if (!screen) {
    return Response.json({ error: "Screen not found. Go back and add your location." }, { status: 404 });
  }

  if (await isScreenIdTaken(db, extId, screen._id)) {
    return Response.json({ error: SCREEN_ID_TAKEN_ERROR }, { status: 409 });
  }

  const now = new Date();
  const update: Record<string, unknown> = { ext_id: extId, updated_at: now };
  if (screenName) update.screen_name = screenName;
  if (filler.url) update.filler_image_url = filler.url;

  try {
    await db.collection("screens").updateOne({ _id: screen._id }, { $set: update });
  } catch (err) {
    // the partial unique index on {ext_partner, ext_id}, if it's been built
    if (isDuplicateKeyError(err)) {
      return Response.json({ error: SCREEN_ID_TAKEN_ERROR }, { status: 409 });
    }
    throw err;
  }

  await db.collection("accounts").updateOne(
    { _id: account._id },
    { $set: { onboardingComplete: true, onboardingStep: 4, updated_at: now } }
  );

  const clerk = await clerkClient();
  const [clerkUser] = await Promise.all([
    clerk.users.getUser(userId),
    clerk.users.updateUserMetadata(userId, {
      publicMetadata: { onboardingComplete: true },
    }),
  ]);

  const primaryEmail =
    clerkUser.emailAddresses.find((e) => e.id === clerkUser.primaryEmailAddressId)?.emailAddress ?? "";

  await logScreenCloudScreenLinked({
    account,
    screen: {
      _id: screen._id,
      screen_name: (update.screen_name as string) ?? screen.screen_name,
      location_id: screen.location_id,
      location_name: screen.location_name,
    },
    extId,
    onboarding: true,
  });

  tasks.trigger("sync-mako", {}).catch((err) =>
    console.error("[onboarding/screencloud] syncMako trigger failed:", err)
  );

  tasks
    .trigger("crawl-business-context", { account_id: account._id.toString() })
    .catch((err) => console.error("[onboarding/screencloud] crawlBusinessContext trigger failed:", err));

  // ScreenCloud's own welcome email (no device shipment). The task lives in
  // mammoth-trigger-dev; same payload as send-welcome-email.
  tasks
    .trigger("send-screencloud-welcome-email", {
      account_id: account._id.toString(),
      first_name: clerkUser.firstName ?? "",
      last_name: clerkUser.lastName ?? "",
      email_address: primaryEmail,
    })
    .catch((err) => console.error("[onboarding/screencloud] sendScreenCloudWelcomeEmail trigger failed:", err));

  return Response.json({ success: true, screenId: screen._id.toString() });
}
