import { createClient } from "@supabase/supabase-js";

/**
 * Keeps the Supabase project awake.
 *
 * The project is on Supabase's Free plan, which pauses a database after a week
 * with no activity. Contact enquiries are emailed as well as recorded (see
 * api/contact), so a pause never loses a lead, but it does stop the record.
 *
 * A Vercel cron (vercel.json) calls this once a day. One tiny read is enough to
 * count as activity.
 *
 * When CRON_SECRET is set in Vercel, Vercel sends it as a bearer token on cron
 * calls and anyone else is turned away. Without it the route stays open, which
 * is harmless: it reads one id and returns nothing from the table.
 */

export const runtime = "nodejs";

export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    return Response.json({ ok: false, error: "Supabase is not configured" }, { status: 500 });
  }

  const { error } = await createClient(url, key)
    .from("contact_form_submissions")
    .select("id")
    .limit(1);

  if (error) {
    console.error("[keepalive] failed:", error.message);
    return Response.json({ ok: false, error: error.message }, { status: 500 });
  }

  return Response.json({ ok: true, at: new Date().toISOString() });
}
