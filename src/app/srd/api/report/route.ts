import {
  clientIp,
  commitScreenshot,
  makeLimiter,
  openIssue,
  readBody,
  validate,
  type Screenshot,
} from "@/lib/srd-report";

/**
 * POST /srd/api/report: a player's bug report from SRD, opened as an issue in
 * a private repo. The game cannot hold a GitHub token, so this route does.
 *
 * Without SRD_REPORTS_TOKEN it answers 503 at once and the game keeps the
 * report on the player's computer.
 */

export const runtime = "nodejs";

const allow = makeLimiter({ max: 5, windowMs: 60 * 60 * 1000 });

const reply = (status: number, body: object) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: Request) {
  const token = process.env.SRD_REPORTS_TOKEN;
  if (!token) return reply(503, { ok: false, error: "reports are not set up" });
  const repo = process.env.SRD_REPORTS_REPO || "acerva-au/SRD-reports";

  if (!allow(clientIp(req))) return reply(429, { ok: false, error: "too many reports; try again later" });

  const raw = await readBody(req);
  if (raw === null) return reply(413, { ok: false, error: "body too large" });

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return reply(400, { ok: false, error: "body is not JSON" });
  }

  const checked = validate(parsed);
  if (!checked.ok) return reply(400, { ok: false, error: checked.error });
  const report = checked.report;

  let screenshot: Screenshot = null;
  if (report.screenshotBase64) {
    const url = await commitScreenshot(repo, token, report.screenshotBase64);
    screenshot = url ? { url } : { kept: false };
  }

  const number = await openIssue(repo, token, report, screenshot);
  if (number === null) return reply(502, { ok: false, error: "could not open the issue" });
  return reply(200, { ok: true, number });
}
