# Polaris SMP Discord Bot

A modular Discord bot for Polaris SMP, built with TypeScript, discord.js, PostgreSQL, and Lavalink.

## Stack

- Node.js 22+
- TypeScript and discord.js
- PostgreSQL with Prisma
- Lavalink v4 for audio
- NVIDIA NIM through its OpenAI-compatible API
- Optional Tavily web search
- Docker Compose for deployment

## Quick start

1. Copy `.env.example` to `.env` and fill in the Discord application credentials.
2. Set `POSTGRES_PASSWORD` and `LAVALINK_PASSWORD` in the environment (use strong unique values).
3. Set `DATABASE_URL` to match the PostgreSQL credentials.
4. Run `docker compose up -d --build`.
5. Deploy slash commands with `npm install && npm run commands:deploy`.

For local development, run PostgreSQL and Lavalink, then use `npm run db:dev`, `npm run dev`, and `npm run commands:deploy`.

## Security

Never commit `.env`, Discord tokens, API keys, or database passwords. Use GitHub Actions secrets or your hosting provider's secret manager for deployments.

## Status

The repository currently contains the runtime foundation, database schema, Docker services, and CI. Feature modules (moderation, automod, tickets, Minecraft status, music controls, and AI) are being implemented incrementally.
