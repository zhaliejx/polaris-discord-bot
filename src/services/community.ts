import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder,
  PermissionFlagsBits, type ButtonInteraction, type ChatInputCommandInteraction, type GuildMember
} from "discord.js";
import { randomUUID } from "node:crypto";
import { prisma } from "../index.js";

export async function postWelcome(member: GuildMember): Promise<void> {
  const settings = await prisma.guildConfig.findUnique({ where: { id: member.guild.id } });
  if (!settings?.welcomeChannelId) return;
  const channel = await member.guild.channels.fetch(settings.welcomeChannelId).catch(() => null);
  if (!channel?.isTextBased() || !("send" in channel)) return;
  const embed = new EmbedBuilder().setColor(0x8fc9ff)
    .setTitle("Welcome to Polaris SMP")
    .setDescription(`Welcome <@${member.id}>. We're glad you're here. Please read the server rules and enjoy your stay.`)
    .setThumbnail(member.user.displayAvatarURL())
    .setFooter({ text: `${member.guild.name} · Member #${member.guild.memberCount}` })
    .setTimestamp();
  await channel.send({ embeds: [embed] }).catch(() => undefined);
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
  const embed = new EmbedBuilder().setColor(0x8fc9ff).setTitle("New community suggestion")
    .setDescription(content)
    .addFields({ name: "Submitted by", value: `<@${interaction.user.id}>`, inline: true }, { name: "Status", value: "Pending review", inline: true })
    .setFooter({ text: `Suggestion #${record.id.slice(-6)}` }).setTimestamp();
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId(`suggestion:approve:${record.id}`).setLabel("Approve").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId(`suggestion:reject:${record.id}`).setLabel("Decline").setStyle(ButtonStyle.Danger)
  );
  try {
    const message = await channel.send({ embeds: [embed], components: [row] });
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
  const embed = EmbedBuilder.from(interaction.message.embeds[0] ?? new EmbedBuilder())
    .setColor(action === "approve" ? 0x55b987 : 0xd65b64)
    .setFields(
      { name: "Submitted by", value: `<@${suggestion.authorId}>`, inline: true },
      { name: "Status", value: `${status} by <@${interaction.user.id}>`, inline: true }
    );
  await interaction.update({ embeds: [embed], components: [] });
  return true;
}
