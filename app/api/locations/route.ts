import { auth } from "@clerk/nextjs/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { parseCoordinates, toGeoPoint } from "@/lib/coordinates";
import { generateInstallCode } from "@/lib/installCode";
import {
  SCREEN_ID_TAKEN_ERROR,
  isDuplicateKeyError,
  isScreenCloudAccount,
  isScreenIdTaken,
  isValidScreenId,
  logScreenCloudScreenLinked,
  normalizeScreenId,
  parseFillerUrl,
  screenCloudScreenFields,
} from "@/lib/screencloud";

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { name, screen_name, address, city, state, zip, lat, long, audio_enabled } = body;

  if (!name) {
    return Response.json({ error: "Location name is required" }, { status: 400 });
  }
  if (!screen_name) {
    return Response.json({ error: "Screen name is required" }, { status: 400 });
  }
  const parsed = parseCoordinates(lat, long);
  if ("error" in parsed) {
    return Response.json({ error: parsed.error }, { status: 400 });
  }
  const coords = parsed.coords;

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

  // ScreenCloud accounts (Add Screen → New Location): checked before the
  // location is created, so a bad or taken Screen ID leaves nothing behind.
  const isScreenCloud = isScreenCloudAccount(account);
  let extId = "";
  let fillerUrl: string | null = null;
  if (isScreenCloud) {
    if (!isValidScreenId(body.ext_id)) {
      return Response.json({ error: "Enter the screen's ScreenCloud Screen ID" }, { status: 400 });
    }
    extId = normalizeScreenId(body.ext_id);
    const filler = parseFillerUrl(body.filler_image_url);
    if (!filler.ok) {
      return Response.json({ error: "Invalid filler image" }, { status: 400 });
    }
    fillerUrl = filler.url;
    if (await isScreenIdTaken(db, extId)) {
      return Response.json({ error: SCREEN_ID_TAKEN_ERROR }, { status: 409 });
    }
  }

  const now = new Date();
  const cetvNetworkId = new ObjectId(process.env.CETV_NETWORK_ID);

  const locationDoc: Record<string, unknown> = {
    account_id: account._id,
    network_id: cetvNetworkId,
    name,
    created_at: now,
    updated_at: now,
    tag: "CETVNEWTESTING",
  };

  if (address) {
    locationDoc.address = address;
    locationDoc.city = city;
    locationDoc.state = state;
    locationDoc.zip = zip;
    locationDoc.lat = coords?.lat ?? null;
    locationDoc.long = coords?.long ?? null;
    if (coords) locationDoc.geo_point = toGeoPoint(coords);
  }

  const newLocation = await db.collection("locations").insertOne(locationDoc);
  const locationId = newLocation.insertedId;
  const deviceFields: Record<string, unknown> = isScreenCloud
    ? { ...screenCloudScreenFields(), ext_id: extId, ...(fillerUrl ? { filler_image_url: fillerUrl } : {}) }
    : { installCode: await generateInstallCode(db), audio_enabled: audio_enabled === true };

  let newScreen;
  try {
    newScreen = await db.collection("screens").insertOne({
    account_id: account._id,
    location_id: locationId,
    screen_name,
    location_name: name,
    partner: "CETV",
    state: null,
    status: "new",
    play_count: 0,
    screen_size: null,
    network_id: cetvNetworkId,
    utc_offset: 0,
    connected: false,
    ad_serving_mode: "ad-supported",
    layout_id: null,
    playlist_id: null,
    ...deviceFields,
    created_at: now,
    updated_at: now,
    tag: "CETVNEWTESTING",
  });
  } catch (err) {
    if (isDuplicateKeyError(err)) {
      // lost a race for the Screen ID: don't leave an empty location behind
      await db.collection("locations").deleteOne({ _id: locationId });
      return Response.json({ error: SCREEN_ID_TAKEN_ERROR }, { status: 409 });
    }
    throw err;
  }

  if (isScreenCloud) {
    await logScreenCloudScreenLinked({
      account,
      screen: { _id: newScreen.insertedId, screen_name, location_id: locationId, location_name: name },
      extId,
      onboarding: false,
    });
  }

  return Response.json(
    { locationId: locationId.toString(), screenId: newScreen.insertedId.toString() },
    { status: 201 }
  );
}
