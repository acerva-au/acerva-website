/**
 * GET /srd/api/config: what the game asks before opening its Community link,
 * so the link can move without a game build. SRD_COMMUNITY_URL unset gives
 * null, and the game falls back to its own default.
 */

export const runtime = "nodejs";
// Read per request: a static GET would freeze the build-time environment.
export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    { communityUrl: process.env.SRD_COMMUNITY_URL || null },
    { headers: { "Cache-Control": "public, s-maxage=300" } },
  );
}
