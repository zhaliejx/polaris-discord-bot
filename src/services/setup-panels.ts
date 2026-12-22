import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelSelectMenuBuilder, ChannelType,
  EmbedBuilder, PermissionFlagsBits, RoleSelectMenuBuilder, type ChatInputCommandInteraction,
  type ButtonInteraction, type ChannelSelectMenuInteraction, type RoleSelectMenuInteraction
} from "discord.js";
import { prisma } from "../database/client.js";

type SetupKind = "ticket" | "j2c" | "welcome" | "suggestions" | "logs" | "automod" | "ai";
type SetupInteraction = ButtonInteraction | ChannelSelectMenuInteraction | RoleSelectMenuInteraction;

const accent = 0xff8a4c;
const titles: Record<SetupKind, string> = {
  ticket: "Ticket system",
  j2c: "Join-to-create voice",
  welcome: "Welcome messages",
  suggestions: "Community suggestions",
  logs: "Server logs",
  automod: "Auto moderation",
  ai: "AI assistant"
};

async function ensureConfig(guildId: string) {
  return prisma.guildConfig.upsert({ where: { id: guildId }, create: { id: guildId }, update: {} });
}

async function panelEmbed(guildId: string, kind: SetupKind): Promise<EmbedBuilder> {
  const config = await ensureConfig(guildId);
  const j2c = kind === "j2c" ? await prisma.tempVoiceConfig.findUnique({ where: { guildId } }) : null;
  const embed = new EmbedBuilder().setColor(accent).setTitle(titles[kind])
    .setDescription("Manage this feature independently. Changes are saved as soon as you make a selection.");
  if (kind === "ticket") embed.addFields(
    { name: "Ticket category", value: config.ticketCategoryId ? "<#" + config.ticketCategoryId + ">" : "Not configured", inline: true },
    { name: "Support staff", value: config.staffRoleId ? "<@&" + config.staffRoleId + ">" : "Not configured", inline: true },
    { name: "Publish", value: "Use /ticket-panel to publish the public ticket entry panel in a channel.", inline: false }
  );
  if (kind === "j2c") embed.addFields(
    { name: "Trigger voice channel", value: j2c ? "<#" + j2c.channelId + ">" : "Not configured", inline: true },
    { name: "Room category", value: j2c?.categoryId ? "<#" + j2c.categoryId + ">" : "Server default", inline: true }
  );
  if (kind === "welcome") embed.addFields({ name: "Destination", value: config.welcomeChannelId ? "<#" + config.welcomeChannelId + ">" : "Not configured" });
  if (kind === "suggestions") embed.addFields({ name: "Destination", value: config.suggestionChannelId ? "<#" + config.suggestionChannelId + ">" : "Not configured" });
  if (kind === "logs") embed.addFields({ name: "Log channel", value: config.logChannelId ? "<#" + config.logChannelId + ">" : "Not configured" });
  if (kind === "automod") embed.addFields(
    { name: "Protection", value: config.automodEnabled ? "Enabled" : "Disabled", inline: true },
    { name: "Invite filter", value: config.automodBlockInvites ? "Enabled" : "Disabled", inline: true },
    { name: "Mention threshold", value: String(config.automodMentionLimit), inline: true },
    { name: "Timeout", value: config.automodTimeoutSeconds + " seconds", inline: true }
  );
  if (kind === "ai") embed.addFields(
    { name: "Assistant", value: config.aiEnabled ? "Enabled" : "Disabled", inline: true },
    { name: "System prompt", value: config.aiSystemPrompt ? "Custom prompt saved" : "Using default prompt", inline: true }
  ).setFooter({ text: "Use /ai-setup with the system_prompt option to update the assistant's instructions." });
  return embed;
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
  return rows;
}

export async function showSetupPanel(interaction: ChatInputCommandInteraction, kind: SetupKind): Promise<void> {
  if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "Manage Server permission is required to open this configuration panel.", ephemeral: true });
    return;
  }
  await interaction.reply({ embeds: [await panelEmbed(interaction.guildId, kind)], components: panelRows(kind), ephemeral: true });
}

export async function handleSetupPanelInteraction(interaction: SetupInteraction): Promise<boolean> {
  if (!interaction.customId.startsWith("setup:")) return false;
  if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "Manage Server permission is required to change these settings.", ephemeral: true });
    return true;
  }
  const [, kindRaw, action] = interaction.customId.split(":");
  const kind = kindRaw as SetupKind;
  if (!(kind in titles)) return false;
  const guildId = interaction.guildId;
  const config = await ensureConfig(guildId);

  if (interaction.isChannelSelectMenu()) {
    const channelId = interaction.values[0];
    if (kind === "ticket" && action === "category") await prisma.guildConfig.update({ where: { id: guildId }, data: { ticketCategoryId: channelId } });
    else if (kind === "j2c" && action === "trigger") {
      const current = await prisma.tempVoiceConfig.findUnique({ where: { guildId } });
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
    await prisma.guildConfig.update({ where: { id: guildId }, data: { staffRoleId: interaction.values[0] } });
  } else if (interaction.isButton()) {
    if (kind === "j2c" && action === "disable") {
      await prisma.tempVoiceConfig.deleteMany({ where: { guildId } });
    } else if (kind === "automod" && action === "toggle") {
      await prisma.guildConfig.update({ where: { id: guildId }, data: { automodEnabled: !config.automodEnabled } });
    } else if (kind === "automod" && action === "invites") {
      await prisma.guildConfig.update({ where: { id: guildId }, data: { automodBlockInvites: !config.automodBlockInvites } });
    } else if (kind === "ai" && action === "toggle") {
      await prisma.guildConfig.update({ where: { id: guildId }, data: { aiEnabled: !config.aiEnabled } });
    } else return false;
  } else return false;

  await interaction.update({ embeds: [await panelEmbed(guildId, kind)], components: panelRows(kind) });
  return true;
}
