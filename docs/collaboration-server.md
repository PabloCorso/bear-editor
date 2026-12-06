# Experimental Cloudflare collaboration

This is an alternative to PR #41, not a migration of the Netlify frontend. It
uses `y-partyserver` (Yjs protocol, awareness and reconnecting WebSocket provider)
and PartyServer on one SQLite-backed Durable Object per invitation. The existing
editor document and feature flag are unchanged. No accounts, external database,
TURN or permanent level storage are required.

## Local development

Use Node 24.22 or later in the Node 24 release line (see the server package's
engine range). Install the two independent packages:

```sh
npm ci
npm --prefix collaboration-server ci
npm --prefix collaboration-server run dev -- --host 127.0.0.1 --port 8787
```

In another terminal, run `npm run dev` and open the editor with
`?multiplayer=1`. The development default is `http://localhost:8787`.
Set `VITE_COLLABORATION_URL` in your root `.env` to override it. The production
frontend requires an HTTPS endpoint. The browser connects directly over WSS;
Netlify does not proxy WebSockets or require a backend change.

## One-time Cloudflare setup

1. Create/sign into a Cloudflare account on the Workers Free plan. Enable a
   `workers.dev` subdomain if prompted.
2. `NETLIFY_SITE` in `collaboration-server/cloudflare.config.ts` is set to
   `bear-editor`, the existing Netlify site's slug. The Worker accepts this
   site's deploy previews, localhost and beareditor.com.
3. From `collaboration-server`, run `npx cf auth login`, then `npm run deploy`.
   The config declares the SQLite-backed room namespace and connection rate
   limiter; no manually created database or custom domain is needed.
4. Copy the deployed HTTPS `workers.dev` URL and check `/health`. In Netlify,
   add `VITE_COLLABORATION_URL` with this URL, scoped to Deploy Previews. Rebuild
   this PR preview. Open it with `?multiplayer=1`, share a level and send the
   invitation to the other browser. Do not enable the flag globally yet.

The existing WebRTC PR does not use this environment variable. For PR #65,
the Worker has been deployed on Workers Free at
`https://bear-editor-collaboration.pabcorso-1bf.workers.dev` and its `/health`
endpoint has returned `OK`. The Netlify environment variable is configured;
use the [multiplayer deploy preview](https://deploy-preview-65--bear-editor.netlify.app/?multiplayer=1).

## Limits and privacy

- Sessions are in memory and may disappear after the last participant leaves,
  a Worker restart, or eviction. A connected client can re-sync its local Yjs
  state on reconnect. Export important levels; invitation URLs are not backups.
- The room ID uses both random UUIDs from the existing invitation. Anyone with
  the link can edit; TLS protects transport, but the server can read the level.
  This is not end-to-end encryption. Avoid logging or sharing room URLs publicly.
- Origin allowlist, 60 connection attempts/minute/IP (edge-local), eight
  connections/room, 8 MiB/frame and 500 frames or 16 MiB/10 seconds/connection
  provide baseline abuse protection. These are not comprehensive DDoS defenses
  or authorization against malicious room members.
- SQLite backing is required on Workers Free, but level updates never write to
  storage. The Yjs document stays in memory, so socket hibernation is disabled.
  Review [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
  before wider release: active room duration counts against the free allowance
  even for idle clients. Free quotas can be exhausted; remain on Free to avoid
  automatic paid usage. Leave rooms when done. No permanence is promised.

## Verification

Run `npm run validate` at the root and `npm --prefix collaboration-server run
typecheck`, `npm --prefix collaboration-server test`, and `npm --prefix
collaboration-server run build` for the Worker.

Verified locally on 2026-12-06:

- Root validation (ESLint, TypeScript, 14 tests) and Netlify production build passed.
- Worker typecheck, build, and two runtime tests passed. The tests use actual
  WebSocket upgrades with separate Yjs documents, verify edits in both directions,
  simultaneous updates, separate room isolation, and reconnect catch-up. They
  also test health and rejected requests.
- Two independent Chromium browser contexts connected via the local Worker with
  BroadcastChannel disabled. Share/join, bidirectional level title changes,
  offline status, automatic reconnection and catching up with an edit made while
  offline passed. Both contexts used the real editor UI.
- Netlify's PR #65 deploy preview build succeeded before the Worker was
  configured. A new build is required to include the endpoint.

Browser-to-browser synchronization on the deployed Netlify preview and mobile
Safari remains a release gate, including presence, simultaneous geometry edits,
offline editing pause, automatic reconnect, and Continue solo/export.

References: [PartyServer](https://github.com/cloudflare/partyserver),
[y-partyserver](https://www.npmjs.com/package/y-partyserver).
