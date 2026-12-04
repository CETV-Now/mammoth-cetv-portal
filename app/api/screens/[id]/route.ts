import { auth } from "@clerk/nextjs/server";
import { tasks } from "@trigger.dev/sdk/v3";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import {
  SCREENCLOUD,
  SCREEN_ID_TAKEN_ERROR,
  isDuplicateKeyError,
  isScreenIdTaken,
  isValidScreenId,
  normalizeScreenId,
  parseFillerUrl,
} from "@/lib/screencloud";

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  let screenId: ObjectId;
  try {
    screenId = new ObjectId(id);
  } catch {
    return Response.json({ error: "Invalid screen id" }, { status: 400 });
  }

  const client = await clientPromise;
  const db = client.db(process.env.MONGODB_DB);

  const user = await db.collection("users").findOne({ clerk_user_id: userId });
  if (!user) {
    return Response.json({ error: "User not found" }, { status: 404 });
  }

  const screen = await db
    .collection("screens")
    .findOne({ _id: screenId, account_id: user.account_id }, { projection: { installCode: 1 } });

  if (!screen) {
    return Response.json({ error: "Screen not found" }, { status: 404 });
  }

  return Response.json({ installCode: screen.installCode ?? null });
}

export async function PATCH(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;

  let screenId: ObjectId;
  try {
    screenId = new ObjectId(id);
  } catch {
    return Response.json({ error: "Invalid screen id" }, { status: 400 });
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

  const screen = await db.collection("screens").findOne({ _id: screenId });
  if (!screen) {
    return Response.json({ error: "Screen not found" }, { status: 404 });
  }

  if (screen.account_id.toString() !== account._id.toString()) {
    return Response.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const now = new Date();
  const update: Record<string, unknown> = { updated_at: now };
  const unset: Record<string, ""> = {};
  const isScreenCloudScreen = screen.ext_partner === SCREENCLOUD;

  if (isScreenCloudScreen && ("playlist_id" in body || "layout_id" in body)) {
    return Response.json({ error: "ScreenCloud screens get their content from ScreenCloud" }, { status: 400 });
  }

  // ScreenCloud screens: change the Screen ID. The old ScreenCloud screen keeps
  // its cached config for up to 4h, then shows "Not linked". No system event:
  // that's only for new screens.
  if ("ext_id" in body) {
    if (!isScreenCloudScreen) {
      return Response.json({ error: "Not a ScreenCloud screen" }, { status: 400 });
    }
    if (!isValidScreenId(body.ext_id)) {
      return Response.json({ error: "Enter the screen's ScreenCloud Screen ID" }, { status: 400 });
    }
    const extId = normalizeScreenId(body.ext_id);
    if (extId !== screen.ext_id) {
      if (await isScreenIdTaken(db, extId, screen._id)) {
        return Response.json({ error: SCREEN_ID_TAKEN_ERROR }, { status: 409 });
      }
      update.ext_id = extId;
    }
  }

  if ("filler_image_url" in body) {
    if (!isScreenCloudScreen) {
      return Response.json({ error: "Not a ScreenCloud screen" }, { status: 400 });
    }
    const filler = parseFillerUrl(body.filler_image_url);
    if (!filler.ok) {
      return Response.json({ error: "Invalid filler image" }, { status: 400 });
    }
    if (filler.url) update.filler_image_url = filler.url;
    else unset.filler_image_url = "";
  }

  if ("screen_name" in body) {
    const screenName = typeof body.screen_name === "string" ? body.screen_name.trim() : null;
    if (!screenName) return Response.json({ error: "screen_name cannot be empty" }, { status: 400 });
    update.screen_name = screenName;
  }

  if ("playlist_id" in body) {
    update.playlist_id = body.playlist_id ? new ObjectId(body.playlist_id) : null;
  }

  if ("layout_id" in body) {
    update.layout_id = body.layout_id ? new ObjectId(body.layout_id) : null;
  }

  if ("status" in body) {
    update.status = body.status;
    if (body.status === "deleted") {
      update.deleted_date = now;
      // Release the Screen ID so it can be linked again (services looks screens
      // up by ext_id alone, deleted or not). The app's next /ads gets a 404 and
      // it shows "Not linked".
      if (isScreenCloudScreen && screen.ext_id) {
        update.deleted_ext_id = screen.ext_id;
        unset.ext_id = "";
        delete update.ext_id;
      }
    }
  }

  try {
    await db
      .collection("screens")
      .updateOne({ _id: screenId }, Object.keys(unset).length ? { $set: update, $unset: unset } : { $set: update });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      return Response.json({ error: SCREEN_ID_TAKEN_ERROR }, { status: 409 });
    }
    throw err;
  }

  // Fire refresh-screen when a playlist or layout assignment changes (not on deletion)
  const isAssignmentChange = ("playlist_id" in body || "layout_id" in body) && !("status" in body);
  if (isAssignmentChange) {
    tasks
      .trigger("refresh-screen", { screenId: id })
      .catch((err) => console.error("[refresh-screen] trigger failed:", err));
  }

  return Response.json({ success: true });
}
