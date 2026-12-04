// ScreenCloud customers (see SCREENCLOUD_ONBOARDING_PLAN.md). Safe to import
// from client components: no server-only dependencies.

export const SCREENCLOUD = "ScreenCloud";

// ScreenCloud's Screen ID (Studio → screen → "Screen ID", not "Device ID") is a
// UUID. It's stored trimmed and lowercased in screens.ext_id.
const SCREEN_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function normalizeScreenId(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function isValidScreenId(value: unknown): boolean {
  return SCREEN_ID_RE.test(normalizeScreenId(value));
}

export function isScreenCloudHost(host: string | null | undefined): boolean {
  return (host ?? "").toLowerCase().startsWith("screencloud.");
}

export const SCREEN_ID_TAKEN_ERROR = "This ScreenCloud screen is already linked to a CETV Now account.";

export const FILLER_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
