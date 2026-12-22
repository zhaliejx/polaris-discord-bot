// © Shun - Polaris Dev All rights reserve
import {
  ActivityType, Client, GatewayIntentBits, Partials, PermissionFlagsBits, ChannelType, MessageFlags, ContainerBuilder, MediaGalleryBuilder, MediaGalleryItemBuilder, SeparatorBuilder, SeparatorSpacingSize, TextDisplayBuilder, type TextChannel, type Message
} from "discord.js";
import { logger } from "./services/logger.js";
import { syncApplicationEmojis, getAppEmoji } from "./services/emojis.js";
import { prisma } from "./database/client.js";
import { dispatchRegisteredCommand } from "./commands/registry.js";
import { buildHelpPanel, HELP_COMPONENT_FLAGS } from "./services/help.js";
import { config } from "./config.js";
import { refreshMinecraftStatuses, type MinecraftStatus } from "./services/minecraft.js";
import { askPolarisAI } from "./services/ai.js";
import { handleAutomod } from "./services/moderation.js";
import { addTicketMember, claimTicket, closeTicket, createTicket, createTicketFromPanel, deleteTicket, postTicketPanel, reopenTicket, sendTicketTranscript, showTicketInfo, removeTicketMember } from "./services/tickets.js";
import { createMusic, handleMusicButton } from "./services/music.js";
import { createSuggestion, handleSuggestionButton, postWelcome } from "./services/community.js";
import { awardMessageXp, finishGiveaways, guardAuditAction, guardMemberJoin, handleReactionRole } from "./services/features.js";
import { startDashboard } from "./dashboard.js";
import { enforceComponentsV2, enforceMessageComponentsV2 } from "./services/components.js";
import { createMinecraftStatusCard } from "./services/cards.js";
import { handlePrefixCommand, updatePrefixStatusCards } from "./services/prefix.js";
import { handleAfkMessage } from "./services/extended-commands.js";
import { handleShopNotifyCommand, startStreamerPolling } from "./services/shop-notifications.js";
import { FEATURE_OPTIONS, featureForCommand, getDisabledFeatures, isFeatureEnabled, setFeatureEnabled } from "./services/guild-features.js";
import { cacheGuildInvites, configureAutoPost, configureBumpReminder, configureTempVoice, configureVanityRole, handleTempVoiceState, runAutomationSchedulers, showInviteStats, trackInviteJoin } from "./services/automation.js";

export { logger };
export { prisma };

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.GuildModeration,
    GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent, GatewayIntentBits.GuildVoiceStates, GatewayIntentBits.GuildInvites,
    GatewayIntentBits.GuildMessageReactions
  ],
  partials: [Partials.Channel, Partials.Message, Partials.User]
});
const music = createMusic(client);
const serverStatusMessages = new Map<string, Message>();
let latestMinecraftStatus: MinecraftStatus | undefined;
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

async function updateServerStatusMessages(): Promise<void> {
  if (!latestMinecraftStatus) return;
  const card = await createMinecraftStatusCard(latestMinecraftStatus, new Date(lastMinecraftCheckAt));
  for (const [guildId, message] of serverStatusMessages) {
    try { await message.edit({ components: [card.container], files: [card.attachment], attachments: [], flags: MessageFlags.IsComponentsV2 }); }
    catch (error) {
      serverStatusMessages.delete(guildId);
      logger.warn({ guildId, error }, "Minecraft status message could not be refreshed; it may have been deleted");
    }
  }
}

async function refreshServerStatusMessages(): Promise<void> {
  if (!await isFeatureEnabled("1412296761355014156", "minecraft")) return;
  if (minecraftRefreshInFlight) return minecraftRefreshInFlight;
  minecraftRefreshInFlight = (async () => {
    latestMinecraftStatus = await refreshMinecraftStatuses();
    lastMinecraftCheckAt = Date.now();
    await updateServerStatusMessages();
    await updatePrefixStatusCards(latestMinecraftStatus, new Date(lastMinecraftCheckAt));
  })();
  try { await minecraftRefreshInFlight; }
  finally { minecraftRefreshInFlight = undefined; }
}

client.once("ready", (readyClient) => {
  logger.banner();
  logger.info({ tag: readyClient.user.tag, node: process.version }, "Solara is online");
  void syncApplicationEmojis().catch(error => logger.error({ error }, "Application emoji synchronization failed"));
  readyClient.user.setStatus("online");
  readyClient.user.setActivity("Discord communities", { type: ActivityType.Watching });
  startDashboard(readyClient);
  void cacheGuildInvites(readyClient).catch(error => logger.warn({ error }, "Invite cache initialization failed"));
  const automationTimer = setInterval(() => void runAutomationSchedulers(readyClient).catch(error => logger.error({ error }, "Community automation scheduler failed")), 30_000);
  automationTimer.unref();
  startStreamerPolling(readyClient);
  const giveawayTimer = setInterval(() => void finishGiveaways(readyClient).catch(error => logger.error({ error }, "Giveaway scheduler failed")), 15_000);
  giveawayTimer.unref();
  if (readyClient.guilds.cache.has("1412296761355014156")) void refreshServerStatusMessages().catch(error => logger.error({ error }, "Initial Minecraft status check failed"));
  const minecraftTimer = setInterval(() => {
    void refreshServerStatusMessages().catch(error => logger.error({ error }, "Minecraft status refresh failed"));
  }, config.STATUS_POLL_INTERVAL_SECONDS * 1000);
  minecraftTimer.unref();
});
client.on("guildMemberAdd", (member) => {
  void trackInviteJoin(member).catch(error => logger.warn({ error, guildId: member.guild.id }, "Invite and vanity tracking failed"));
  void postWelcome(member).catch((error) => logger.error({ error }, "Welcome handler failed"));
  void guardMemberJoin(member).catch((error) => logger.error({ error }, "Anti-raid handler failed"));
});

client.on("guildMemberRemove", (member) => {
  void (async () => {
    const settings = await prisma.guildConfig.findUnique({ where: { id: member.guild.id } });
    const farewellChannelId = settings?.welcomeChannelId;
    if (farewellChannelId) {
      const channel = await member.guild.channels.fetch(farewellChannelId).catch(() => null);
      if (channel?.isTextBased() && "send" in channel) {
        await channel.send({ content: "👋 **" + member.user.tag + "** has left the server. We hope to see them again." }).catch(() => undefined);
      }
    }
    if (settings?.logChannelId) {
      const channel = await member.guild.channels.fetch(settings.logChannelId).catch(() => null);
      if (channel?.isTextBased() && "send" in channel) {
        await channel.send({ content: "## Member left\n" + member.user.tag + " (" + member.id + ") left the server." }).catch(() => undefined);
      }
    }
  })().catch(error => logger.warn({ error, guildId: member.guild.id }, "Farewell handler failed"));
});

client.on("messageDelete", (message) => {
  if (!message.guildId || message.author?.bot) return;
  void (async () => {
    const settings = await prisma.guildConfig.findUnique({ where: { id: message.guildId! } });
    if (!settings?.logChannelId) return;
    const guild = message.guild;
    const channel = guild ? await guild.channels.fetch(settings.logChannelId).catch(() => null) : null;
    if (channel?.isTextBased() && "send" in channel) {
      const content = message.content?.slice(0, 1200) || "[Content unavailable; message may have been uncached]";
      await channel.send({ content: "## Message deleted\n**Channel:** <#" + message.channelId + ">\n**Author:** " + (message.author?.tag ?? "Unknown") + "\n**Content:** " + content }).catch(() => undefined);
    }
  })().catch(error => logger.warn({ error }, "Message deletion log failed"));
});

client.on("messageUpdate", (oldMessage, newMessage) => {
  if (!newMessage.guildId || newMessage.author?.bot || oldMessage.content === newMessage.content) return;
  void (async () => {
    const settings = await prisma.guildConfig.findUnique({ where: { id: newMessage.guildId! } });
    if (!settings?.logChannelId) return;
    const guild = newMessage.guild;
    const channel = guild ? await guild.channels.fetch(settings.logChannelId).catch(() => null) : null;
    if (channel?.isTextBased() && "send" in channel) {
      await channel.send({ content: "## Message edited\n**Channel:** <#" + newMessage.channelId + ">\n**Author:** " + (newMessage.author?.tag ?? "Unknown") + "\n**Before:** " + (oldMessage.content?.slice(0, 900) || "[Unavailable]") + "\n**After:** " + (newMessage.content?.slice(0, 900) || "[Unavailable]") }).catch(() => undefined);
    }
  })().catch(error => logger.warn({ error }, "Message edit log failed"));
});

client.on("voiceStateUpdate", (oldState, newState) => {
  void handleTempVoiceState(oldState, newState).catch(error => logger.error({ error, guildId: newState.guild.id }, "Join-to-create voice room handler failed"));
  const guild = newState.guild;
  void (async () => {
    const settings = await prisma.guildConfig.findUnique({ where: { id: guild.id } });
    if (!settings?.logChannelId) return;
    const channel = await guild.channels.fetch(settings.logChannelId).catch(() => null);
    if (!channel?.isTextBased() || !("send" in channel)) return;
    const member = newState.member ?? oldState.member;
    const user = member?.user.tag ?? newState.id;
    let action = "";
    if (!oldState.channelId && newState.channelId) action = "joined <#" + newState.channelId + ">";
    else if (oldState.channelId && !newState.channelId) action = "left <#" + oldState.channelId + ">";
    else if (oldState.channelId !== newState.channelId) action = "moved from <#" + oldState.channelId + "> to <#" + newState.channelId + ">";
    else if (oldState.serverMute !== newState.serverMute) action = newState.serverMute ? "was server-muted" : "was server-unmuted";
    else if (oldState.serverDeaf !== newState.serverDeaf) action = newState.serverDeaf ? "was server-deafened" : "was server-undeafened";
    if (action) await channel.send({ content: "## Voice activity\n**" + user + "** " + action + "." }).catch(() => undefined);
  })().catch(error => logger.warn({ error, guildId: guild.id }, "Voice state log failed"));
});
client.on("messageCreate", (message) => {
  enforceMessageComponentsV2(message);
  void handleAfkMessage(message).catch(error => logger.warn({ error }, "AFK handler failed"));
  void handlePrefixCommand(message, music).catch((error) => logger.error({ error, messageId: message.id }, "Prefix command handler failed"));
  void handleAutomod(message).catch((error) => logger.error({ error }, "Automod handler failed"));
  void awardMessageXp(message).catch((error) => logger.error({ error }, "Leveling handler failed"));
  void handleAiMessage(message).catch((error) => logger.error({ error, messageId: message.id }, "AI message handler failed"));
});

async function handleAiMessage(message: Message): Promise<void> {
  if (!message.guildId || message.guildId !== "1412296761355014156" || message.author.bot || message.webhookId || !client.user) return;
  if (!await isFeatureEnabled(message.guildId, "ai")) return;

  const botMentioned = message.mentions.users.has(client.user.id);
  const nameMentioned = /\bsolara\b/i.test(message.content);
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
    if (interaction.isStringSelectMenu() && interaction.customId === "help:category") {
      await interaction.update({ components: [buildHelpPanel((client.user?.displayAvatarURL() ?? ""), interaction.values[0], interaction.guildId ?? undefined)], flags: HELP_COMPONENT_FLAGS });
      return;
    }
    if (interaction.isButton()) {
      if (interaction.customId.startsWith("music:")) { if (interaction.guildId && !await isFeatureEnabled(interaction.guildId, "music")) { await interaction.reply({ content: "Music is disabled in this server.", ephemeral: true }); return; } await handleMusicButton(interaction, music); return; }
      if (interaction.customId === "ticket:create") { await createTicketFromPanel(interaction); return; }
      if (interaction.customId === "ticket:claim") { await claimTicket(interaction); return; }
      if (interaction.customId === "ticket:close") { await closeTicket(interaction); return; }
      if (interaction.customId === "ticket:reopen") { await reopenTicket(interaction); return; }
      if (interaction.customId === "ticket:delete") { await deleteTicket(interaction); return; }
      if (await handleSuggestionButton(interaction)) return;
    }
    if (!interaction.isChatInputCommand()) return;
    const command = interaction.commandName;
    if (command === "features") {
      if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "Manage Server permission is required.", ephemeral: true }); return;
      }
      const action = interaction.options.getSubcommand();
      if (action === "list") {
        const disabled = new Set(await getDisabledFeatures(interaction.guildId));
        const lines = FEATURE_OPTIONS.map(item => `**${item.name}:** ${disabled.has(item.value) ? "Disabled" : "Enabled"}`);
        await interaction.reply({ content: "## Server feature status\n" + lines.join("\n"), ephemeral: true }); return;
      }
      const feature = interaction.options.getString("feature", true) as typeof FEATURE_OPTIONS[number]["value"];
      const enabled = interaction.options.getBoolean("enabled", true);
      await setFeatureEnabled(interaction.guildId, feature, enabled);
      await interaction.reply({ content: `**${feature}** has been ${enabled ? "enabled" : "disabled"} for this server.`, ephemeral: true }); return;
    }
    const feature = featureForCommand(command);
    if (interaction.guildId && feature && !await isFeatureEnabled(interaction.guildId, feature)) {
      await interaction.reply({ content: `The **${feature}** feature is disabled in this server. Ask a server administrator to re-enable it with the features command.`, ephemeral: true }); return;
    }
    if (command === "restart" || command === "owner") {
      if (!config.OWNER_ID || interaction.user.id !== config.OWNER_ID) {
        await interaction.reply({ content: "This command is restricted to the configured bot owner.", ephemeral: true });
        return;
      }
      if (command === "restart" || interaction.options.getSubcommand() === "restart") {
        await interaction.reply({ content: "Restart requested. Solara is shutting down and will restart if the host restart policy is enabled.", ephemeral: true });
        logger.warn({ requestedBy: interaction.user.id }, "Owner requested bot restart");
        await prisma.$disconnect();
        process.exit(1);
      }
      return;
    }
    if (command === "shop" || command === "notify") { await handleShopNotifyCommand(interaction); return; }
    if (await dispatchRegisteredCommand(interaction, { music })) return;
    if (command === "ping") {
      const startedAt = Date.now();
      await interaction.deferReply();
      const roundTrip = Date.now() - startedAt;
      const gateway = client.ws.ping;
      await interaction.editReply(`${getAppEmoji("activity")} **Pong!**\nGateway latency: **${gateway >= 0 ? gateway + "ms" : "Unavailable"}**\nCommand round-trip: **${roundTrip}ms**`);
      return;
    }
    if (command === "server") {
      if (interaction.guildId !== "1412296761355014156") { await interaction.reply({ content: "This command is only available in the Polaris SMP community.", ephemeral: true }); return; }
      await interaction.deferReply();
      latestMinecraftStatus = await refreshMinecraftStatuses();
      lastMinecraftCheckAt = Date.now();
      const card = await createMinecraftStatusCard(latestMinecraftStatus, new Date(lastMinecraftCheckAt));
      const message = await interaction.editReply({ components: [card.container], files: [card.attachment], attachments: [], flags: MessageFlags.IsComponentsV2 });
      if (interaction.guildId) serverStatusMessages.set(interaction.guildId, message);
      return;
    }
    if (command === "help") {
      await interaction.reply({ components: [buildHelpPanel((client.user?.displayAvatarURL() ?? ""), undefined, interaction.guildId ?? undefined)], flags: HELP_COMPONENT_FLAGS });
      return;
    }
    if (command === "ai") {
      if (interaction.guildId !== "1412296761355014156") { await interaction.reply({ content: "This command is only available in the Polaris SMP community.", ephemeral: true }); return; }
      await interaction.deferReply();
      if (!interaction.guildId) { await interaction.editReply("Use this command in a server."); return; }
      const answer = await askPolarisAI(interaction.options.getString("prompt", true), interaction.guildId, interaction.user.id);
      const chunks = chunkAiResponse(answer);
      await interaction.editReply(chunks[0] || "I couldn't generate a response. Please try again.");
      for (const chunk of chunks.slice(1)) await interaction.followUp({ content: chunk });
      return;
    }
    if (["hug", "slap", "kiss", "kill", "pat", "lick", "poke", "tickle", "deathstare", "blush", "bored", "cry", "cuddle", "dance", "facepalm", "eat", "happy", "highfive", "laugh", "pout", "smug", "think", "thumbsup", "wave", "wink"].includes(command)) {
      const target = interaction.options.getUser("user", true);
      if (target.id === interaction.user.id && command !== "hug") {
        await interaction.reply({ content: "Choose someone else for this one.", ephemeral: true });
        return;
      }
      await interaction.deferReply();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 7000);
      try {
        const category = ({ kill: "shoot", deathstare: "stare", eat: "feed" } as Record<string, string>)[command] ?? command;
        const response = await fetch("https://nekos.best/api/v2/" + category, {
          signal: controller.signal,
          headers: { Accept: "application/json", "User-Agent": "Solara Discord Bot" }
        });
        if (!response.ok) throw new Error("GIF provider returned HTTP " + response.status);
        const payload = await response.json() as { results?: Array<{ url?: string; anime_name?: string }> };
        const imageUrl = payload.results?.[0]?.url;
        if (!imageUrl || !imageUrl.startsWith("https://")) throw new Error("GIF provider returned no valid image URL");
        const verbs: Record<string, string> = { hug: "hugs", slap: "slaps", kiss: "kisses", kill: "dramatically shoots", pat: "pats", lick: "licks", poke: "pokes", tickle: "tickles", deathstare: "gives a death stare to", blush: "blushes at", bored: "looks bored with", cry: "cries with", cuddle: "cuddles", dance: "dances with", facepalm: "facepalms at", eat: "feeds", happy: "celebrates with", highfive: "high-fives", laugh: "laughs with", pout: "pouts at", smug: "smirks at", think: "thinks about", thumbsup: "gives a thumbs-up to", wave: "waves at", wink: "winks at" };
        const headings: Record<string, string> = { hug: "A warm hug", slap: "A playful slap", kiss: "A kiss", kill: "A dramatic moment", pat: "A gentle pat", lick: "A playful lick", poke: "A poke", tickle: "A tickle", deathstare: "The death stare", blush: "A little blush", bored: "Feeling bored", cry: "A sad moment", cuddle: "A cozy cuddle", dance: "Dance time", facepalm: "A facepalm", eat: "A little treat", happy: "A happy moment", highfive: "A high five", laugh: "A good laugh", pout: "A pout", smug: "A smug moment", think: "Thinking", thumbsup: "Thumbs up", wave: "A friendly wave", wink: "A wink" };
        await interaction.editReply({ embeds: [{ color: 0xff8a4c, title: headings[command]!, description: "**" + interaction.user.username + "** " + verbs[command]! + " **" + target.username + "**.", image: { url: imageUrl } }] });
      } catch (error) {
        logger.warn({ error, command }, "Roleplay GIF request failed");
        await interaction.editReply("The anime GIF service is temporarily unavailable. Please try again shortly.");
      } finally {
        clearTimeout(timeout);
      }
      return;
    }
    if (command === "rate") {
      const target = interaction.options.getUser("user", true);
      const category = interaction.options.getString("category", true);
      const ownerId = config.OWNER_ID;
      const score = ownerId && target.id === ownerId ? 100 : Math.floor(Math.random() * 101);
      const labels: Record<string, string> = { iq: "IQ", cuteness: "Cuteness", handsome: "Handsome", femboy: "Femboy", rizz: "Rizz", friendship: "Friendship", chaos: "Chaos" };
      const label = labels[category] ?? "Rating";
      const verdict = score === 100 ? "Absolutely flawless. No further testing required." : score >= 80 ? "Outstanding result." : score >= 50 ? "Not bad at all." : score >= 25 ? "There is room for improvement." : "The calculator has concerns.";
      await interaction.reply({ content: "## " + label + " rating\n**" + target.username + "** scores **" + score + "/100**.\n" + verdict });
      return;
    }
    if (command === "join2create") { await configureTempVoice(interaction); return; }
    if (command === "autopost") { await configureAutoPost(interaction); return; }
    if (command === "bumpreminder") { await configureBumpReminder(interaction); return; }
    if (command === "vanityrole") { await configureVanityRole(interaction); return; }
    if (command === "invites") { await showInviteStats(interaction); return; }
    if (command === "ticket") { await createTicket(interaction); return; }
    if (command === "ticket-panel") { await postTicketPanel(interaction); return; }
    if (command === "ticket-add") { await addTicketMember(interaction); return; }
    if (command === "ticket-remove") { await removeTicketMember(interaction); return; }
    if (command === "ticket-transcript") { await sendTicketTranscript(interaction); return; }
    if (command === "ticket-info") { await showTicketInfo(interaction); return; }

    if (command === "voice") {
      if (!interaction.guild) { await interaction.reply({ content: "Use this command inside a server.", ephemeral: true }); return; }
      const action = interaction.options.getSubcommand();
      const requiredPermission = ["mute", "unmute"].includes(action) ? PermissionFlagsBits.MuteMembers
        : ["deafen", "undeafen"].includes(action) ? PermissionFlagsBits.DeafenMembers
        : PermissionFlagsBits.MoveMembers;
      if (!interaction.memberPermissions?.has(requiredPermission)) {
        await interaction.reply({ content: "You do not have permission to perform this voice action.", ephemeral: true }); return;
      }
      const user = interaction.options.getUser("user", true);
      const member = await interaction.guild.members.fetch(user.id).catch(() => null);
      if (!member) { await interaction.reply({ content: "Member not found.", ephemeral: true }); return; }
      if (!member.voice.channel) { await interaction.reply({ content: "That member is not connected to a voice channel.", ephemeral: true }); return; }
      if (action === "mute") await member.voice.setMute(true, "Voice moderation by " + interaction.user.tag);
      else if (action === "unmute") await member.voice.setMute(false, "Voice moderation by " + interaction.user.tag);
      else if (action === "deafen") await member.voice.setDeaf(true, "Voice moderation by " + interaction.user.tag);
      else if (action === "undeafen") await member.voice.setDeaf(false, "Voice moderation by " + interaction.user.tag);
      else if (action === "disconnect") await member.voice.disconnect("Voice moderation by " + interaction.user.tag);
      else if (action === "move") {
        const destination = interaction.options.getChannel("channel", true);
        if (![ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(destination.type)) {
          await interaction.reply({ content: "Choose a voice or stage channel.", ephemeral: true }); return;
        }
        await member.voice.setChannel(destination.id, "Voice moderation by " + interaction.user.tag);
      }
      await interaction.reply({ content: "Voice action **" + action + "** applied to <@" + user.id + ">." });
      return;
    }
    if (command === "suggest") { await createSuggestion(interaction); return; }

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
client.on("warn", (message) => logger.warn({ message }, "Discord.js warning"));
client.on("shardConnecting", (shardId) => logger.info({ shardId }, "Connecting to Discord Gateway"));
client.on("shardReady", (shardId) => logger.info({ shardId }, "Discord Gateway shard ready"));
client.on("shardDisconnect", (event, shardId) => logger.warn({ shardId, code: event.code, reason: event.reason }, "Discord Gateway shard disconnected"));
client.on("shardError", (error, shardId) => logger.error({ shardId, error }, "Discord Gateway shard error"));
client.on("shardReconnecting", (shardId) => logger.warn({ shardId }, "Discord Gateway reconnecting"));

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

logger.info("Starting Discord authentication and Gateway connection...");
try {
  await client.login(config.DISCORD_TOKEN);
  logger.info("Discord login request completed; waiting for the Ready event.");
} catch (error) {
  logger.error({ error }, "Discord login failed. Check DISCORD_TOKEN, network access to Discord, and bot configuration.");
  await prisma.$disconnect().catch(() => undefined);
  process.exit(1);
}
