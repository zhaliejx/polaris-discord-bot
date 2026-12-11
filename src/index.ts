import { Client, EmbedBuilder, GatewayIntentBits, Partials } from "discord.js";
import { PrismaClient } from "@prisma/client";
import pino from "pino";
import { config } from "./config.js";
import { getJavaStatus } from "./services/minecraft.js";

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

client.on("interactionCreate", async (interaction) => {
  if (!interaction.isChatInputCommand()) return;

  try {
    if (interaction.commandName === "ping") {
      await interaction.reply({
        content: `Pong. Gateway latency: ${client.ws.ping}ms.`,
        ephemeral: true
      });
      return;
    }

    if (interaction.commandName === "server") {
      await interaction.deferReply();
      const result = await getJavaStatus();

      if (!result.online) {
        await interaction.editReply(`Polaris SMP status unavailable: ${result.error}`);
        return;
      }

      const embed = new EmbedBuilder()
        .setColor(0x8fc9ff)
        .setTitle("Polaris SMP — Java Edition")
        .setDescription(result.motd || "Welcome to Polaris SMP.")
        .addFields(
          { name: "Players", value: `${result.playersOnline}/${result.playersMax}`, inline: true },
          { name: "Version", value: result.version, inline: true },
          { name: "Status", value: "Online", inline: true }
        )
        .setFooter({ text: "Polaris SMP" })
        .setTimestamp();

      await interaction.editReply({ embeds: [embed] });
      return;
    }

    if (interaction.commandName === "help") {
      await interaction.reply({
        content: [
          "**Polaris SMP Bot**",
          "`/ping` — Check bot latency.",
          "`/server` — Check Minecraft Java server status.",
          "`/help` — Show this command list."
        ].join("\n"),
        ephemeral: true
      });
    }
  } catch (error) {
    logger.error({ error, command: interaction.commandName }, "Command failed");
    const message = "That command could not be completed. Please try again.";
    if (interaction.deferred || interaction.replied) {
      await interaction.followUp({ content: message, ephemeral: true }).catch(() => undefined);
    } else {
      await interaction.reply({ content: message, ephemeral: true }).catch(() => undefined);
    }
  }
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
