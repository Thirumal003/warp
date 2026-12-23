# Warp

A lightweight, self-hosted chat application for small groups. Run it on one machine and anyone on your network can join in a browser — no accounts, no external services, no database server.

Built with React 19, TypeScript, Tailwind CSS, Express, Socket.IO and Node's built-in SQLite (`node:sqlite`).

## Features

- **Channels and DMs** — create rooms, message individuals, edit/delete messages, reactions
- **Real-time** — live updates via Socket.IO, typing/presence, notifications and sounds
- **Rich messages** — Markdown, code blocks with syntax highlighting (highlight.js), code snippet cards, emoji and GIF picker
- **File sharing** — drag-and-drop attachments up to 25 MB
- **Voice, video & screen share** — local peer-to-peer WebRTC calls in channels and DMs with mute, camera toggle, screen-share spotlight, incoming DM call alerts, Teams-style **Add people** mid-call invites (without exposing private DM history), and a dockable call bar
- **Access control** — optional server passcode, host recovery key, admin panel (users, rooms, message purge), kick/unkick, host transfer
- **AI members** — connect local Ollama or OpenAI-compatible servers (llama.cpp, LM Studio, vLLM) as chat members; ping them with `@Name` in any channel or message them directly (host configures in the admin panel)
- **Zero-config storage** — everything in a single `data/chat.sqlite` file plus `data/uploads/`

## Requirements

- Node.js 22.5+ (for the built-in `node:sqlite` module)

## Getting started

```bash
npm install

# development (Tailwind watch + esbuild watch + server restart on change)
npm run dev

# production
npm run host
```

Then open http://localhost:3000. The server also prints a LAN URL you can share with anyone on the same Wi-Fi/network.

### Server options

You can set the passcode and host recovery key at startup:

```bash
npm start -- --passcode=letmein --host-secret=supersecret
```

```bash
# build and start with auto-generated local HTTPS (for LAN audio/video/screen share)
npm run host:https
```

- `PORT` environment variable overrides the default port (3000)
- `--https` (or `HTTPS=true`) enables local HTTPS with an auto-generated self-signed cert in `data/tls/` (required by browsers for mic, camera, and screen share on LAN URLs)
- `--tls-cert=<path>` / `--tls-key=<path>` (or `TLS_CERT` / `TLS_KEY`) uses your own certificate (e.g. from `mkcert` for zero browser warnings)
- `--passcode=<value>` (or `--passcode <value>`) requires the passcode to join
- `--host-secret=<value>` (or `--host-secret <value>`) sets the host recovery key

## Scripts

| Script | Description |
| --- | --- |
| `npm run dev` | Watch CSS, JS (esbuild) and server restarts concurrently |
| `npm run host` | Full build (`tsc --noEmit` + CSS + JS) and start the server |
| `npm run build` | Type-check and build CSS/JS into `dist/` |
| `npm start` | Start the server without rebuilding |
| `npm test` | Run the test suite (Node test runner, no extra deps) |

## Testing

Tests live next to the code they cover (`server/db.test.ts`, `src/utils/format.test.ts`) and use Node's built-in test runner. Database tests automatically run against a throwaway SQLite file in the OS temp directory — the server reads its data directory from the `DATA_DIR` environment variable (defaulting to `./data`), so tests never touch your real chat history or uploads.

## AI members

The host can attach local LLM servers as chat members: Admin panel → **AI Members** → add a bot with a name, provider (Ollama's `/api/chat` or any OpenAI-compatible `/v1/chat/completions` endpoint), base URL, and model. Bots appear in the member list and respond when pinged with `@Name` in a channel — or to every message in a direct message. Requests are proxied through the Warp server, so no CORS setup is needed and the model never needs to be exposed to browsers.

## Running with Docker

```bash
docker compose up -d
```

That builds the image, starts Warp on port 3000, and keeps all chat history and uploads in the `warp-data` volume. To pass server options, edit the commented `command:` line in `docker-compose.yml`, or run the image directly:

```bash
docker run -d -p 3000:3000 -v warp-data:/app/data thirumal003/warp
```

The image is a two-stage build: the frontend is compiled in a full Node image, then copied into a slim runtime image containing only production dependencies and the server.

## Project structure

```
server/          Express + Socket.IO server (index.ts), SQLite storage (db.ts)
src/             React app (App.tsx, components/, utils/)
scripts/         esbuild build script
dist/            Build output (gitignored)
data/            SQLite database and uploaded files (gitignored)
```

## License

Warp is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE) — you may use, modify, and share it for **noncommercial purposes only**. Commercial use requires a separate license from the copyright holder.

## Notes

- All data lives in `data/` — back up that folder to keep your chat history and uploads.
- `dist/` and `data/` are gitignored; node_modules must be installed locally.
