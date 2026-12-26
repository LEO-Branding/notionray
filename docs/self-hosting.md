# Self-hosting with Docker Compose

English | [Tiếng Việt](self-hosting.vi.md)

Run NotionRay on your own machine with one command: PostgreSQL, the sync/API server and a static web server, wired together by `docker-compose.yml`.

## What you get

- Three services: `db` (PostgreSQL 16), `server` (the sync and API server) and `web` (Caddy serving the built app and proxying `/api`, `/sync` and `/p/` to `server`).
- One volume, `db-data`, holding all data.
- Only `web` publishes a port. `server` and `db` are reachable only inside the Compose network.
- Dubbing and plugins are off: they need `VITE_*` build flags (see [plugins.md](plugins.md)), which this stack does not set.

## Requirements

Docker Engine with Compose v2, on amd64 or arm64. Building from source is optional and runs the whole frontend build; if it is killed (exit 137), give Docker more memory.

## Start

```bash
docker compose up -d
```

This pulls `ghcr.io/leo-branding/notionray-server` and `ghcr.io/leo-branding/notionray-web`. To build them from your checkout instead:

```bash
GIT_SHA=$(git rev-parse HEAD) docker compose up -d --build
```

Without `GIT_SHA`, `version.json` of a build from source reports `000000000000`. Open `http://localhost:8080`, then create the first API key (it is printed once):

```bash
docker compose exec server node server/dist/cli/taoKey.js --user <id> --admin
```

`<id>` may contain letters, digits, `.`, `_` and `-`, up to 64 characters. Paste the key into the Sync section of the sidebar.

## Configuration

Put settings in a `.env` file next to `docker-compose.yml`; Compose reads it automatically.

| Variable | Default | Meaning |
| --- | --- | --- |
| `POSTGRES_PASSWORD` | `change-me` | Database password. Change it before the first run: PostgreSQL sets the password only while the volume is empty. |
| `NOTIONRAY_PORT` | `8080` | Port published by `web`. Also accepts `127.0.0.1:8080` to listen on loopback only. |
| `BASE_URL` | `http://localhost:8080` | Public address of the app, used for share links and Open Graph tags. Change it with the port or domain. |
| `NOTIONRAY_LANG` | empty | Language of server messages. |
| `LLM_API_KEY`, `LLM_PROVIDER`, `LLM_MODEL` | empty | AI features in the editor. |
| `TELEGRAM_BOT_TOKEN` | empty | Telegram notifications. |
| `NOTIONRAY_VERSION` | `latest` | Image tag to run, for example `0.1.2`. Set it to pin a release. |
| `GIT_SHA` | `000000000000` | Commit reported by `version.json` when you build from source. |

Other server variables ([`server/.env.example`](../server/.env.example)) go in a `docker-compose.override.yml` under `services.server.environment`. `BIND_HOST` is already `0.0.0.0` inside the image so `web` can reach `server`; leave it.

## HTTPS and a domain

The stack speaks plain HTTP. Put your own reverse proxy in front of the `web` port to terminate TLS, for example Caddy on the host:

```
notes.example.com {
	reverse_proxy 127.0.0.1:8080
}
```

Then set `BASE_URL=https://notes.example.com` and `NOTIONRAY_PORT=127.0.0.1:8080` in `.env`. A port published by Docker bypasses host firewalls such as UFW, so bind it to loopback when the TLS proxy runs on the same machine. The proxy must pass WebSocket upgrades on `/sync`.

Rate limiting of anonymous routes counts requests per client address. Behind a TLS proxy every request arrives from the proxy, so without further setup all visitors share one rate-limit bucket. When EVERY request goes through that proxy, add this to the global options block at the top of `docker/Caddyfile`, so the real client address is read from the proxy's `X-Forwarded-For`:

```
servers {
	trusted_proxies static private_ranges
	trusted_proxies_strict
}
```

`trusted_proxies_strict` makes Caddy take the right-most address of `X-Forwarded-For`: without it Caddy takes the left-most, and nginx, Traefik or HAProxy append to a value the visitor sent themselves, so the visitor could pick their own rate-limit bucket.

Do not set it when the web port is open directly to the Internet: visitors could then choose their own address.

On Docker Desktop (Windows or macOS) and rootless Docker, a published port does not keep the source address, so all visitors share one rate-limit bucket.

After editing `.env`, run `docker compose up -d` again: Compose reads it only when it creates a container, so `docker compose restart` ignores the change. `docker/Caddyfile` is copied into the image, so an edited one takes effect only in a build from source: use the build command from [Start](#start), for later upgrades too, because `docker compose pull` brings back the published image without your edit.

## Data, backup and upgrades

- `docker compose down` keeps your data; `docker compose down -v` deletes the volume.
- Back up: `docker compose exec -T db pg_dump -U notionray notionray > notionray.sql`
- Restore into a fresh volume: run `docker compose up -d db` first (before the server creates the schema), then `docker compose exec -T db psql -U notionray notionray < notionray.sql`, then `docker compose up -d`.
- Upgrade: `git pull`, then `docker compose pull && docker compose up -d` (or the build command above if you build from source). With `NOTIONRAY_VERSION` set, change it first. The schema is created and updated when the server starts.

## Troubleshooting

- `curl http://localhost:8080/api/health` reports `status`, `db`, `shell` and `agent`.
- `docker compose logs server` shows why the server does not start.
- Never add `ports:` to `server` or `db`: `db` has the default password `change-me`, and the server trusts the proxy in front of it for the client address, so only `web` may reach it.
