import { CLIENT_ID, github } from "../github";

export const runtime = "nodejs";

// Starts a sign-in: GitHub returns a short code for the person to enter at github.com/login/device.
export async function POST() {
  if (!CLIENT_ID) return Response.json({ error: "not_configured" }, { status: 503 });
  // "repo" is the only OAuth scope that can read a private repository's issues.
  return github("device/code", { scope: "repo" });
}
