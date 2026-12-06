@AGENTS.md

## Contact Form Setup (Supabase)

The contact form saves submissions to Supabase. To enable:

1. Create Supabase project at https://supabase.com
2. Create `contact_form_submissions` table with columns:
   - `id` (UUID, primary key, auto-generated)
   - `first_name` (text)
   - `last_name` (text)
   - `email` (text)
   - `phone` (text, nullable)
   - `company` (text, nullable)
   - `message` (text)
   - `created_at` (timestamptz, default: now())
3. Get credentials from Project Settings > API:
   - Project URL → `NEXT_PUBLIC_SUPABASE_URL` in `.env.local`
   - Service Role Key → `SUPABASE_SERVICE_ROLE_KEY` in `.env.local`

## SRD bug reports

The game (Slightly Random Dungeons) sends player bug reports here, so no separate project is needed.
Its `relayUrl` is `https://acerva.com.au/srd`. Code: `src/lib/srd-report.ts`.

- `POST /srd/api/report` opens an issue labelled `player-report` in the private reports repo. A screenshot,
  if sent, is committed under `screenshots/<yyyy-mm>/` through the Contents API and linked in the issue.
  Five reports an hour per IP (in memory, per instance). With no token it answers 503 and the game keeps
  the report locally.
- `GET /srd/api/config` returns `{communityUrl}` for the game's Community button.

Environment variables (server-only):

| Name | |
|---|---|
| `SRD_REPORTS_TOKEN` | required. Fine-grained token on the reports repo only: Issues read/write, Contents read/write |
| `SRD_REPORTS_REPO` | default `acerva-au/SRD-reports` |
| `SRD_COMMUNITY_URL` | optional; unset gives `null` |

Redeploy after changing a variable.
