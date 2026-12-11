# Polaris SMP Discord Bot

A modular Discord bot for Polaris SMP built with TypeScript, discord.js, PostgreSQL, Prisma, and Lavalink.

## Included modules

- **Minecraft:** Java and Bedrock Edition status with online player count, version, and MOTD (via mcstatus.io).
- **Moderation:** warn, warnings, kick, ban, unban, timeout, purge, lock, unlock, and slowmode.
- **Automod:** Discord invite filtering, mass-mention and mention-spam detection, repeated-character and repeated-message spam detection, configurable thresholds, and moderation logs.
- **Tickets:** private support channels, staff-role access, category placement, and close workflow.
- **Community:** configurable welcome messages and a suggestions board with staff approve/decline buttons.
- **AI:** NVIDIA NIM chat completion with a per-server system prompt and optional Tavily web search.
- **Music:** Lavalink playback, SoundCloud search/URLs, queue, skip, pause, resume, stop, and volume.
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

Invite the application with the OAuth2 scopes `bot` and `applications.commands`. Enable the **Server Members Intent** and **Message Content Intent** in the Discord Developer Portal. Grant the bot View Channels, Send Messages, Embed Links, Read Message History, Manage Channels, Manage Messages, Moderate Members, Kick Members, Ban Members, Connect, and Speak as needed. Position its role above the members it should moderate.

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

## Local development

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

## Current scope

The foundation and first functional modules are implemented. Giveaways, economy, leveling, reaction roles, scheduled announcements, ticket transcripts, and a persistent web dashboard are not included yet.
