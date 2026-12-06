/**
 * Stepping stones (/steps) signs in with GitHub's device flow. GitHub's device
 * endpoints don't allow calls from a browser, so these two routes pass them on.
 * The client ID is public by design; the device flow needs no client secret.
 */
// From the "Stepping stones" OAuth app in the acerva-au org settings (Device Flow enabled).
export const CLIENT_ID = process.env.STEPS_GITHUB_CLIENT_ID ?? "Ov23liwaho0lbNWvIVD4";

export async function github(path: string, params: Record<string, string>) {
  const r = await fetch(`https://github.com/login/${path}`, {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({ client_id: CLIENT_ID, ...params }),
    cache: "no-store",
  });
  return Response.json(await r.json().catch(() => ({ error: "bad_response" })), {
    status: r.ok ? 200 : 502,
    headers: { "Cache-Control": "no-store" },
  });
}
