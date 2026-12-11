import { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, PermissionFlagsBits, type ChatInputCommandInteraction, type ButtonInteraction, type TextChannel } from "discord.js";
import { prisma } from "../index.js";

export async function createTicket(interaction: ChatInputCommandInteraction): Promise<void> {
  const guild = interaction.guild;
  if (!guild) { await interaction.reply({ content: "Use this command inside a server.", ephemeral: true }); return; }
  const existing = await prisma.ticket.findFirst({ where: { guildId: guild.id, openerId: interaction.user.id, status: "OPEN" } });
  if (existing) { await interaction.reply({ content: `You already have an open ticket: <#${existing.channelId}>`, ephemeral: true }); return; }
  const settings = await prisma.guildConfig.findUnique({ where: { id: guild.id } });
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
    { id: interaction.client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels] },
    ...(settings?.staffRoleId ? [{ id: settings.staffRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }] : [])
  ];
  const channel = await guild.channels.create({
    name: `ticket-${interaction.user.username.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 16) || "member"}`,
    type: ChannelType.GuildText,
    ...(settings?.ticketCategoryId ? { parent: settings.ticketCategoryId } : {}),
    permissionOverwrites: overwrites
  });
  await prisma.ticket.create({ data: { guildId: guild.id, channelId: channel.id, openerId: interaction.user.id, subject: interaction.options.getString("subject") } });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("ticket:close").setLabel("Close ticket").setStyle(ButtonStyle.Danger)
  );
  await channel.send({
    content: `Hello <@${interaction.user.id}>. Support will be with you shortly. Please describe your issue.\n${settings?.staffRoleId ? `Support team: <@&${settings.staffRoleId}>\n` : ""}Use the button when the issue is resolved.`,
    components: [row]
  });
  await interaction.reply({ content: `Your ticket has been created: <#${channel.id}>`, ephemeral: true });
}

export async function closeTicket(interaction: ButtonInteraction): Promise<void> {
  const ticket = await prisma.ticket.findUnique({ where: { channelId: interaction.channelId } });
  if (!ticket || ticket.status !== "OPEN") { await interaction.reply({ content: "This ticket is already closed or is not registered.", ephemeral: true }); return; }
  const settings = await prisma.guildConfig.findUnique({ where: { id: ticket.guildId } });
  const member = interaction.guild ? await interaction.guild.members.fetch(interaction.user.id).catch(() => null) : null;
  const isConfiguredStaff = Boolean(settings?.staffRoleId && member?.roles.cache.has(settings.staffRoleId));
  if (interaction.user.id !== ticket.openerId && !isConfiguredStaff && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "Only the ticket opener or configured support staff can close this ticket.", ephemeral: true }); return;
  }
  await prisma.ticket.update({ where: { channelId: interaction.channelId }, data: { status: "CLOSED", closedBy: interaction.user.id, closedAt: new Date() } });
  await interaction.reply({ content: "Ticket closed. This channel will be archived shortly." });
  if (interaction.channel?.type === ChannelType.GuildText) {
    const channel = interaction.channel as TextChannel;
    await channel.setName(`closed-${channel.name}`.slice(0, 100)).catch(() => undefined);
    await channel.permissionOverwrites.edit(ticket.openerId, { SendMessages: false }).catch(() => undefined);
  }
}
