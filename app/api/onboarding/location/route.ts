import { auth } from "@clerk/nextjs/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { parseCoordinates, toGeoPoint } from "@/lib/coordinates";
import { generateInstallCode } from "@/lib/installCode";
import { isScreenCloudAccount, screenCloudScreenFields } from "@/lib/screencloud";

export async function POST(req: Request) {
  const { userId } = await auth();
  if (!userId) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { name, address, city, state, zip, lat, long, audio_enabled } = body;

  if (!name || !address) {
    return Response.json({ error: "Name and address are required" }, { status: 400 });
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
  // ScreenCloud accounts: no device, so no install code. The Screen ID (ext_id)
  // is added in step 3 (/api/onboarding/screencloud).
  const isScreenCloud = isScreenCloudAccount(account);

  const now = new Date();
  const cetvNetworkId = new ObjectId(process.env.CETV_NETWORK_ID);
  const deviceFields = isScreenCloud
    ? screenCloudScreenFields()
    : { installCode: await generateInstallCode(db), audio_enabled: audio_enabled === true };

  const session = client.startSession();
  try {
    let locationId: ObjectId;
    let screenId: ObjectId;

    await session.withTransaction(async () => {
      const newLocation = await db.collection("locations").insertOne(
        {
          account_id: user.account_id,
          network_id: cetvNetworkId,
          name: name,
          address: address,
          city: city,
          state: state,
          zip: zip,
          lat: coords?.lat ?? null,
          long: coords?.long ?? null,
          ...(coords ? { geo_point: toGeoPoint(coords) } : {}),
          created_at: now,
          updated_at: now,
          tag: "CETVNEWTESTING",
        },
        { session }
      );

      locationId = newLocation.insertedId;

      const newScreen = await db.collection("screens").insertOne(
        {
          account_id: user.account_id,
          location_id: locationId,
          screen_name: `${name} Screen 1`,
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
        },
        { session }
      );

      screenId = newScreen.insertedId;

      await db.collection("accounts").updateOne(
        { _id: user.account_id },
        { $set: { onboardingStep: 3, updated_at: now } },
        { session }
      );
    });

    return Response.json(
      { locationId: locationId!.toString(), screenId: screenId!.toString() },
      { status: 201 }
    );
  } catch (err) {
    console.error("[location route] transaction error:", err);
    return Response.json(
      { error: err instanceof Error ? err.message : "Database write failed" },
      { status: 500 }
    );
  } finally {
    await session.endSession();
  }
}
