import { Client, GatewayIntentBits, Partials } from "discord.js";
import { PrismaClient } from "@prisma/client";
import pino from "pino";
import { config } from "./config.js";

export const logger = pino({ level: config.LOG_LEVEL });
export const prisma = new PrismaClient();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [Partials.Channel, Partials.Message, Partials.User]
});

client.once("ready", (readyClient) => {
  logger.info({ tag: readyClient.user.tag }, "Polaris SMP bot is online");
  readyClient.user.setActivity("Polaris SMP", { type: 3 });
});

client.on("error", (error) => logger.error({ error }, "Discord client error"));

async function shutdown(signal: string): Promise<void> {
  logger.info({ signal }, "Shutting down");
  client.destroy();
  await prisma.$disconnect();
  process.exit(0);
}

process.once("SIGINT", () => void shutdown("SIGINT"));
process.once("SIGTERM", () => void shutdown("SIGTERM"));

await prisma.$connect();
await client.login(config.DISCORD_TOKEN);
