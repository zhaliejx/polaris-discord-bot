import {
  Client, EmbedBuilder, GatewayIntentBits, Partials, PermissionFlagsBits
} from "discord.js";
import { PrismaClient } from "@prisma/client";
import pino from "pino";
import { config } from "./config.js";
import { getJavaStatus } from "./services/minecraft.js";
import { askPolarisAI } from "./services/ai.js";
import { handleAutomod, handleModeration } from "./services/moderation.js";
import { closeTicket, createTicket } from "./services/tickets.js";
import { createMusic, handleMusic } from "./services/music.js";

export const logger = pino({ level: config.LOG_LEVEL });
export const prisma = new PrismaClient();

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [Partials.Channel, Partials.Message, Partials.User]
});
const music = createMusic(client);

client.once("ready", (readyClient) => {
  logger.info({ tag: readyClient.user.tag }, "Polaris SMP bot is online");
  readyClient.user.setActivity("Polaris SMP", { type: 3 });
});
client.on("messageCreate", (message) => {
  void handleAutomod(message).catch((error) => logger.error({ error }, "Automod handler failed"));
});

client.on("interactionCreate", async (interaction) => {
  try {
    if (interaction.isButton() && interaction.customId === "ticket:close") { await closeTicket(interaction); return; }
    if (!interaction.isChatInputCommand()) return;
    const command = interaction.commandName;

    if (["play", "skip", "stop", "pause", "resume", "volume"].includes(command)) {
      await handleMusic(interaction, music); return;
    }
    if (command === "ping") {
      await interaction.reply({ content: `Pong. Gateway latency: ${client.ws.ping}ms.`, ephemeral: true }); return;
    }
    if (command === "server") {
      await interaction.deferReply();
      const result = await getJavaStatus();
      if (!result.online) { await interaction.editReply(`Polaris SMP status unavailable: ${result.error}`); return; }
      const embed = new EmbedBuilder().setColor(0x8fc9ff).setTitle("Polaris SMP — Java Edition")
        .setDescription(result.motd || "Welcome to Polaris SMP.")
        .addFields(
          { name: "Players", value: `${result.playersOnline}/${result.playersMax}`, inline: true },
          { name: "Version", value: result.version, inline: true },
          { name: "Status", value: "Online", inline: true }
        ).setFooter({ text: "Polaris SMP" }).setTimestamp();
      await interaction.editReply({ embeds: [embed] }); return;
    }
    if (command === "help") {
      await interaction.reply({
        content: [
          "**Polaris SMP Bot**",
          "`/server` — Minecraft Java status.",
          "`/ticket` — Open private support.",
          "`/ai` — Ask the NVIDIA-powered assistant.",
          "`/play`, `/skip`, `/pause`, `/resume`, `/stop`, `/volume` — Music controls.",
          "`/warn`, `/kick`, `/ban`, `/unban`, `/timeout` — Moderation tools.",
          "`/setlogs`, `/setticketcategory`, `/aisettings` — Server configuration."
        ].join("\n"), ephemeral: true
      }); return;
    }
    if (command === "ai") {
      await interaction.deferReply();
      if (!interaction.guildId) { await interaction.editReply("Use this command in a server."); return; }
      const answer = await askPolarisAI(interaction.options.getString("prompt", true), interaction.guildId, interaction.user.id);
      await interaction.editReply(answer.slice(0, 1900)); return;
    }
    if (command === "ticket") { await createTicket(interaction); return; }
    if (["warn", "kick", "ban", "unban", "timeout"].includes(command)) {
      if (!interaction.memberPermissions?.has(
        command === "kick" ? PermissionFlagsBits.KickMembers :
        command === "ban" || command === "unban" ? PermissionFlagsBits.BanMembers :
        PermissionFlagsBits.ModerateMembers
      )) { await interaction.reply({ content: "You do not have permission to use this command.", ephemeral: true }); return; }
      await handleModeration(interaction); return;
    }
    if (["setlogs", "setticketcategory", "aisettings", "automod"].includes(command)) {
      if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "Manage Server permission is required.", ephemeral: true }); return;
      }
      await prisma.guildConfig.upsert({ where: { id: interaction.guildId }, create: { id: interaction.guildId }, update: {} });
      if (command === "setlogs") {
        const channel = interaction.options.getChannel("channel", true);
        await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: { logChannelId: channel.id } });
        await interaction.reply({ content: `Moderation logs will be sent to <#${channel.id}>.`, ephemeral: true });
      } else if (command === "setticketcategory") {
        const category = interaction.options.getChannel("category", true);
        await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: { ticketCategoryId: category.id } });
        await interaction.reply({ content: `New tickets will be created in **${category.name}**.`, ephemeral: true });
      } else if (command === "aisettings") {
        const enabled = interaction.options.getBoolean("enabled", true);
        const prompt = interaction.options.getString("system_prompt");
        await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: { aiEnabled: enabled, ...(prompt ? { aiSystemPrompt: prompt } : {}) } });
        await interaction.reply({ content: `AI assistant ${enabled ? "enabled" : "disabled"}.${prompt ? " Custom system prompt saved." : ""}`, ephemeral: true });
      } else {
        const enabled = interaction.options.getBoolean("enabled", true);
        const blockInvites = interaction.options.getBoolean("block_invites");
        const mentionLimit = interaction.options.getInteger("mention_limit");
        await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: {
          automodEnabled: enabled,
          ...(blockInvites === null ? {} : { automodBlockInvites: blockInvites }),
          ...(mentionLimit === null ? {} : { automodMentionLimit: mentionLimit })
        } });
        await interaction.reply({ content: `Automod ${enabled ? "enabled" : "disabled"}.${blockInvites === null ? "" : ` Invite filter ${blockInvites ? "on" : "off"}.`}${mentionLimit === null ? "" : ` Mention threshold: ${mentionLimit}.`}`, ephemeral: true });
      }
    }
  } catch (error) {
    logger.error({ error }, "Interaction handler failed");
    const message = "That action could not be completed. Check bot permissions and configuration.";
    if (interaction.isRepliable()) {
      if (interaction.deferred || interaction.replied) await interaction.followUp({ content: message, ephemeral: true }).catch(() => undefined);
      else await interaction.reply({ content: message, ephemeral: true }).catch(() => undefined);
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
