import { AuditLogEvent, GuildMember, PermissionFlagsBits, type ChatInputCommandInteraction } from "discord.js";
import { prisma } from "../index.js";

function reasonOf(interaction: ChatInputCommandInteraction): string {
  return interaction.options.getString("reason") || `Action by ${interaction.user.tag}`;
}

export async function handleModeration(interaction: ChatInputCommandInteraction): Promise<void> {
  const guild = interaction.guild;
  if (!guild) { await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true }); return; }
  const command = interaction.commandName;
  const target = interaction.options.getUser("user", true);
  const reason = reasonOf(interaction);
  const me = guild.members.me;
  if (!me) { await interaction.reply({ content: "I couldn't verify my server permissions.", ephemeral: true }); return; }

  if (command === "warn") {
    await prisma.moderationCase.create({ data: { guildId: guild.id, targetId: target.id, moderatorId: interaction.user.id, action: "WARN", reason } });
    await interaction.reply({ content: `Warn recorded for <@${target.id}>. Reason: ${reason}`, ephemeral: true });
    return;
  }

  const member = await guild.members.fetch(target.id).catch(() => null);
  if (command === "kick") {
    if (!member) { await interaction.reply({ content: "That member is not in this server.", ephemeral: true }); return; }
    if (!member.kickable) { await interaction.reply({ content: "I cannot kick this member. Check my role position and Kick Members permission.", ephemeral: true }); return; }
    await member.kick(reason);
  } else if (command === "ban") {
    if (member && !member.bannable) { await interaction.reply({ content: "I cannot ban this member. Check my role position and Ban Members permission.", ephemeral: true }); return; }
    await guild.members.ban(target.id, { reason });
  } else if (command === "timeout") {
    if (!member) { await interaction.reply({ content: "That member is not in this server.", ephemeral: true }); return; }
    if (!member.moderatable) { await interaction.reply({ content: "I cannot timeout this member. Check my role position and Moderate Members permission.", ephemeral: true }); return; }
    const minutes = interaction.options.getInteger("minutes", true);
    await member.timeout(minutes * 60_000, reason);
  } else if (command === "unban") {
    await guild.members.unban(target.id, reason);
  }

  await prisma.moderationCase.create({
    data: { guildId: guild.id, targetId: target.id, moderatorId: interaction.user.id, action: command.toUpperCase(), reason }
  });
  await interaction.reply({ content: `Successfully executed ${command} for <@${target.id}>. Reason: ${reason}`, ephemeral: true });
}

export async function handleAutomod(message: import("discord.js").Message): Promise<void> {
  if (!message.guild || message.author.bot || !message.member) return;
  const configRow = await prisma.guildConfig.findUnique({ where: { id: message.guild.id } });
  const content = message.content;
  const invite = /(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)/i.test(content);
  const mentionSpam = message.mentions.users.size >= 6;
  const repeated = content.length >= 12 && /(.)\1{11,}/i.test(content);
  const blocked = invite || mentionSpam || repeated;
  if (!blocked) return;
  if (!message.member.moderatable) return;
  await message.delete().catch(() => undefined);
  await message.member.timeout(60_000, "Polaris SMP automod: spam/invite filter").catch(() => undefined);
  const logId = configRow?.logChannelId;
  if (logId) {
    const channel = await message.guild.channels.fetch(logId).catch(() => null);
    if (channel?.isTextBased() && "send" in channel) {
      await channel.send({ content: `Automod action: removed a message from <@${message.author.id}> in <#${message.channelId}> (1 minute timeout).` }).catch(() => undefined);
    }
  }
}
