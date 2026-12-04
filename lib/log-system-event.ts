import clientPromise from "@/lib/mongodb";

// Copy of mammoth-ad-ops-platform/lib/log-system-event.ts. Events land in
// `system_events`, which the ad-ops dashboard shows as notifications.

export type SystemEventType = "error" | "warning" | "info";

interface LogSystemEventParams {
  message: string;
  type: SystemEventType;
  meta_data?: Record<string, unknown>;
}

// Never throws: a failed write is logged and doesn't fail the request.
export async function logSystemEvent(params: LogSystemEventParams): Promise<void> {
  const { message, type, meta_data } = params;
  try {
    const client = await clientPromise;
    const db = client.db(process.env.MONGODB_DB);
    await db.collection("system_events").insertOne({
      message,
      type,
      timestamp: new Date(),
      status: "active",
      source: "mammoth-cetv-portal",
      meta_data: meta_data ?? {},
    });
  } catch (error) {
    console.error("Failed to write system event", { message, type, error: String(error) });
  }
}
