import { EmbedBuilder, PermissionFlagsBits, type ChatInputCommandInteraction, type Message } from "discord.js";
import { prisma } from "../index.js";

const recentMessages = new Map<string, { content: string; count: number; timestamp: number }>();

function reasonOf(interaction: ChatInputCommandInteraction): string {
  return interaction.options.getString("reason") || `Action by ${interaction.user.tag}`;
}

export async function handleModeration(interaction: ChatInputCommandInteraction): Promise<void> {
  const guild = interaction.guild;
  if (!guild) { await interaction.reply({ content: "This command can only be used in a server.", ephemeral: true }); return; }
  const command = interaction.commandName;
  const target = interaction.options.getUser("user", true);
  const reason = reasonOf(interaction);

  if (command === "warn") {
    await prisma.moderationCase.create({ data: { guildId: guild.id, targetId: target.id, moderatorId: interaction.user.id, action: "WARN", reason } });
    await interaction.reply({ content: `Warning recorded for <@${target.id}>. Reason: ${reason}`, ephemeral: true });
  } else {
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

  const settings = await prisma.guildConfig.findUnique({ where: { id: guild.id } });
  if (settings?.logChannelId) {
    const channel = await guild.channels.fetch(settings.logChannelId).catch(() => null);
    if (channel?.isTextBased() && "send" in channel) {
      const embed = new EmbedBuilder().setColor(0x8fc9ff).setTitle(`Moderation: ${command.toUpperCase()}`)
        .addFields(
          { name: "Target", value: `<@${target.id}> (${target.id})`, inline: true },
          { name: "Moderator", value: `<@${interaction.user.id}>`, inline: true },
          { name: "Reason", value: reason.slice(0, 1024) }
        ).setTimestamp();
      await channel.send({ embeds: [embed] }).catch(() => undefined);
    }
  }
}

export async function handleAutomod(message: Message): Promise<void> {
  if (!message.guild || message.author.bot || !message.member) return;
  if (message.member.permissions.has(PermissionFlagsBits.ManageMessages)) return;
  const settings = await prisma.guildConfig.findUnique({ where: { id: message.guild.id } });
  if (settings?.automodEnabled === false) return;
  const content = message.content;
  const invite = (settings?.automodBlockInvites ?? true) && /(?:discord\.gg\/|discord(?:app)?\.com\/invite\/)/i.test(content);
  const mentionLimit = settings?.automodMentionLimit ?? 6;
  const mentionSpam = message.mentions.users.size >= mentionLimit || message.mentions.everyone;
  const repeated = content.length >= 12 && /(.)\\1{11,}/i.test(content);
  const key = `${message.guild.id}:${message.author.id}`;
  const previous = recentMessages.get(key);
  const now = Date.now();
  const sameMessageSpam = Boolean(previous && previous.content === content && now - previous.timestamp <= 8000 && previous.count >= 3);
  if (previous && previous.content === content && now - previous.timestamp <= 8000) {
    recentMessages.set(key, { content, count: previous.count + 1, timestamp: now });
  } else {
    recentMessages.set(key, { content, count: 1, timestamp: now });
  }
  if (recentMessages.size > 10000) recentMessages.delete(recentMessages.keys().next().value as string);
  if (!invite && !mentionSpam && !repeated && !sameMessageSpam) return;

  await message.delete().catch(() => undefined);
  const seconds = settings?.automodTimeoutSeconds ?? 60;
  await message.member.timeout(seconds * 1000, "Polaris SMP automod: spam/invite filter").catch(() => undefined);
  if (settings?.logChannelId) {
    const channel = await message.guild.channels.fetch(settings.logChannelId).catch(() => null);
    if (channel?.isTextBased() && "send" in channel) {
      await channel.send({
        embeds: [new EmbedBuilder().setColor(0xe0a14b).setTitle("Automod action")
          .setDescription(`Removed a message from <@${message.author.id}> in <#${message.channelId}>.`)
          .addFields({ name: "Action", value: `Message deleted; timeout ${seconds}s` })
          .setTimestamp()]
      }).catch(() => undefined);
    }
  }
}
