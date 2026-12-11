import {
  REST, Routes, SlashCommandBuilder, PermissionFlagsBits, ChannelType
} from "discord.js";
import { config } from "./config.js";

const moderation = (name: string, description: string, permission: bigint) =>
  new SlashCommandBuilder().setName(name).setDescription(description)
    .setDefaultMemberPermissions(permission)
    .addUserOption((option) => option.setName("user").setDescription("Target member").setRequired(true))
    .addStringOption((option) => option.setName("reason").setDescription("Reason for this action").setMaxLength(500));

const commands = [
  new SlashCommandBuilder().setName("ping").setDescription("Check bot latency."),
  new SlashCommandBuilder().setName("server").setDescription("Show Polaris SMP Java server status."),
  new SlashCommandBuilder().setName("help").setDescription("Show available Polaris bot features."),
  new SlashCommandBuilder().setName("ai").setDescription("Ask the Polaris AI assistant.")
    .addStringOption((o) => o.setName("prompt").setDescription("What would you like to ask?").setRequired(true).setMaxLength(1500)),
  new SlashCommandBuilder().setName("ticket").setDescription("Open a private support ticket.")
    .addStringOption((o) => o.setName("subject").setDescription("Brief ticket subject").setMaxLength(100)),
  moderation("warn", "Record a warning for a member.", PermissionFlagsBits.ModerateMembers),
  moderation("kick", "Kick a member.", PermissionFlagsBits.KickMembers),
  moderation("ban", "Ban a user.", PermissionFlagsBits.BanMembers),
  moderation("unban", "Unban a user by selecting their account.", PermissionFlagsBits.BanMembers),
  new SlashCommandBuilder().setName("timeout").setDescription("Timeout a member.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Target member").setRequired(true))
    .addIntegerOption((o) => o.setName("minutes").setDescription("Timeout duration (1–40320 minutes)").setMinValue(1).setMaxValue(40320).setRequired(true))
    .addStringOption((o) => o.setName("reason").setDescription("Reason").setMaxLength(500)),
  new SlashCommandBuilder().setName("setlogs").setDescription("Set the moderation and automod log channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("channel").setDescription("Text channel for logs").addChannelTypes(ChannelType.GuildText).setRequired(true)),
  new SlashCommandBuilder().setName("setticketcategory").setDescription("Set the category used for new tickets.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("category").setDescription("Ticket category").addChannelTypes(ChannelType.GuildCategory).setRequired(true)),
  new SlashCommandBuilder().setName("aisettings").setDescription("Configure the Polaris AI assistant.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption((o) => o.setName("enabled").setDescription("Enable or disable AI").setRequired(true))
    .addStringOption((o) => o.setName("system_prompt").setDescription("Custom system prompt").setMaxLength(3000))
].map((command) => command.toJSON());

const rest = new REST({ version: "10" }).setToken(config.DISCORD_TOKEN);
if (config.DISCORD_GUILD_ID) {
  await rest.put(Routes.applicationGuildCommands(config.DISCORD_CLIENT_ID, config.DISCORD_GUILD_ID), { body: commands });
  console.log("Guild commands deployed.");
} else {
  await rest.put(Routes.applicationCommands(config.DISCORD_CLIENT_ID), { body: commands });
  console.log("Global commands deployed. Global command updates can take time to appear.");
}
