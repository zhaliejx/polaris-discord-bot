import {
  ActivityType, Client, EmbedBuilder, GatewayIntentBits, Partials, PermissionFlagsBits, ChannelType, type TextChannel, type Message
} from "discord.js";
import { PrismaClient } from "@prisma/client";
import { logger } from "./services/logger.js";
import { syncApplicationEmojis } from "./services/emojis.js";
import { config } from "./config.js";
import { refreshMinecraftStatuses, type MinecraftStatus } from "./services/minecraft.js";
import { askPolarisAI } from "./services/ai.js";
import { handleAutomod, handleModeration } from "./services/moderation.js";
import { closeTicket, createTicket } from "./services/tickets.js";
import { createMusic, handleMusic, handleMusicButton } from "./services/music.js";
import { createSuggestion, handleSuggestionButton, postWelcome } from "./services/community.js";
import { awardMessageXp, finishGiveaways, guardAuditAction, guardMemberJoin, handleFeatureCommand, handleReactionRole } from "./services/features.js";
import { startDashboard } from "./dashboard.js";
import { enforceComponentsV2 } from "./services/components.js";

export { logger };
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
const serverStatusMessages = new Map<string, Message>();
let latestMinecraftStatuses: [MinecraftStatus, MinecraftStatus] | undefined;
let lastMinecraftCheckAt = 0;
let minecraftRefreshInFlight: Promise<void> | undefined;

function chunkAiResponse(content: string, maxLength = 1200): string[] {
  const chunks: string[] = [];
  let remaining = content.trim();

  while (remaining.length > maxLength) {
    let splitAt = remaining.lastIndexOf(String.fromCharCode(10) + String.fromCharCode(10), maxLength);
    if (splitAt < Math.floor(maxLength * 0.4)) splitAt = remaining.lastIndexOf(String.fromCharCode(10), maxLength);
    if (splitAt < Math.floor(maxLength * 0.4)) splitAt = remaining.lastIndexOf(" ", maxLength);
    if (splitAt <= 0) splitAt = maxLength;

    chunks.push(remaining.slice(0, splitAt).trimEnd());
    remaining = remaining.slice(splitAt).trimStart();
  }

  if (remaining.length) chunks.push(remaining);
  return chunks;
}

function lastCheckedText(): string {
  const seconds = lastMinecraftCheckAt ? Math.max(0, Math.floor((Date.now() - lastMinecraftCheckAt) / 1000)) : 0;
  return `(last checked: ${seconds} second${seconds === 1 ? "" : "s"} ago)`;
}

function buildServerStatusEmbed(java: MinecraftStatus, bedrock: MinecraftStatus): EmbedBuilder {
  const format = (status: MinecraftStatus) => {
    const uptimeLine = `Observed uptime: **${status.uptimePercent.toFixed(2)}%**`;
    return status.online
      ? `Online · ${status.playersOnline}/${status.playersMax} players · ${status.version}\n${uptimeLine}\n\`\`\`\n${status.motd}\n\`\`\``
      : `Unavailable · ${status.error}\n${uptimeLine}`;
  };
  return new EmbedBuilder().setColor(java.online || bedrock.online ? 0x2ecc71 : 0xe74c3c).setTitle("Continue — Server Status")
    .addFields(
      { name: "Java Edition", value: format(java), inline: false },
      { name: "Bedrock Edition", value: format(bedrock), inline: false }
    );
}

async function updateServerStatusMessages(): Promise<void> {
  if (!latestMinecraftStatuses) return;
  const embed = buildServerStatusEmbed(...latestMinecraftStatuses);
  for (const [guildId, message] of serverStatusMessages) {
    try { await message.edit({ content: lastCheckedText(), embeds: [embed] }); }
    catch (error) {
      serverStatusMessages.delete(guildId);
      logger.warn({ guildId, error }, "Minecraft status message could not be refreshed; it may have been deleted");
    }
  }
}

async function updateServerStatusAges(): Promise<void> {
  for (const [guildId, message] of serverStatusMessages) {
    try { await message.edit({ content: lastCheckedText() }); }
    catch (error) {
      serverStatusMessages.delete(guildId);
      logger.warn({ guildId, error }, "Minecraft status age could not be refreshed; the message may have been deleted");
    }
  }
}

async function refreshServerStatusMessages(): Promise<void> {
  if (minecraftRefreshInFlight) return minecraftRefreshInFlight;
  minecraftRefreshInFlight = (async () => {
    latestMinecraftStatuses = await refreshMinecraftStatuses();
    lastMinecraftCheckAt = Date.now();
    await updateServerStatusMessages();
  })();
  try { await minecraftRefreshInFlight; }
  finally { minecraftRefreshInFlight = undefined; }
}

client.once("ready", (readyClient) => {
  logger.info({ tag: readyClient.user.tag, node: process.version }, "Continue is online");
  void syncApplicationEmojis().catch(error => logger.error({ error }, "Application emoji synchronization failed"));
  readyClient.user.setStatus("online");
  readyClient.user.setActivity("Polaris SMP", { type: ActivityType.Streaming, url: "https://twitch.tv/discord" });
  startDashboard(readyClient);
  const giveawayTimer = setInterval(() => void finishGiveaways(readyClient).catch(error => logger.error({ error }, "Giveaway scheduler failed")), 15_000);
  giveawayTimer.unref();
  const minecraftTimer = setInterval(() => {
    if (serverStatusMessages.size) void refreshServerStatusMessages().catch(error => logger.error({ error }, "Minecraft status refresh failed"));
  }, 10_000);
  minecraftTimer.unref();
  const minecraftAgeTimer = setInterval(() => {
    if (serverStatusMessages.size && latestMinecraftStatuses) void updateServerStatusAges().catch(error => logger.error({ error }, "Minecraft status age update failed"));
  }, 1_000);
  minecraftAgeTimer.unref();
});
client.on("guildMemberAdd", (member) => {
  void postWelcome(member).catch((error) => logger.error({ error }, "Welcome handler failed"));
  void guardMemberJoin(member).catch((error) => logger.error({ error }, "Anti-raid handler failed"));
});
client.on("messageCreate", (message) => {
  void handleAutomod(message).catch((error) => logger.error({ error }, "Automod handler failed"));
  void awardMessageXp(message).catch((error) => logger.error({ error }, "Leveling handler failed"));
  void handleAiMessage(message).catch((error) => logger.error({ error, messageId: message.id }, "AI message handler failed"));
});

async function handleAiMessage(message: Message): Promise<void> {
  if (!message.guildId || message.author.bot || message.webhookId || !client.user) return;

  const botMentioned = message.mentions.users.has(client.user.id);
  const nameMentioned = /\bcontinue\b/i.test(message.content);
  let replyToBot = false;
  let repliedContext = "";

  if (message.reference?.messageId) {
    try {
      const referenced = await message.fetchReference();
      if (referenced.author.id === client.user.id) {
        replyToBot = true;
        repliedContext = "The user is replying to this earlier message from you: \"" + referenced.content.slice(0, 1500) + "\"\n";
      }
    } catch {
      // Deleted or inaccessible referenced messages do not prevent normal mention handling.
    }
  }

  // Only explicit bot mentions, replies to the bot, or the bot name trigger AI.
  // @everyone and @here are never treated as triggers by themselves.
  if (!botMentioned && !replyToBot && !nameMentioned) return;

  const prompt = (repliedContext + message.content.replace(new RegExp("<@!?" + client.user.id + ">", "g"), "").trim()).trim();
  if (!prompt) return;

  const answer = await askPolarisAI(prompt, message.guildId, message.author.id);
  const chunks = chunkAiResponse(answer);
  for (const chunk of chunks) {
    await message.reply({ content: chunk, allowedMentions: { repliedUser: false } });
  }
}
client.on("messageReactionAdd", (reaction, user) => void user.fetch().then(fullUser => handleReactionRole(reaction, fullUser, true)).catch(error => logger.error({ error }, "Reaction role add failed")));
client.on("messageReactionRemove", (reaction, user) => void user.fetch().then(fullUser => handleReactionRole(reaction, fullUser, false)).catch(error => logger.error({ error }, "Reaction role remove failed")));
client.on("guildAuditLogEntryCreate", (entry, guild) => void guardAuditAction(entry, guild).catch(error => logger.error({ error }, "Anti-nuke handler failed")));

client.on("interactionCreate", async (interaction) => {
  enforceComponentsV2(interaction);
  try {
    if (interaction.isButton()) {
      if (interaction.customId.startsWith("music:")) { await handleMusicButton(interaction, music); return; }
      if (interaction.customId === "ticket:close") { await closeTicket(interaction); return; }
      if (await handleSuggestionButton(interaction)) return;
    }
    if (!interaction.isChatInputCommand()) return;
    const command = interaction.commandName;
    if (command === "restart" || command === "owner") {
      if (!config.OWNER_ID || interaction.user.id !== config.OWNER_ID) {
        await interaction.reply({ content: "This command is restricted to the configured bot owner.", ephemeral: true });
        return;
      }
      if (command === "restart" || interaction.options.getSubcommand() === "restart") {
        await interaction.reply({ content: "Restart requested. Continue is shutting down and will restart if the host restart policy is enabled.", ephemeral: true });
        logger.warn({ requestedBy: interaction.user.id }, "Owner requested bot restart");
        await prisma.$disconnect();
        process.exit(1);
      }
      return;
    }
    if (await handleFeatureCommand(interaction)) return;

    if (["play", "skip", "stop", "leave", "pause", "resume", "volume", "queue", "nowplaying", "shuffle", "loop", "autoplay", "stay", "join", "previous", "seek", "clearqueue", "remove"].includes(command)) {
      await handleMusic(interaction, music); return;
    }
    if (command === "ping") {
      const startedAt = Date.now();
      await interaction.deferReply();
      const roundTrip = Date.now() - startedAt;
      const gateway = client.ws.ping;
      await interaction.editReply(`🏓 **Pong!**\nGateway latency: **${gateway >= 0 ? gateway + "ms" : "Unavailable"}**\nCommand round-trip: **${roundTrip}ms**`);
      return;
    }
    if (command === "server") {
      await interaction.deferReply();
      latestMinecraftStatuses = await refreshMinecraftStatuses();
      lastMinecraftCheckAt = Date.now();
      const message = await interaction.editReply({ content: lastCheckedText(), embeds: [buildServerStatusEmbed(...latestMinecraftStatuses)] });
      if (interaction.guildId) serverStatusMessages.set(interaction.guildId, message);
      return;
    }
    if (command === "help") {
      const help = new EmbedBuilder()
        .setColor(0xe53945)
        .setAuthor({ name: "CONTINUE  /  COMMAND GUIDE" })
        .setDescription("A quick guide to the tools available in this server. Commands marked **Staff** or **Admin** require the corresponding Discord permissions.")
        .addFields(
          { name: "GENERAL", value: [
            "`/help` — Show this command guide.",
            "`/ping` — Check bot latency.",
            "`/server` — View Minecraft Java and Bedrock status.",
            "`/ai` — Ask the Continue AI assistant."
          ].join("\n"), inline: false },
          { name: "ECONOMY", value: [
            "`/balance [user]` — Check a wallet and bank balance.",
            "`/daily` — Claim your daily coins.",
            "`/work` — Earn coins from a shift.",
            "`/pay user amount` — Send coins to a member.",
            "`/deposit amount` / `/withdraw amount` — Move coins between wallet and bank.",
            "`/leaderboard` — View the richest members."
          ].join("\n"), inline: false },
          { name: "LEVELS & XP", value: [
            "`/rank [user]` — View a member's level and XP.",
            "`/levels leaderboard` — View the Canvas level leaderboard."
          ].join("\n"), inline: false },
          { name: "MUSIC", value: [
            "`/play query` — Play a track or search SoundCloud.",
            "`/join` / `/leave` — Join or leave voice.",
            "`/nowplaying` / `/queue` — View playback and upcoming tracks.",
            "`/pause` / `/resume` / `/skip` / `/previous` — Control playback.",
            "`/volume percent` / `/seek seconds` — Adjust playback.",
            "`/loop mode` / `/shuffle` / `/remove position` / `/clearqueue` — Manage the queue.",
            "`/autoplay enabled` — Automatically find another track.",
            "`/stay enabled` — Keep the bot connected 24/7.",
            "`/stop` — Stop playback."
          ].join("\n"), inline: false },
          { name: "COMMUNITY", value: [
            "`/ticket [subject]` — Open a private support ticket.",
            "`/suggest content` — Submit a suggestion.",
            "`/giveaway` — Create a giveaway. **Staff**",
            "`/reactionrole` — Configure a reaction role. **Staff**"
          ].join("\n"), inline: false },
          { name: "MODERATION", value: [
            "`/warn` / `/warnings` — Manage and review warnings. **Staff**",
            "`/kick` / `/ban` / `/unban` — Manage member access. **Staff**",
            "`/timeout` — Temporarily restrict a member. **Staff**",
            "`/purge amount` — Delete recent messages. **Staff**",
            "`/lock` / `/unlock` / `/slowmode` — Manage channel access and rate limits. **Staff**"
          ].join("\n"), inline: false },
          { name: "SERVER CONFIGURATION", value: [
            "`/setlogs` — Choose the log channel. **Admin**",
            "`/setwelcome` — Choose the welcome channel. **Admin**",
            "`/setsuggestions` — Choose the suggestions channel. **Admin**",
            "`/setticketcategory` / `/setticketstaffrole` — Configure tickets. **Admin**",
            "`/aisettings` — Configure the AI assistant. **Admin**",
            "`/automod` — Configure automod. **Admin**",
            "`/safety` — Configure anti-raid and anti-nuke protection. **Admin**"
          ].join("\n"), inline: false }
        )
        .setFooter({ text: "Continue  •  Polaris SMP" });
      if (config.OWNER_ID === interaction.user.id) {
        help.addFields({
          name: "BOT OWNER",
          value: [
            "`/eco give user amount [destination]` — Grant coins.",
            "`/levels set user level [xp]` — Set a member's level.",
            "`/levels give user amount` — Grant XP.",
            "`/levels reset user` — Reset a member's progress.",
            "`/restart` or `/owner restart` — Restart Continue."
          ].join("\n"),
          inline: false
        });
      }
      // The command guide is public so everyone in the server can use it.
      await interaction.reply({ embeds: [help] });
      return;
    }
    if (command === "ai") {
      await interaction.deferReply();
      if (!interaction.guildId) { await interaction.editReply("Use this command in a server."); return; }
      const answer = await askPolarisAI(interaction.options.getString("prompt", true), interaction.guildId, interaction.user.id);
      const chunks = chunkAiResponse(answer);
      await interaction.editReply(chunks[0] || "I couldn't generate a response. Please try again.");
      for (const chunk of chunks.slice(1)) await interaction.followUp({ content: chunk });
      return;
    }
    if (command === "ticket") { await createTicket(interaction); return; }
    if (command === "suggest") { await createSuggestion(interaction); return; }
    if (["warn", "kick", "ban", "unban", "timeout"].includes(command)) {
      if (!interaction.memberPermissions?.has(
        command === "kick" ? PermissionFlagsBits.KickMembers :
        command === "ban" || command === "unban" ? PermissionFlagsBits.BanMembers :
        PermissionFlagsBits.ModerateMembers
      )) { await interaction.reply({ content: "You do not have permission to use this command.", ephemeral: true }); return; }
      await handleModeration(interaction); return;
    }
    if (command === "warnings") {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) { await interaction.reply({ content: "Moderate Members permission is required.", ephemeral: true }); return; }
      if (!interaction.guildId) { await interaction.reply({ content: "Use this command inside a server.", ephemeral: true }); return; }
      const user = interaction.options.getUser("user", true);
      const rows = await prisma.moderationCase.findMany({ where: { guildId: interaction.guildId!, targetId: user.id, action: "WARN" }, orderBy: { createdAt: "desc" }, take: 10 });
      await interaction.reply({ content: rows.length ? rows.map((item, i) => `**${i + 1}.** ${item.reason || "No reason"} — <t:${Math.floor(item.createdAt.getTime() / 1000)}:R>`).join("\n") : `No recorded warnings for <@${user.id}>.`, ephemeral: true }); return;
    }
    if (command === "purge") {
      if (!interaction.channel || interaction.channel.type !== ChannelType.GuildText) { await interaction.reply({ content: "This command requires a server text channel.", ephemeral: true }); return; }
      const channel = interaction.channel as TextChannel;
      const amount = interaction.options.getInteger("amount", true);
      await interaction.deferReply({ ephemeral: true });
      const deleted = await channel.bulkDelete(amount, true);
      await interaction.editReply(`Deleted ${deleted.size} recent messages. Messages older than 14 days are skipped by Discord.`); return;
    }
    if (command === "lock" || command === "unlock") {
      if (!interaction.guild || !interaction.channel || interaction.channel.type !== ChannelType.GuildText) { await interaction.reply({ content: "This command requires a server text channel.", ephemeral: true }); return; }
      const channel = interaction.channel as TextChannel;
      await channel.permissionOverwrites.edit(interaction.guild.roles.everyone, { SendMessages: command === "unlock" ? null : false });
      await interaction.reply({ content: `Channel ${command === "lock" ? "locked" : "unlocked"}.` }); return;
    }
    if (command === "slowmode") {
      if (!interaction.channel || interaction.channel.type !== ChannelType.GuildText) { await interaction.reply({ content: "This command requires a server text channel.", ephemeral: true }); return; }
      const channel = interaction.channel as TextChannel;
      const seconds = interaction.options.getInteger("seconds", true);
      await channel.setRateLimitPerUser(seconds);
      await interaction.reply({ content: `Slowmode set to ${seconds} seconds.` }); return;
    }
    if (["setlogs", "setwelcome", "setsuggestions", "setticketcategory", "setticketstaffrole", "aisettings", "automod"].includes(command)) {
      if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "Manage Server permission is required.", ephemeral: true }); return;
      }
      await prisma.guildConfig.upsert({ where: { id: interaction.guildId }, create: { id: interaction.guildId }, update: {} });
      if (command === "setlogs") {
        const channel = interaction.options.getChannel("channel", true);
        await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: { logChannelId: channel.id } });
        await interaction.reply({ content: `Moderation logs will be sent to <#${channel.id}>.` });
      } else if (command === "setwelcome" || command === "setsuggestions") {
        const channel = interaction.options.getChannel("channel", true);
        if (command === "setwelcome") {
          await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: { welcomeChannelId: channel.id } });
        } else {
          await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: { suggestionChannelId: channel.id } });
        }
        await interaction.reply({ content: `${command === "setwelcome" ? "Welcome" : "Suggestion"} channel set to <#${channel.id}>.` });
      } else if (command === "setticketcategory") {
        const category = interaction.options.getChannel("category", true);
        await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: { ticketCategoryId: category.id } });
        await interaction.reply({ content: `New tickets will be created in **${category.name}**.` });
      } else if (command === "setticketstaffrole") {
        const role = interaction.options.getRole("role", true);
        await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: { staffRoleId: role.id } });
        await interaction.reply({ content: `Ticket staff role set to <@&${role.id}>.` });
      } else if (command === "aisettings") {
        const enabled = interaction.options.getBoolean("enabled", true);
        const prompt = interaction.options.getString("system_prompt");
        await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: { aiEnabled: enabled, ...(prompt ? { aiSystemPrompt: prompt } : {}) } });
        await interaction.reply({ content: `AI assistant ${enabled ? "enabled" : "disabled"}.${prompt ? " Custom system prompt saved." : ""}`, ephemeral: true });
      } else {
        const enabled = interaction.options.getBoolean("enabled", true);
        const blockInvites = interaction.options.getBoolean("block_invites");
        const mentionLimit = interaction.options.getInteger("mention_limit");
        const timeoutSeconds = interaction.options.getInteger("timeout_seconds");
        await prisma.guildConfig.update({ where: { id: interaction.guildId }, data: {
          automodEnabled: enabled,
          ...(blockInvites === null ? {} : { automodBlockInvites: blockInvites }),
          ...(mentionLimit === null ? {} : { automodMentionLimit: mentionLimit }),
          ...(timeoutSeconds === null ? {} : { automodTimeoutSeconds: timeoutSeconds })
        } });
        await interaction.reply({ content: `Automod ${enabled ? "enabled" : "disabled"}.${blockInvites === null ? "" : ` Invite filter ${blockInvites ? "on" : "off"}.`}${mentionLimit === null ? "" : ` Mention threshold: ${mentionLimit}.`}${timeoutSeconds === null ? "" : ` Timeout: ${timeoutSeconds}s.`}`, ephemeral: true });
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
logger.info({ database: "connected", node: process.version, runtime: process.platform }, "Health check passed");
await client.login(config.DISCORD_TOKEN);
