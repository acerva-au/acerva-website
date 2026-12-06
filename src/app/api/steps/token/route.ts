import { CLIENT_ID, github } from "../github";

export const runtime = "nodejs";

// Polled by the page until the person has entered the code; then GitHub returns their token.
export async function POST(request: Request) {
  if (!CLIENT_ID) return Response.json({ error: "not_configured" }, { status: 503 });
  const { device_code } = await request.json().catch(() => ({}));
  if (typeof device_code !== "string") return Response.json({ error: "bad_request" }, { status: 400 });
  return github("oauth/access_token", {
    device_code,
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
  });
}
