import {
  ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, MessageFlags,
  PermissionFlagsBits, type ButtonInteraction, type ChatInputCommandInteraction, type GuildMember
} from "discord.js";
import { createPolarisCard } from "./cards.js";
import { randomUUID } from "node:crypto";
import { prisma } from "../index.js";

export async function postWelcome(member: GuildMember): Promise<void> {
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
