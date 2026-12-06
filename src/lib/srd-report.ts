/**
 * Bug reports from the game (SRD), opened as issues in a private repository.
 * The routes are src/app/srd/api/report and src/app/srd/api/config; the game's
 * `relayUrl` is https://acerva.com.au/srd. Logic lives here so tests can reach it.
 */

export const LIMITS = {
  body: 4 * 1024 * 1024, // bytes; Vercel refuses bodies over 4.5 MB before we see them
  text: 4000,
  field: 200, // build, scene, encounter, os
  logTail: 60000,
  screenshot: 3 * 1024 * 1024, // base64 characters
};

const FIELDS = ["build", "scene", "encounter", "os"] as const;

export type Report = {
  text: string;
  build: string;
  scene: string;
  encounter: string;
  os: string;
  logTail: string;
  /** The PNG as the player's client sent it, already checked. */
  screenshotBase64?: string;
};

export type Checked = { ok: true; report: Report } | { ok: false; error: string };

const fail = (error: string): Checked => ({ ok: false, error });

/** Checks a parsed body. */
export function validate(body: unknown): Checked {
  if (!body || typeof body !== "object" || Array.isArray(body)) return fail("body must be a JSON object");
  const b = body as Record<string, unknown>;

  const text = typeof b.text === "string" ? b.text.trim() : "";
  if (!text) return fail("text is required");
  if (text.length > LIMITS.text) return fail(`text is over ${LIMITS.text} characters`);

  const report: Report = { text, build: "", scene: "", encounter: "", os: "", logTail: "" };
  for (const name of FIELDS) {
    const value = b[name] ?? "";
    if (typeof value !== "string") return fail(`${name} must be a string`);
    if (value.length > LIMITS.field) return fail(`${name} is over ${LIMITS.field} characters`);
    report[name] = value;
  }

  const log = b.logTail ?? "";
  if (typeof log !== "string") return fail("logTail must be a string");
  if (log.length > LIMITS.logTail) return fail(`logTail is over ${LIMITS.logTail} characters`);
  report.logTail = log;

  const shot = b.screenshotPngBase64;
  if (shot !== undefined && shot !== null && shot !== "") {
    if (typeof shot !== "string") return fail("screenshotPngBase64 must be a string");
    if (shot.length > LIMITS.screenshot) return fail("screenshot is too large");
    if (!/^[A-Za-z0-9+/]+={0,2}$/.test(shot)) return fail("screenshot is not base64");
    const png = Buffer.from(shot, "base64");
    if (png.length < 8 || png.readUInt32BE(0) !== 0x89504e47) return fail("screenshot is not a PNG");
    report.screenshotBase64 = shot;
  }

  return { ok: true, report };
}

/** One line, at most 60 characters, for the issue title. */
export function title(text: string): string {
  const line = text.replace(/\s+/g, " ").trim();
  return "Player report: " + (line.length > 60 ? line.slice(0, 59) + "…" : line);
}

/** Stops a player's "@name" notifying a GitHub user, and their text breaking out of the quote. */
function quote(text: string): string {
  return text
    .replace(/@/g, "@\u200b")
    .split("\n")
    .map((l) => "> " + l)
    .join("\n");
}

function cell(value: string): string {
  return (value || "-").replace(/\|/g, "\\|").replace(/[\r\n]+/g, " ").replace(/@/g, "@\u200b");
}

/** What happened to a screenshot the player sent. */
export type Screenshot = { url: string } | { kept: false } | null;

/** The issue body: the player's words, the facts in a table, the screenshot, the log folded. */
export function issueBody(report: Report, screenshot: Screenshot): string {
  const fence = report.logTail.includes("```") ? "~~~~" : "```";
  const parts = [
    quote(report.text),
    "",
    "| | |",
    "|---|---|",
    `| Build | ${cell(report.build)} |`,
    `| Scene | ${cell(report.scene)} |`,
    `| Encounter | ${cell(report.encounter)} |`,
    `| OS | ${cell(report.os)} |`,
    "",
  ];
  if (screenshot && "url" in screenshot) parts.push(`![screenshot](${screenshot.url})`, "");
  else if (screenshot) parts.push("_A screenshot was sent, but it could not be kept._", "");
  parts.push(
    "<details><summary>Log tail</summary>",
    "",
    fence,
    report.logTail || "(empty)",
    fence,
    "",
    "</details>",
  );
  return parts.join("\n");
}

/** A sliding-window counter per key. In memory, so per server instance. */
export function makeLimiter({ max = 5, windowMs = 60 * 60 * 1000 } = {}) {
  const seen = new Map<string, number[]>();
  return function allow(key: string, now = Date.now()): boolean {
    const recent = (seen.get(key) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      seen.set(key, recent);
      return false;
    }
    recent.push(now);
    seen.set(key, recent);
    if (seen.size > 10000) seen.clear(); // a flood of addresses should not grow this without end
    return true;
  };
}

export function clientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "unknown";
}

/** Reads a body as text, refusing past `limit` bytes. Returns null when too large. */
export async function readBody(req: Request, limit = LIMITS.body): Promise<string | null> {
  if (Number(req.headers.get("content-length") ?? 0) > limit) return null;
  if (!req.body) return "";
  const reader = req.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

const API = "https://api.github.com";

function headers(token: string): Record<string, string> {
  return {
    Authorization: `Bearer ${token}`,
    Accept: "application/vnd.github+json",
    "X-GitHub-Api-Version": "2022-11-28",
    "Content-Type": "application/json",
    "User-Agent": "acerva-srd-reports",
  };
}

/** Commits the PNG to the reports repo and returns the link to embed, or null if it failed. */
export async function commitScreenshot(
  repo: string,
  token: string,
  base64: string,
  now = new Date(),
): Promise<string | null> {
  const month = now.toISOString().slice(0, 7);
  const rand = Math.random().toString(36).slice(2, 8);
  const path = `screenshots/${month}/${now.getTime()}-${rand}.png`;
  try {
    const res = await fetch(`${API}/repos/${repo}/contents/${path}`, {
      method: "PUT",
      headers: headers(token),
      body: JSON.stringify({ message: `Screenshot ${path}`, content: base64 }),
    });
    if (!res.ok) {
      console.error("[srd-report] screenshot commit refused", res.status, await res.text());
      return null;
    }
    return `https://github.com/${repo}/blob/main/${path}?raw=true`;
  } catch (e) {
    console.error("[srd-report] screenshot commit failed", e);
    return null;
  }
}

/** Opens the issue. Returns its number, or null if GitHub refused. */
export async function openIssue(
  repo: string,
  token: string,
  report: Report,
  screenshot: Screenshot,
): Promise<number | null> {
  try {
    const res = await fetch(`${API}/repos/${repo}/issues`, {
      method: "POST",
      headers: headers(token),
      body: JSON.stringify({
        title: title(report.text),
        body: issueBody(report, screenshot),
        labels: ["player-report"],
      }),
    });
    if (!res.ok) {
      console.error("[srd-report] GitHub refused the issue", res.status, await res.text());
      return null;
    }
    return ((await res.json()) as { number: number }).number;
  } catch (e) {
    console.error("[srd-report] issue request failed", e);
    return null;
  }
}
