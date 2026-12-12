import { ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType, ContainerBuilder, MessageFlags, PermissionFlagsBits, TextDisplayBuilder, type ChatInputCommandInteraction, type ButtonInteraction, type TextChannel } from "discord.js";
import { polarisPanel } from "./components.js";
import { getAppEmoji, getApplicationEmojiId } from "./emojis.js";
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
  const closeButton = new ButtonBuilder().setCustomId("ticket:close").setLabel("Close ticket").setStyle(ButtonStyle.Danger);
  const lockEmoji = getApplicationEmojiId("lock");
  if (lockEmoji) closeButton.setEmoji({ id: lockEmoji });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(closeButton);
  const panel = new ContainerBuilder().setAccentColor(0x8fc9ff)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `${getAppEmoji("ticket")} ## Polaris Support\nHello <@${interaction.user.id}>. Support will be with you shortly. Please describe your issue.\n${settings?.staffRoleId ? `**Support team:** <@&${settings.staffRoleId}>\n` : ""}Use the button below when the issue is resolved.`
    ));
  await channel.send({ components: [panel, row], flags: MessageFlags.IsComponentsV2 });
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
  const channelForTranscript = interaction.channel?.type === ChannelType.GuildText ? interaction.channel as TextChannel : null;
  if (channelForTranscript) {
    const fetched = await channelForTranscript.messages.fetch({ limit: 100 }).catch(() => null);
    const transcript = fetched ? [...fetched.values()].sort((a,b)=>a.createdTimestamp-b.createdTimestamp).map(m =>
      `[${new Date(m.createdTimestamp).toISOString()}] ${m.author.tag}: ${m.content}${m.attachments.size ? " | Attachments: " + [...m.attachments.values()].map(a=>a.url).join(", ") : ""}`
    ).join("\n") : "Transcript unavailable: message history could not be fetched.";
    await prisma.ticketTranscript.upsert({
      where: { ticketId: ticket.id },
      create: { ticketId: ticket.id, guildId: ticket.guildId, channelId: ticket.channelId, content: transcript },
      update: { content: transcript }
    });
    if (settings?.logChannelId) {
      const logChannel = await interaction.guild?.channels.fetch(settings.logChannelId).catch(()=>null);
      if (logChannel?.isTextBased() && "send" in logChannel) {
        await logChannel.send({
          components: [polarisPanel(`## Ticket transcript\nTicket <#${ticket.channelId}> was closed by <@${interaction.user.id}>.`)], flags: MessageFlags.IsComponentsV2,
          files: [new AttachmentBuilder(Buffer.from(transcript, "utf8"), { name: `ticket-${ticket.id}.txt` })]
        }).catch(()=>undefined);
      }
    }
  }
  await prisma.ticket.update({ where: { channelId: interaction.channelId }, data: { status: "CLOSED", closedBy: interaction.user.id, closedAt: new Date() } });
  await interaction.reply({ content: "Ticket closed. This channel will be archived shortly." });
  if (interaction.channel?.type === ChannelType.GuildText) {
    const channel = interaction.channel as TextChannel;
    await channel.setName(`closed-${channel.name}`.slice(0, 100)).catch(() => undefined);
    await channel.permissionOverwrites.edit(ticket.openerId, { SendMessages: false }).catch(() => undefined);
  }
}
