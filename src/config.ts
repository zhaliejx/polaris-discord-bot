import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  DISCORD_TOKEN: z.string().min(1),
  DISCORD_CLIENT_ID: z.string().min(1),
  DISCORD_GUILD_ID: z.string().optional(),
  OWNER_ID: z.string().regex(/^\d{17,20}$/, "OWNER_ID must be a Discord user ID").optional(),
  PREFIX: z.string().min(1).max(5).default("$"),
  APP_EMOJI_MAX: z.coerce.number().int().min(0).max(1500).default(1500),
  DATABASE_URL: z.string().url(),
  LAVALINK_NAME: z.string().default("primary"),
  LAVALINK_HOST: z.string().default("localhost"),
  LAVALINK_PORT: z.coerce.number().int().positive().default(2333),
  LAVALINK_PASSWORD: z.string().default("change-me"),
  LAVALINK_SECURE: z.string().default("false"),
  MUSIC_SEARCH_PREFIX: z.string().regex(/^[a-z0-9_]+$/i).default("scsearch"),
  NVIDIA_API_KEY: z.string().optional(),
  AI_BASE_URL: z.string().url().default("https://integrate.api.nvidia.com/v1"),
  NVIDIA_MODEL: z.string().default("meta/llama-3.3-70b-instruct"),
  AI_SYSTEM_PROMPT: z.string().default("You are the official Continue Discord assistant."),
  TAVILY_API_KEY: z.string().optional(),
  MINECRAFT_JAVA_HOST: z.string().optional(),
  MINECRAFT_JAVA_PORT: z.coerce.number().int().positive().default(25565),
  STATUS_POLL_INTERVAL_SECONDS: z.coerce.number().int().positive().default(60),
  DASHBOARD_CLIENT_SECRET: z.string().optional(),
  DASHBOARD_REDIRECT_URI: z.string().url().optional(),
  DASHBOARD_PORT: z.coerce.number().int().positive().default(3000),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  LOG_LEVEL: z.string().default("info")
});

export const config = schema.parse(process.env);
