# Cloudflare collaboration

Netlify hosts the editor. Collaboration uses `y-partyserver` (Yjs protocol,
awareness and reconnecting WebSocket provider) and PartyServer on one
SQLite-backed Durable Object per room.

## Local development

Use a Node version supported by the [server package](../collaboration-server/package.json).
Its supported ranges start at 22.23.0, 24.22.0, and 26.12.0 in their respective
release lines. Install both packages once, then start local multiplayer from
the repository root.

```sh
npm ci
npm --prefix collaboration-server ci
npm run dev
```

Open the **Local** editor URL printed in the terminal and choose
**Collaborate**. The Worker runs at `http://127.0.0.1:8787` and prints
warnings and errors. Press Ctrl+C to stop both. To test with two tabs, open a
room and use its invite link in the second tab.

To see the full Worker logs in their own terminal, run
`npm run dev:collab` in one terminal and `npm run dev:editor` in another.
Set `VITE_COLLABORATION_URL` in `.env` to use a Worker at a different
address. The production frontend requires an HTTPS endpoint. The browser
initializes named rooms over HTTPS and connects directly to the Worker over WSS.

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
   this PR preview. Open the preview, choose **Collaborate** to share a level,
   and open the invitation in the other browser.

The existing WebRTC PR does not use this environment variable. For PR #65,
the Worker has been deployed on Workers Free at
`https://bear-editor-collaboration.pabcorso-1bf.workers.dev` and its `/health`
endpoint has returned `OK`. The Netlify environment variable is configured;
use the [multiplayer deploy preview](https://deploy-preview-65--bear-editor.netlify.app/).

## Limits and privacy

- An invite such as `/room/pab` joins the room automatically, prompting when
  it requires a password. To enter a name manually, choose **Collaborate**,
  enter the room name, and choose **Open room**. This joins an existing room
  or starts a new one with the current level. Names are case-insensitive, with
  1–32 ASCII letters, numbers or hyphens (starting with a letter or number).
  Bear assigns player numbers in join order (Player 1, Player 2, and so on).
  Tabs in the same browser profile share a player number and nickname, with
  separate cursors. Use the avatar stack to change your nickname or avatar. The room selects the initial level
  atomically, so simultaneous opens never merge two starting levels. If the
  current level has unsaved changes, joining a room asks before discarding them.
- Named rooms are unlisted and public by default: anyone who knows or guesses
  the name can join and edit. The creator can lock or unlock the room, change
  its password, remove participants, or end the session. Passwords are salted
  and hashed in room storage and never included in invitation links. The
  browser remembers an opaque room credential for reconnects and refreshes.
  Existing authorized participants retain access when locked. Removal revokes
  that credential; it is not an account ban, so lock the room to prevent
  strangers from rejoining with a new browser identity.
  The name can be reused after expiry or explicit ending. Each incarnation has
  a server-generated connection generation so stale clients cannot reconnect
  into a newly created room under the same name.

- Rooms hibernate while idle, keeping WebSockets open. The Yjs document is
  restored from the room's built-in SQLite storage after eviction or restart;
  presence is restored from WebSocket attachments. Updates are saved before
  broadcast and periodically compacted into a snapshot. No D1 database is used.
- The packaged desktop app runs local editing. Open a room link in the web
  editor to collaborate.
- Leaving a room does not end it. Once its last participant disconnects, an
  alarm deletes its state after 7 days. Rejoining before the deadline cancels
  the alarm. The next empty period starts a new 7-day countdown.
- Undo and Redo apply one of your own edits at a time. The room skips the edit
  if the affected values have changed or match more than one object. A skipped
  edit is removed from that history direction. Unrelated peer edits stay in the
  shared level.
- **End room** closes the session for everyone and deletes its saved document
  immediately. Only the named room creator can end it; the confirmation explains this.
  Legacy invitation rooms retain a temporary 24-hour marker; named rooms use
  the connection generation to prevent automatic reconnect into a new session.
  Local editor copies remain available for export.
  Export important levels; invitation URLs are not backups.
- Old random UUID invitation links continue to work. TLS protects transport,
  but the server can read the level.
  This is not end-to-end encryption. Avoid logging or sharing room URLs publicly.
- Origin allowlist, 60 connection attempts/minute/IP (edge-local), eight
  connections/room, 8 MiB/frame and 500 frames or 16 MiB/10 seconds/connection
  provide baseline abuse protection. These are not comprehensive DDoS defenses
  or authorization against malicious room members.
- The editor waits for the room to save each shared edit before accepting
  another one. If the connection drops before confirmation, the editor shows
  the last confirmed level and tries to reconnect. If the server cannot save
  the edit, choose **Reconnect to room** to retry. A retry checks whether the
  room already saved the edit. If the room changed in the meantime, make the
  edit again on the updated level.
- Idle clients no longer send periodic Yjs resyncs or unchanged presence.
  A lightweight ping/pong uses Cloudflare's WebSocket auto-response without
  waking the room. The standard Yjs sync handshake runs on reconnect; edits and
  actual presence changes wake rooms. SQLite writes and active room duration
  still count against the free allowance. Review [Durable Objects pricing](https://developers.cloudflare.com/durable-objects/platform/pricing/)
  before wider release; Free quotas can be exhausted. No permanence is promised.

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

The runtime suite also forces Durable Object eviction with live sockets, checks
document and presence recovery, heartbeat responses, simultaneous editing after
hibernation, empty-room reconnect and alarm cancellation, and runs the scheduled
expiration alarm without waiting 7 days. It checks explicit ending closes
all sockets and removes the stored document.

References: [PartyServer](https://github.com/cloudflare/partyserver),
[y-partyserver](https://www.npmjs.com/package/y-partyserver).
