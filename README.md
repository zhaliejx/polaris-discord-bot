# Solara Discord Bot for Polaris SMP

Solara is a modular Discord bot for Polaris SMP built with TypeScript, discord.js, PostgreSQL, Prisma, and Lavalink.

## Included modules

- **Minecraft:** Java Edition-only live status with online player count, version, MOTD, latency, observed uptime, and a Components V2 Canvas status card (via mcstatus.io).
- **Moderation:** warn, warnings, kick, ban, unban, timeout, purge, lock, unlock, and slowmode.
- **Automod:** Discord invite filtering, mass-mention and mention-spam detection, repeated-character and repeated-message spam detection, configurable thresholds, and moderation logs.
- **Tickets:** private support channels, staff-role access, category placement, and close workflow.
- **Community:** Canvas-rendered welcome cards, a Components V2 suggestions board with staff approve/decline controls, and server community messaging.
- **AI:** NVIDIA NIM chat completion with a per-server system prompt and optional Tavily web search.
- **Music:** Lavalink playback, SoundCloud search/URLs, Canvas-rendered now-playing/queue cards using Discord Components V2, skip, pause, resume, stop, and volume.
- **Visual cards:** Canvas-generated welcome and level-up artwork, with Discord Components V2 layouts for rich message surfaces.
- **Operations:** PostgreSQL migrations, Docker Compose, structured logs, and GitHub Actions typecheck/build.

## Requirements

- Node.js 22+
- Discord application and bot token
- PostgreSQL 17 (or Docker Compose)
- Lavalink v4
- NVIDIA NIM API key for AI
- Tavily API key (optional web search)

## Configure

1. Copy `.env.example` to `.env`.
2. Fill in `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`. Set `DISCORD_GUILD_ID` during initial testing to deploy commands instantly to one server.
3. Set strong unique values for `POSTGRES_PASSWORD` and `LAVALINK_PASSWORD`.
4. Set `DATABASE_URL` to use the Compose service hostname `postgres` when running in Docker.
5. Add NVIDIA and Tavily keys if those features are required.
6. Add the correct Minecraft Java hostname and port. No server address is assumed.

Invite the application with the OAuth2 scopes `bot` and `applications.commands`. Enable the **Server Members Intent** and **Message Content Intent** in the Discord Developer Portal. Grant the bot View Channels, Send Messages, Embed Links, Read Message History, Manage Channels, Manage Messages, Manage Roles, Manage Server, View Audit Log, Moderate Members, Kick Members, Ban Members, Connect, and Speak as needed. Position its role above the members and roles it should moderate. The anti-nuke role quarantine requires Manage Roles and a bot role above the actor; the anti-raid verification lockdown requires Manage Server.

## Pterodactyl deployment

Install command: `npm install`

Startup command (runs Prisma generation and migrations, compiles TypeScript, deploys slash commands, then starts Solara):

```bash
npm run start:panel
```

Set the server's Node.js runtime to Node 22 or newer. Configure the variables from `.env.example` in the panel environment. The command expects PostgreSQL and (if music is enabled) a reachable Lavalink v4 node. Slash commands are redeployed on each start; use `npm run commands:deploy` manually if you prefer to deploy them separately.

## Docker deployment

```bash
cp .env.example .env
# Edit .env with real credentials and a strong POSTGRES_PASSWORD.
docker compose up -d --build
# Register the Discord slash commands using the built runtime image:
docker compose run --rm bot npm run commands:deploy:built
```

Compose runs a one-shot `migrate` service before starting the bot. The bot runtime image does not include the Prisma CLI. Deploy slash commands from a machine with the same `.env`:

```bash
npm install
npx prisma generate
npm run commands:deploy
```

## Web dashboard\n\nThe dashboard is served by the bot on port `3000`. To enable it:\n\n1. In the Discord Developer Portal, open your application > OAuth2 and add the exact redirect URL, for example `https://control.your-domain.example/auth/callback`.\n2. Set `DASHBOARD_CLIENT_SECRET` to the OAuth2 client secret, `DASHBOARD_REDIRECT_URI` to that exact URL, and `DASHBOARD_PORT=3000` in `.env`.\n3. Publish port 3000 behind a TLS reverse proxy (Caddy, Nginx, or Traefik). Do not expose the dashboard directly to the public internet without HTTPS. In production, set `NODE_ENV=production` so the session cookie is marked Secure.\n4. Rebuild: `docker compose up -d --build`. Visit `https://control.your-domain.example`. Sign-in uses Discord OAuth; only servers where the signed-in user currently has Manage Server and the bot is installed are listed.\n\nThe dashboard provides per-server tabs for general routing, moderation logs, automod thresholds, anti-raid, anti-nuke, community channels, ticket routing, and AI assistant settings. OAuth sessions are in-memory and expire after one hour; a bot restart signs everyone out.\n\n## Local development

```bash
npm install
npx prisma generate
npm run db:dev
npm run commands:deploy
npm run dev
```

## Server setup commands

Each configurable area has its own setup command and dedicated panel:

- `/ticket-setup-panel` — Choose the ticket category and support staff role. Publish the public entry panel with `/ticket-panel channel`.
- `/j2c-setup` — Configure the join-to-create voice trigger and destination category.
- `/welcome-setup` — Choose the welcome-message channel.
- `/suggestions-setup` — Choose the suggestions channel.
- `/logs-setup` — Choose the moderation and automod log channel.
- `/automod-setup` — Toggle protection and invite filtering; optionally set mention thresholds and timeout duration.
- `/ai-setup [system_prompt]` — Toggle the assistant and optionally save custom instructions.
- `/safety-setup` — Toggle anti-raid and anti-nuke safeguards; use `/safety` for detailed thresholds.
- `/autopost-setup panel` — Open the recurring-post panel; use `add|list|remove` to manage posts.
- `/bumpreminder-setup` — Open the reminder panel; add a channel and interval to save changes.
- `/vanityrole-setup panel` — Open the vanity-role panel; use `set|reset` to manage the role.

Configuration panels require Manage Server permission. The join-to-create panel also requires the bot to have Manage Channels and Move Members permissions.
## Security notes

Never commit `.env`, bot tokens, API keys, or database passwords. Use host secrets or GitHub Actions secrets. The bot only uses the SoundCloud source enabled in the supplied Lavalink configuration; add and review additional Lavalink source plugins separately if you want more providers.

## Command catalog

Solara registers **100 top-level slash commands** and supports **250 unique prefix command names** with the configurable `PREFIX` value (default `# Solara Discord Bot for Polaris SMP

Solara is a modular Discord bot for Polaris SMP built with TypeScript, discord.js, PostgreSQL, Prisma, and Lavalink.

## Included modules

- **Minecraft:** Java Edition-only live status with online player count, version, MOTD, latency, observed uptime, and a Components V2 Canvas status card (via mcstatus.io).
- **Moderation:** warn, warnings, kick, ban, unban, timeout, purge, lock, unlock, and slowmode.
- **Automod:** Discord invite filtering, mass-mention and mention-spam detection, repeated-character and repeated-message spam detection, configurable thresholds, and moderation logs.
- **Tickets:** private support channels, staff-role access, category placement, and close workflow.
- **Community:** Canvas-rendered welcome cards, a Components V2 suggestions board with staff approve/decline controls, and server community messaging.
- **AI:** NVIDIA NIM chat completion with a per-server system prompt and optional Tavily web search.
- **Music:** Lavalink playback, SoundCloud search/URLs, Canvas-rendered now-playing/queue cards using Discord Components V2, skip, pause, resume, stop, and volume.
- **Visual cards:** Canvas-generated welcome and level-up artwork, with Discord Components V2 layouts for rich message surfaces.
- **Operations:** PostgreSQL migrations, Docker Compose, structured logs, and GitHub Actions typecheck/build.

## Requirements

- Node.js 22+
- Discord application and bot token
- PostgreSQL 17 (or Docker Compose)
- Lavalink v4
- NVIDIA NIM API key for AI
- Tavily API key (optional web search)

## Configure

1. Copy `.env.example` to `.env`.
2. Fill in `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`. Set `DISCORD_GUILD_ID` during initial testing to deploy commands instantly to one server.
3. Set strong unique values for `POSTGRES_PASSWORD` and `LAVALINK_PASSWORD`.
4. Set `DATABASE_URL` to use the Compose service hostname `postgres` when running in Docker.
5. Add NVIDIA and Tavily keys if those features are required.
6. Add the correct Minecraft Java hostname and port. No server address is assumed.

Invite the application with the OAuth2 scopes `bot` and `applications.commands`. Enable the **Server Members Intent** and **Message Content Intent** in the Discord Developer Portal. Grant the bot View Channels, Send Messages, Embed Links, Read Message History, Manage Channels, Manage Messages, Manage Roles, Manage Server, View Audit Log, Moderate Members, Kick Members, Ban Members, Connect, and Speak as needed. Position its role above the members and roles it should moderate. The anti-nuke role quarantine requires Manage Roles and a bot role above the actor; the anti-raid verification lockdown requires Manage Server.

## Pterodactyl deployment

Install command: `npm install`

Startup command (runs Prisma generation and migrations, compiles TypeScript, deploys slash commands, then starts Solara):

```bash
npm run start:panel
```

Set the server's Node.js runtime to Node 22 or newer. Configure the variables from `.env.example` in the panel environment. The command expects PostgreSQL and (if music is enabled) a reachable Lavalink v4 node. Slash commands are redeployed on each start; use `npm run commands:deploy` manually if you prefer to deploy them separately.

## Docker deployment

```bash
cp .env.example .env
# Edit .env with real credentials and a strong POSTGRES_PASSWORD.
docker compose up -d --build
# Register the Discord slash commands using the built runtime image:
docker compose run --rm bot npm run commands:deploy:built
```

Compose runs a one-shot `migrate` service before starting the bot. The bot runtime image does not include the Prisma CLI. Deploy slash commands from a machine with the same `.env`:

```bash
npm install
npx prisma generate
npm run commands:deploy
```

## Web dashboard\n\nThe dashboard is served by the bot on port `3000`. To enable it:\n\n1. In the Discord Developer Portal, open your application > OAuth2 and add the exact redirect URL, for example `https://control.your-domain.example/auth/callback`.\n2. Set `DASHBOARD_CLIENT_SECRET` to the OAuth2 client secret, `DASHBOARD_REDIRECT_URI` to that exact URL, and `DASHBOARD_PORT=3000` in `.env`.\n3. Publish port 3000 behind a TLS reverse proxy (Caddy, Nginx, or Traefik). Do not expose the dashboard directly to the public internet without HTTPS. In production, set `NODE_ENV=production` so the session cookie is marked Secure.\n4. Rebuild: `docker compose up -d --build`. Visit `https://control.your-domain.example`. Sign-in uses Discord OAuth; only servers where the signed-in user currently has Manage Server and the bot is installed are listed.\n\nThe dashboard provides per-server tabs for general routing, moderation logs, automod thresholds, anti-raid, anti-nuke, community channels, ticket routing, and AI assistant settings. OAuth sessions are in-memory and expire after one hour; a bot restart signs everyone out.\n\n## Local development

```bash
npm install
npx prisma generate
npm run db:dev
npm run commands:deploy
npm run dev
```

## Server setup commands

- `/setlogs #channel`
- `/setwelcome #channel`
- `/setsuggestions #channel`
- `/setticketcategory category`
- `/setticketstaffrole @role`
- `/aisettings enabled system_prompt`
- `/automod enabled block_invites mention_limit timeout_seconds`

## Security notes

Never commit `.env`, bot tokens, API keys, or database passwords. Use host secrets or GitHub Actions secrets. The bot only uses the SoundCloud source enabled in the supplied Lavalink configuration; add and review additional Lavalink source plugins separately if you want more providers.

). Shared commands have both slash and prefix entry points; command equivalents are counted once in the prefix total. The slash deploy script validates the 100-command Discord limit and rejects duplicate names before deployment.

The catalog covers moderation and server safety, server/member/role/channel inspection, utilities and text analysis, economy and leveling, music playback, polls and community tools, AI, and owner controls. Prefix responses and slash replies are adapted to Discord Components V2. Some lightweight utilities (saved quotes, AFK state, and reminders) are process-memory features and reset when the bot restarts; economy, leveling, moderation cases, giveaways, and configuration use PostgreSQL.

## Current scope

The project includes the modules documented above, including Java-only Minecraft status monitoring, moderation, automod, ticket workflows, community suggestions and welcomes, economy, leveling, giveaways, reaction roles, AI, music, and the web dashboard.


## Extended community features

The bot also includes the following modules:

- **Economy:** `/balance`, `/daily`, `/work`, `/pay`, `/deposit`, `/withdraw`, and `/leaderboard`. Balances are stored as PostgreSQL `BIGINT` values.
- **Levels:** message XP with a per-member cooldown, level-up announcements, `/rank`, and `/levels`.
- **Giveaways:** `/giveaway` creates a timed reaction-entry giveaway. The scheduler finalizes active giveaways and randomly selects the configured number of winners.
- **Reaction roles:** `/reactionrole` binds a Unicode/custom emoji on an existing message to a server role. Adding and removing the reaction grants/removes the role.
- **Safety controls:** `/safety` toggles raid and anti-nuke guards. Raid protection raises the server verification level when the configured join burst is reached. Anti-nuke watches destructive audit-log events and attempts to timeout an actor after the configured threshold.
- **Ticket transcripts:** closing a ticket stores a text transcript in PostgreSQL and sends a `.txt` copy to the configured moderation log channel when available.

### Setup for the extended modules

1. Pull the latest `main` branch.
2. Rebuild and start the stack: `docker compose up -d --build`. The migration service applies the new Prisma migration before the bot starts.
3. Redeploy slash commands: `docker compose run --rm bot npm run commands:deploy:built`.
4. Configure the moderation log channel with `/setlogs` before closing tickets if you want transcript files delivered there.
5. Configure anti-raid/anti-nuke thresholds with `/safety`. Review Discord's audit log and bot permissions after any alert.

**Safety note:** automated anti-raid/anti-nuke responses are defense-in-depth, not a guarantee against a determined attacker. The bot needs the relevant Discord permissions and role hierarchy. Test these protections in a private server before relying on them in production. The anti-raid handler raises verification to High; restore your preferred verification level manually after investigating an alert.


## Hardened security protections

- **Anti-raid:** counts joins in a rolling database-backed window, stores join events, and uses a database cooldown so concurrent handlers or multiple bot instances do not repeatedly trigger lockdown. At threshold, it raises verification to Very High and alerts the configured log channel. It does not automatically restore the prior verification level; administrators must review and restore it after the incident.
- **Anti-nuke:** deduplicates audit-log events by Discord audit entry ID, tracks destructive actions per actor in a configurable rolling window, and applies a persistent trigger cooldown. Actions monitored include channel/role deletion and modification, webhook changes, bot additions, bans/kicks, member role changes, guild changes, and bulk message deletion. At threshold, it attempts to remove the actor's assignable roles containing dangerous permissions and apply a one-hour timeout. The server owner is exempt because Discord does not allow the bot to moderate the owner.
- The bot needs **View Audit Log**, **Manage Roles**, **Moderate Members**, and a role higher than the suspected actor's roles for full anti-nuke response. Missing permissions or a higher actor role prevent automatic quarantine; the incident is still logged when possible.
- These safeguards are defense-in-depth. They cannot reverse deleted channels/roles, prevent actions by the server owner, or guarantee protection when the bot is offline or lacks permissions. Keep Discord's own security controls and backups enabled.


## Shop and streamer notifications

- **Shop:** `/shop browse` displays 100 items over five pages. Members can buy items with wallet coins, inspect their persistent inventory, and consume coin pouches or XP tokens with `/shop use`. Other items are collectibles.
- **Streamer alerts:** `/notify add` supports public YouTube, TikTok, and Twitch profile URLs; `/notify list` shows subscription IDs; `/notify remove` removes one; `/notify channel` changes the alert channel for all subscriptions. Polling runs every 5 seconds.
- **Twitch:** set `TWITCH_CLIENT_ID` and `TWITCH_CLIENT_SECRET` for Helix live-status checks.
- **YouTube:** upload notifications use the public channel Atom feed. Use a channel URL in the form `youtube.com/channel/UC...` for the most reliable setup.
- **TikTok:** public profile HTML is polled for live-state and video changes. This is best-effort: TikTok may block automated requests or change its page markup, and notifications can be delayed or temporarily unavailable.
