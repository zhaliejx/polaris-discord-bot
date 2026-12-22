import {
  ActionRowBuilder, AttachmentBuilder, ButtonBuilder, ButtonStyle, ChannelType,
  ContainerBuilder, MessageFlags, PermissionFlagsBits, TextDisplayBuilder,
  type ChatInputCommandInteraction, type ButtonInteraction, type TextChannel,
  type Guild, type User
} from "discord.js";
import { polarisPanel } from "./components.js";
import { getAppEmoji, getApplicationEmojiId } from "./emojis.js";
import { prisma } from "../index.js";

const SUNSET = 0xff8a4c;

async function provisionTicket(guild: Guild, opener: User, subject: string | null, botUserId: string): Promise<TextChannel> {
  const existing = await prisma.ticket.findFirst({
    where: { guildId: guild.id, openerId: opener.id, status: "OPEN" }
  });
  if (existing) {
    const channel = await guild.channels.fetch(existing.channelId).catch(() => null);
    if (channel?.type === ChannelType.GuildText) return channel;
    await prisma.ticket.update({ where: { id: existing.id }, data: { status: "MISSING" } });
  }

  const settings = await prisma.guildConfig.findUnique({ where: { id: guild.id } });
  const overwrites = [
    { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
    { id: opener.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
    { id: botUserId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels] },
    ...(settings?.staffRoleId ? [{ id: settings.staffRoleId, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }] : [])
  ];
  const channel = await guild.channels.create({
    name: `ticket-${opener.username.toLowerCase().replace(/[^a-z0-9-]/g, "").slice(0, 16) || "member"}`,
    type: ChannelType.GuildText,
    ...(settings?.ticketCategoryId ? { parent: settings.ticketCategoryId } : {}),
    permissionOverwrites: overwrites
  });
  await prisma.ticket.create({
    data: { guildId: guild.id, channelId: channel.id, openerId: opener.id, subject }
  });
  const claimButton = new ButtonBuilder().setCustomId("ticket:claim").setLabel("Claim").setStyle(ButtonStyle.Secondary);
  const closeButton = new ButtonBuilder().setCustomId("ticket:close").setLabel("Close").setStyle(ButtonStyle.Danger);
  const lockEmoji = getApplicationEmojiId("lock");
  if (lockEmoji) closeButton.setEmoji({ id: lockEmoji });
  const controls = new ActionRowBuilder<ButtonBuilder>().addComponents(claimButton, closeButton);
  const panel = new ContainerBuilder().setAccentColor(SUNSET)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `## ${getAppEmoji("ticket", "🎫")} Solara Support\nHello <@${opener.id}>. A support team member will be with you shortly.\n\n**Subject:** ${subject ? subject.replace(/@/g, "@\\u200b") : "Not provided"}\n${settings?.staffRoleId ? `**Support team:** <@${settings.staffRoleId}>\n` : ""}Please describe your issue below. Use the button when your ticket is resolved.`
    ));
  await channel.send({ components: [panel, controls], flags: MessageFlags.IsComponentsV2 });
  return channel;
}

export async function createTicket(interaction: ChatInputCommandInteraction): Promise<void> {
  const guild = interaction.guild;
  if (!guild) { await interaction.reply({ content: "Use this command inside a server.", ephemeral: true }); return; }
  const channel = await provisionTicket(guild, interaction.user, interaction.options.getString("subject"), interaction.client.user.id);
  await interaction.reply({ content: `Your ticket is ready: <#${channel.id}>`, ephemeral: true });
}

export async function postTicketPanel(interaction: ChatInputCommandInteraction): Promise<void> {
  if (!interaction.guild || !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({ content: "Manage Server permission is required to publish a ticket panel.", ephemeral: true });
    return;
  }
  const target = interaction.options.getChannel("channel", true);
  if (target.type !== ChannelType.GuildText || !("send" in target)) {
    await interaction.reply({ content: "Choose a server text channel.", ephemeral: true });
    return;
  }
  const button = new ButtonBuilder().setCustomId("ticket:create").setLabel("Create a ticket").setStyle(ButtonStyle.Primary);
  const ticketEmoji = getApplicationEmojiId("ticket");
  if (ticketEmoji) button.setEmoji({ id: ticketEmoji });
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(button);
  const panel = new ContainerBuilder().setAccentColor(SUNSET)
    .addTextDisplayComponents(new TextDisplayBuilder().setContent(
      `## ${getAppEmoji("ticket", "🎫")} Solara Support Center\nNeed help from the team? Open a private support ticket using the button below.\n\nPlease include a clear subject and explain your issue after the channel is created. A staff member will respond as soon as possible.`
    ));
  const posted = await target.send({ components: [panel, row], flags: MessageFlags.IsComponentsV2 });
  await interaction.reply({ content: `Ticket panel published in <#${posted.channelId}>.`, ephemeral: true });
}

export async function createTicketFromPanel(interaction: ButtonInteraction): Promise<void> {
  if (!interaction.guild || !interaction.client.user) {
    await interaction.reply({ content: "Tickets can only be opened inside a server.", ephemeral: true });
    return;
  }
  await interaction.deferReply({ ephemeral: true });
  try {
    const channel = await provisionTicket(interaction.guild, interaction.user, null, interaction.client.user.id);
    await interaction.editReply(`Your ticket is ready: <#${channel.id}>`);
  } catch (error) {
    await interaction.editReply("I couldn't create your ticket. Please check the bot's channel permissions and try again.");
    throw error;
  }
}

export async function closeTicket(interaction: ButtonInteraction): Promise<void> {
  const ticket = await prisma.ticket.findUnique({ where: { channelId: interaction.channelId } });
  if (!ticket || ticket.status !== "OPEN") {
    await interaction.reply({ content: "This ticket is already closed or is not registered.", ephemeral: true });
    return;
  }
  const settings = await prisma.guildConfig.findUnique({ where: { id: ticket.guildId } });
  const member = interaction.guild ? await interaction.guild.members.fetch(interaction.user.id).catch(() => null) : null;
  const isConfiguredStaff = Boolean(settings?.staffRoleId && member?.roles.cache.has(settings.staffRoleId));
  if (interaction.user.id !== ticket.openerId && !isConfiguredStaff && !interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) {
    await interaction.reply({ content: "Only the ticket opener or configured support staff can close this ticket.", ephemeral: true });
    return;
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
          components: [polarisPanel(`## Ticket transcript\nTicket <#${ticket.channelId}> was closed by <@${interaction.user.id}>.`, SUNSET)],
          flags: MessageFlags.IsComponentsV2,
          files: [new AttachmentBuilder(Buffer.from(transcript, "utf8"), { name: `ticket-${ticket.id}.txt` })]
        }).catch(()=>undefined);
      }
    }
  }
  await prisma.ticket.update({ where: { channelId: interaction.channelId }, data: { status: "CLOSED", closedBy: interaction.user.id, closedAt: new Date() } });
  const controls = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder().setCustomId("ticket:reopen").setLabel("Reopen").setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId("ticket:delete").setLabel("Delete ticket").setStyle(ButtonStyle.Danger)
  );
  await interaction.reply({ content: "Ticket closed. Staff can reopen or delete it using the controls below.", components: [controls] });
  if (interaction.channel?.type === ChannelType.GuildText) {
    const channel = interaction.channel as TextChannel;
    await channel.setName(`closed-${channel.name}`.slice(0, 100)).catch(() => undefined);
    await channel.permissionOverwrites.edit(ticket.openerId, { SendMessages: false }).catch(() => undefined);
  }
}


async function isTicketStaff(interaction: ButtonInteraction, guildId: string): Promise<boolean> {
  if (interaction.memberPermissions?.has(PermissionFlagsBits.ManageChannels)) return true;
  const settings = await prisma.guildConfig.findUnique({ where: { id: guildId } });
  if (!settings?.staffRoleId || !interaction.guild) return false;
  const member = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
  return Boolean(member?.roles.cache.has(settings.staffRoleId));
}

export async function claimTicket(interaction: ButtonInteraction): Promise<void> {
  const ticket = await prisma.ticket.findUnique({ where: { channelId: interaction.channelId } });
  if (!ticket || ticket.status !== "OPEN" || !interaction.channel || interaction.channel.type !== ChannelType.GuildText) {
    await interaction.reply({ content: "This is not an open ticket.", ephemeral: true });
    return;
  }
  if (!await isTicketStaff(interaction, ticket.guildId)) {
    await interaction.reply({ content: "Only configured support staff can claim tickets.", ephemeral: true });
    return;
  }
  const topic = interaction.channel.topic ?? "";
  if (topic.startsWith("solara-ticket-claimed:")) {
    await interaction.reply({ content: "This ticket has already been claimed.", ephemeral: true });
    return;
  }
  await interaction.channel.setTopic(("solara-ticket-claimed:" + interaction.user.id).slice(0, 1024));
  await interaction.reply({ content: "Ticket claimed by <@" + interaction.user.id + ">." });
}

export async function reopenTicket(interaction: ButtonInteraction): Promise<void> {
  const ticket = await prisma.ticket.findUnique({ where: { channelId: interaction.channelId } });
  if (!ticket || ticket.status !== "CLOSED" || !interaction.guild || !interaction.channel || interaction.channel.type !== ChannelType.GuildText) {
    await interaction.reply({ content: "This ticket cannot be reopened.", ephemeral: true });
    return;
  }
  if (!await isTicketStaff(interaction, ticket.guildId)) {
    await interaction.reply({ content: "Only configured support staff can reopen tickets.", ephemeral: true });
    return;
  }
  await prisma.ticket.update({ where: { id: ticket.id }, data: { status: "OPEN", closedBy: null, closedAt: null } });
  await interaction.channel.setName(("ticket-" + interaction.channel.name.replace(/^closed-/, "")).slice(0, 100));
  await interaction.channel.permissionOverwrites.edit(ticket.openerId, { SendMessages: true });
  await interaction.reply({ content: "Ticket reopened. The opener can reply again." });
}

export async function deleteTicket(interaction: ButtonInteraction): Promise<void> {
  const ticket = await prisma.ticket.findUnique({ where: { channelId: interaction.channelId } });
  if (!ticket || !interaction.guild || !interaction.channel || interaction.channel.type !== ChannelType.GuildText) {
    await interaction.reply({ content: "This ticket cannot be deleted.", ephemeral: true });
    return;
  }
  if (!await isTicketStaff(interaction, ticket.guildId)) {
    await interaction.reply({ content: "Only configured support staff can delete tickets.", ephemeral: true });
    return;
  }
  await interaction.deferReply({ ephemeral: true });
  const transcript = await prisma.ticketTranscript.findUnique({ where: { ticketId: ticket.id } });
  if (transcript) {
    const opener = await interaction.client.users.fetch(ticket.openerId).catch(() => null);
    if (opener) {
      await opener.send({ content: "Your Solara support ticket has been deleted. Here is its transcript.", files: [new AttachmentBuilder(Buffer.from(transcript.content, "utf8"), { name: "solara-ticket-" + ticket.id + ".txt" })] }).catch(() => undefined);
    }
  }
  await interaction.editReply("Deleting this ticket channel.");
  await interaction.channel.delete("Support ticket deleted by " + interaction.user.tag);
}


async function currentTicket(interaction: ChatInputCommandInteraction) {
  if (!interaction.guildId) return null;
  return prisma.ticket.findUnique({ where: { channelId: interaction.channelId } });
}

export async function addTicketMember(interaction: ChatInputCommandInteraction): Promise<void> {
  const ticket = await currentTicket(interaction);
  if (!ticket || ticket.status !== "OPEN" || !interaction.channel || interaction.channel.type !== ChannelType.GuildText) {
    await interaction.reply({ content: "Use this command inside an open ticket.", ephemeral: true }); return;
  }
  if (!await isTicketStaff(interaction as unknown as ButtonInteraction, ticket.guildId)) {
    await interaction.reply({ content: "Only configured support staff can manage ticket members.", ephemeral: true }); return;
  }
  const user = interaction.options.getUser("user", true);
  await interaction.channel.permissionOverwrites.edit(user.id, {
    ViewChannel: true, SendMessages: true, ReadMessageHistory: true, AttachFiles: true
  });
  await interaction.reply({ content: "<@" + user.id + "> has been added to this ticket." });
}

export async function removeTicketMember(interaction: ChatInputCommandInteraction): Promise<void> {
  const ticket = await currentTicket(interaction);
  if (!ticket || ticket.status !== "OPEN" || !interaction.channel || interaction.channel.type !== ChannelType.GuildText) {
    await interaction.reply({ content: "Use this command inside an open ticket.", ephemeral: true }); return;
  }
  if (!await isTicketStaff(interaction as unknown as ButtonInteraction, ticket.guildId)) {
    await interaction.reply({ content: "Only configured support staff can manage ticket members.", ephemeral: true }); return;
  }
  const user = interaction.options.getUser("user", true);
  if (user.id === ticket.openerId || user.id === interaction.client.user?.id) {
    await interaction.reply({ content: "The ticket opener and bot cannot be removed.", ephemeral: true }); return;
  }
  await interaction.channel.permissionOverwrites.delete(user.id).catch(() => undefined);
  await interaction.reply({ content: "<@" + user.id + "> has been removed from this ticket." });
}

export async function sendTicketTranscript(interaction: ChatInputCommandInteraction): Promise<void> {
  const ticket = await currentTicket(interaction);
  if (!ticket || !interaction.guild || !interaction.channel || interaction.channel.type !== ChannelType.GuildText) {
    await interaction.reply({ content: "Use this command inside a ticket channel.", ephemeral: true }); return;
  }
  if (!await isTicketStaff(interaction as unknown as ButtonInteraction, ticket.guildId)) {
    await interaction.reply({ content: "Only configured support staff can generate ticket transcripts.", ephemeral: true }); return;
  }
  await interaction.deferReply({ ephemeral: true });
  const messages = await interaction.channel.messages.fetch({ limit: 100 });
  const transcript = [...messages.values()].sort((a,b)=>a.createdTimestamp-b.createdTimestamp).map(m =>
    "[" + new Date(m.createdTimestamp).toISOString() + "] " + m.author.tag + ": " + m.content +
    (m.attachments.size ? " | Attachments: " + [...m.attachments.values()].map(a=>a.url).join(", ") : "")
  ).join("\n");
  const file = new AttachmentBuilder(Buffer.from(transcript || "No messages.", "utf8"), { name: "solara-ticket-" + ticket.id + ".txt" });
  await interaction.editReply({ content: "Ticket transcript generated.", files: [file] });
}

export async function showTicketInfo(interaction: ChatInputCommandInteraction): Promise<void> {
  const ticket = await currentTicket(interaction);
  if (!ticket) { await interaction.reply({ content: "This channel is not a registered ticket.", ephemeral: true }); return; }
  if (!await isTicketStaff(interaction as unknown as ButtonInteraction, ticket.guildId) && interaction.user.id !== ticket.openerId) {
    await interaction.reply({ content: "You cannot view this ticket's details.", ephemeral: true }); return;
  }
  await interaction.reply({ content: [
    "## Ticket details",
    "**Ticket ID:** " + ticket.id,
    "**Opener:** <@" + ticket.openerId + ">",
    "**Status:** " + ticket.status,
    "**Subject:** " + (ticket.subject || "Not provided"),
    "**Created:** <t:" + Math.floor(ticket.createdAt.getTime() / 1000) + ":F>",
    ticket.closedAt ? "**Closed:** <t:" + Math.floor(ticket.closedAt.getTime() / 1000) + ":F>" : ""
  ].filter(Boolean).join("\n"), ephemeral: true });
}
