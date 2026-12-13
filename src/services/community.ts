import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, ContainerBuilder, MessageFlags, TextDisplayBuilder,
  PermissionFlagsBits, type ButtonInteraction, type ChatInputCommandInteraction, type GuildMember
} from "discord.js";
import { createPolarisCard } from "./cards.js";
import { randomUUID } from "node:crypto";
import { prisma } from "../index.js";
import { getAppEmoji, getApplicationEmojiId } from "./emojis.js";
import { isFeatureEnabled } from "./guild-features.js";

export async function postWelcome(member: GuildMember): Promise<void> {
  if (!await isFeatureEnabled(member.guild.id, "welcome")) return;
  const settings = await prisma.guildConfig.findUnique({ where: { id: member.guild.id } });
  if (!settings?.welcomeChannelId) return;
  const channel = await member.guild.channels.fetch(settings.welcomeChannelId).catch(() => null);
  if (!channel?.isTextBased() || !("send" in channel)) return;
  const card = await createPolarisCard({
    kind: "WELCOME",
    title: `Welcome, ${member.user.globalName ?? member.user.username}`,
    subtitle: "A new star has joined the Polaris community.",
    detail: `You are member #${member.guild.memberCount} · Read the rules and enjoy your stay.`,
    avatarUrl: member.user.displayAvatarURL({ extension: "png", size: 256 })
  });
  await channel.send({
    components: [card.container],
    files: [card.attachment],
    flags: card.flags,
    allowedMentions: { users: [member.id] }
  }).catch(() => undefined);
}

export async function createSuggestion(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guildId || !interaction.guild) {
    await interaction.reply({ content: "Suggestions can only be submitted inside a server.", ephemeral: true }); return;
  }
  const settings = await prisma.guildConfig.findUnique({ where: { id: interaction.guildId } });
  if (!settings?.suggestionChannelId) {
    await interaction.reply({ content: "Suggestions are not configured yet. Ask an administrator to run /setsuggestions.", ephemeral: true }); return;
  }
  const channel = await interaction.guild.channels.fetch(settings.suggestionChannelId).catch(() => null);
  if (!channel?.isTextBased() || !("send" in channel)) {
    await interaction.reply({ content: "The configured suggestion channel is unavailable.", ephemeral: true }); return;
  }
  await interaction.deferReply({ ephemeral: true });
  const content = interaction.options.getString("content", true);
  const pendingId = `pending:${randomUUID()}`;
  const record = await prisma.suggestion.create({
    data: { guildId: interaction.guildId, channelId: channel.id, messageId: pendingId, authorId: interaction.user.id, content }
  });
  const panel = new ContainerBuilder().setAccentColor(0x8fc9ff)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `## ${getAppEmoji("message_square")} New community suggestion\n${content}\n\n**Submitted by** <@${interaction.user.id}> · **Status** Pending review\n-# Suggestion #${record.id.slice(-6)}`
    ));
  const approveButton = new ButtonBuilder().setCustomId(`suggestion:approve:${record.id}`).setLabel("Approve").setStyle(ButtonStyle.Success);
  const rejectButton = new ButtonBuilder().setCustomId(`suggestion:reject:${record.id}`).setLabel("Decline").setStyle(ButtonStyle.Danger);
  const approveEmoji = getApplicationEmojiId("check_circle");
  const rejectEmoji = getApplicationEmojiId("x_circle");
  if (approveEmoji) approveButton.setEmoji({ id: approveEmoji });
  if (rejectEmoji) rejectButton.setEmoji({ id: rejectEmoji });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(approveButton, rejectButton);
  try {
    const message = await channel.send({ components: [panel, row], flags: MessageFlags.IsComponentsV2 });
    await prisma.suggestion.update({ where: { id: record.id }, data: { messageId: message.id } });
    await interaction.editReply("Your suggestion has been submitted for review.");
  } catch (error) {
    await prisma.suggestion.delete({ where: { id: record.id } }).catch(() => undefined);
    throw error;
  }
}

export async function handleSuggestionButton(interaction: ButtonInteraction): Promise<boolean> {
  if (!interaction.customId.startsWith("suggestion:")) return false;
  if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "Manage Server permission is required to review suggestions.", ephemeral: true }); return true;
  }
  const [, action, id] = interaction.customId.split(":");
  if (!id || (action !== "approve" && action !== "reject")) {
    await interaction.reply({ content: "This suggestion control is invalid.", ephemeral: true }); return true;
  }
  const suggestion = await prisma.suggestion.findFirst({ where: { id, guildId: interaction.guildId } });
  if (!suggestion || suggestion.status !== "PENDING") {
    await interaction.reply({ content: "This suggestion has already been reviewed or no longer exists.", ephemeral: true }); return true;
  }
  const status = action === "approve" ? "APPROVED" : "DECLINED";
  await prisma.suggestion.update({ where: { id }, data: { status } });
  const panel = new ContainerBuilder().setAccentColor(action === "approve" ? 0x55b987 : 0xd65b64)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `## ${getAppEmoji(action === "approve" ? "check_circle" : "x_circle")} Community suggestion\n${suggestion.content}\n\n**Submitted by** <@${suggestion.authorId}> · **Status** ${status} by <@${interaction.user.id}>`
    ));
  await interaction.update({ components: [panel] });
  return true;
}
