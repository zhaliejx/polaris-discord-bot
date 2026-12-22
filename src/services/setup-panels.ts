import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType,
  ContainerBuilder, MessageFlags, PermissionFlagsBits, RoleSelectMenuBuilder, TextDisplayBuilder, type ChatInputCommandInteraction,
  type ButtonInteraction, type ChannelSelectMenuInteraction, type RoleSelectMenuInteraction
} from "discord.js";
import { prisma } from "../database/client.js";

type SetupKind = "ticket" | "j2c" | "welcome" | "suggestions" | "logs" | "automod" | "ai" | "safety" | "autopost" | "bump" | "vanity";
type SetupInteraction = ButtonInteraction | ChannelSelectMenuInteraction | RoleSelectMenuInteraction;

const accent = 0xff8a4c;
const titles: Record<SetupKind, string> = {
  ticket: "Ticket system",
  j2c: "Join-to-create voice",
  welcome: "Welcome messages",
  suggestions: "Community suggestions",
  logs: "Server logs",
  automod: "Auto moderation",
  ai: "AI assistant",
  safety: "Server security",
  autopost: "Recurring posts",
  bump: "Bump reminders",
  vanity: "Vanity role"
};

async function ensureConfig(guildId: string) {
  return prisma.guildConfig.upsert({ where: { id: guildId }, create: { id: guildId }, update: {} });
}

async function panelEmbed(guildId: string, kind: SetupKind): Promise<ContainerBuilder> {
  const config = await ensureConfig(guildId);
  const j2c = kind === "j2c" ? await prisma.tempVoiceConfig.findUnique({ where: { guildId } }) : null;
  const posts = kind === "autopost" ? await prisma.scheduledPost.findMany({ where: { guildId }, orderBy: { createdAt: "desc" }, take: 5 }) : [];
  const bump = kind === "bump" ? await prisma.bumpReminder.findUnique({ where: { guildId } }) : null;
  const vanity = kind === "vanity" ? await prisma.vanityRoleConfig.findUnique({ where: { guildId } }) : null;
  const lines: string[] = ["## " + titles[kind], "Manage this feature independently. Changes are saved as soon as you make a selection.", ""];
  if (kind === "ticket") lines.push(
    "**Ticket category:** " + (config.ticketCategoryId ? "<#" + config.ticketCategoryId + ">" : "Not configured"),
    "**Support staff:** " + (config.staffRoleId ? "<@&" + config.staffRoleId + ">" : "Not configured"),
    "",
    "Publish the public entry point with /ticket-panel after choosing a destination channel."
  );
  if (kind === "j2c") lines.push(
    "**Trigger voice channel:** " + (j2c ? "<#" + j2c.channelId + ">" : "Not configured"),
    "**Room category:** " + (j2c?.categoryId ? "<#" + j2c.categoryId + ">" : "Server default")
  );
  if (kind === "welcome") lines.push("**Destination:** " + (config.welcomeChannelId ? "<#" + config.welcomeChannelId + ">" : "Not configured"));
  if (kind === "suggestions") lines.push("**Destination:** " + (config.suggestionChannelId ? "<#" + config.suggestionChannelId + ">" : "Not configured"));
  if (kind === "logs") lines.push("**Log channel:** " + (config.logChannelId ? "<#" + config.logChannelId + ">" : "Not configured"));
  if (kind === "automod") lines.push(
    "**Protection:** " + (config.automodEnabled ? "Enabled" : "Disabled"),
    "**Invite filter:** " + (config.automodBlockInvites ? "Enabled" : "Disabled"),
    "**Mention threshold:** " + config.automodMentionLimit,
    "**Timeout:** " + config.automodTimeoutSeconds + " seconds"
  );
  if (kind === "ai") lines.push(
    "**Assistant:** " + (config.aiEnabled ? "Enabled" : "Disabled"),
    "**System prompt:** " + (config.aiSystemPrompt ? "Custom prompt saved" : "Using default prompt"),
    "",
    "Use /ai-setup system_prompt:<instructions> to update the assistant's instructions."
  );
  if (kind === "safety") lines.push(
    "**Anti-raid:** " + (config.raidProtectionEnabled ? "Enabled" : "Disabled"),
    "**Raid join threshold:** " + config.raidJoinThreshold + " joins / " + config.raidWindowSeconds + " seconds",
    "**Anti-nuke:** " + (config.antiNukeEnabled ? "Enabled" : "Disabled"),
    "**Anti-nuke threshold:** " + config.antiNukeThreshold + " actions / " + config.antiNukeWindowSeconds + " seconds",
    "",
    "Use /safety for detailed threshold configuration."
  );
  if (kind === "autopost") lines.push(
    "**Scheduled posts:** " + posts.length + (posts.length === 5 ? " (showing latest five)" : ""),
    ...(posts.length ? posts.map(post => "<#" + post.channelId + "> · every " + post.intervalMinutes + " minutes · " + (post.enabled ? "Active" : "Paused")) : ["No recurring posts configured."]),
    "",
    "Use /autopost-setup add, list, or remove to manage scheduled posts."
  );
  if (kind === "bump") lines.push(
    "**Status:** " + (bump?.enabled ? "Enabled" : "Not configured"),
    "**Channel:** " + (bump ? "<#" + bump.channelId + ">" : "Not configured"),
    "**Interval:** " + (bump ? bump.intervalMinutes + " minutes" : "Not configured"),
    "",
    "Run /bumpreminder-setup with a channel and interval to save changes."
  );
  if (kind === "vanity") lines.push(
    "**Status:** " + (vanity ? "Configured" : "Not configured"),
    "**Invite code:** " + (vanity ? "discord.gg/" + vanity.code : "Not configured"),
    "**Assigned role:** " + (vanity ? "<@&" + vanity.roleId + ">" : "Not configured"),
    "",
    "Use /vanityrole-setup set or reset to manage this role."
  );
  return new ContainerBuilder().setAccentColor(accent)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join("\n")));
}
function panelRows(kind: SetupKind) {
  const rows: any[] = [];
  if (kind === "ticket") {
    rows.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
      new ChannelSelectMenuBuilder().setCustomId("setup:ticket:category").setPlaceholder("Choose the ticket category").setChannelTypes(ChannelType.GuildCategory).setMinValues(1).setMaxValues(1)
    ));
    rows.push(new ActionRowBuilder<RoleSelectMenuBuilder>().addComponents(
      new RoleSelectMenuBuilder().setCustomId("setup:ticket:staff").setPlaceholder("Choose the support staff role").setMinValues(1).setMaxValues(1)
    ));
  }
  if (kind === "j2c") {
    rows.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
      new ChannelSelectMenuBuilder().setCustomId("setup:j2c:trigger").setPlaceholder("Choose the join-to-create voice channel").setChannelTypes(ChannelType.GuildVoice).setMinValues(1).setMaxValues(1)
    ));
    rows.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
      new ChannelSelectMenuBuilder().setCustomId("setup:j2c:category").setPlaceholder("Choose the room category").setChannelTypes(ChannelType.GuildCategory).setMinValues(1).setMaxValues(1)
    ));
    rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setCustomId("setup:j2c:disable").setLabel("Disable join-to-create").setStyle(ButtonStyle.Danger)
    ));
  }
  const channelFields: Partial<Record<SetupKind, string>> = { welcome: "welcome", suggestions: "suggestions", logs: "logs" };
  if (channelFields[kind]) {
    rows.push(new ActionRowBuilder<ChannelSelectMenuBuilder>().addComponents(
      new ChannelSelectMenuBuilder().setCustomId("setup:" + kind + ":channel").setPlaceholder("Choose a text channel").setChannelTypes(ChannelType.GuildText).setMinValues(1).setMaxValues(1)
    ));
  }
  if (kind === "automod") rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("setup:automod:toggle").setLabel("Toggle protection").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("setup:automod:invites").setLabel("Toggle invite filter").setStyle(ButtonStyle.Secondary)
  ));
  if (kind === "ai") rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("setup:ai:toggle").setLabel("Enable / disable assistant").setStyle(ButtonStyle.Primary)
  ));
  if (kind === "safety") rows.push(new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("setup:safety:raid").setLabel("Toggle anti-raid").setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId("setup:safety:nuke").setLabel("Toggle anti-nuke").setStyle(ButtonStyle.Secondary)
  ));
  return rows;
}

export async function showSetupPanel(interaction: ChatInputCommandInteraction, kind: SetupKind): Promise<void> {
  if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "Manage Server permission is required to open this configuration panel.", ephemeral: true });
    return;
  }
  await interaction.reply({ components: [await panelEmbed(interaction.guildId, kind), ...panelRows(kind)], flags: MessageFlags.IsComponentsV2, ephemeral: true });
}

export async function handleSetupPanelInteraction(interaction: SetupInteraction): Promise<boolean> {
  if (!interaction.customId.startsWith("setup:")) return false;
  if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "Manage Server permission is required to change these settings.", ephemeral: true });
    return true;
  }
  const [, kindRaw, action] = interaction.customId.split(":");
  if (!kindRaw || !action) return false;
  const kind = kindRaw as SetupKind;
  if (!(kind in titles)) return false;
  const guildId = interaction.guildId;
  const config = await ensureConfig(guildId);

  if (interaction.isChannelSelectMenu()) {
    const channelId = interaction.values[0];
    if (!channelId) { await interaction.reply({ content: "No selection was received.", ephemeral: true }); return true; }
    if (kind === "ticket" && action === "category") await prisma.guildConfig.update({ where: { id: guildId }, data: { ticketCategoryId: channelId } });
    else if (kind === "j2c" && action === "trigger") {
      await prisma.tempVoiceConfig.upsert({ where: { guildId }, create: { guildId, channelId, categoryId: null }, update: { channelId } });
    } else if (kind === "j2c" && action === "category") {
      const current = await prisma.tempVoiceConfig.findUnique({ where: { guildId } });
      if (!current) { await interaction.reply({ content: "Choose the trigger voice channel first.", ephemeral: true }); return true; }
      await prisma.tempVoiceConfig.update({ where: { guildId }, data: { categoryId: channelId } });
    } else if (kind === "welcome" && action === "channel") await prisma.guildConfig.update({ where: { id: guildId }, data: { welcomeChannelId: channelId } });
    else if (kind === "suggestions" && action === "channel") await prisma.guildConfig.update({ where: { id: guildId }, data: { suggestionChannelId: channelId } });
    else if (kind === "logs" && action === "channel") await prisma.guildConfig.update({ where: { id: guildId }, data: { logChannelId: channelId } });
    else return false;
  } else if (interaction.isRoleSelectMenu()) {
    if (kind !== "ticket" || action !== "staff") return false;
    const roleId = interaction.values[0];
    if (!roleId) { await interaction.reply({ content: "No role was selected.", ephemeral: true }); return true; }
    await prisma.guildConfig.update({ where: { id: guildId }, data: { staffRoleId: roleId } });
  } else if (interaction.isButton()) {
    if (kind === "j2c" && action === "disable") {
      await prisma.tempVoiceConfig.deleteMany({ where: { guildId } });
    } else if (kind === "automod" && action === "toggle") {
      await prisma.guildConfig.update({ where: { id: guildId }, data: { automodEnabled: !config.automodEnabled } });
    } else if (kind === "automod" && action === "invites") {
      await prisma.guildConfig.update({ where: { id: guildId }, data: { automodBlockInvites: !config.automodBlockInvites } });
    } else if (kind === "ai" && action === "toggle") {
      await prisma.guildConfig.update({ where: { id: guildId }, data: { aiEnabled: !config.aiEnabled } });
    } else if (kind === "safety" && action === "raid") {
      await prisma.guildConfig.update({ where: { id: guildId }, data: { raidProtectionEnabled: !config.raidProtectionEnabled } });
    } else if (kind === "safety" && action === "nuke") {
      await prisma.guildConfig.update({ where: { id: guildId }, data: { antiNukeEnabled: !config.antiNukeEnabled } });
    } else return false;
  } else return false;

  await interaction.update({ components: [await panelEmbed(guildId, kind), ...panelRows(kind)], flags: MessageFlags.IsComponentsV2 });
  return true;
}
