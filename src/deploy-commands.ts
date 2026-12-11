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
  new SlashCommandBuilder().setName("suggest").setDescription("Submit a community suggestion.")
    .addStringOption((o) => o.setName("content").setDescription("Your suggestion").setRequired(true).setMaxLength(1500)),
  new SlashCommandBuilder().setName("setwelcome").setDescription("Set the member welcome channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("channel").setDescription("Welcome channel").addChannelTypes(ChannelType.GuildText).setRequired(true)),
  new SlashCommandBuilder().setName("setsuggestions").setDescription("Set the community suggestions channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("channel").setDescription("Suggestion channel").addChannelTypes(ChannelType.GuildText).setRequired(true)),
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
  new SlashCommandBuilder().setName("setticketstaffrole").setDescription("Set the role that can view support tickets.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addRoleOption((o) => o.setName("role").setDescription("Support staff role").setRequired(true)),
  new SlashCommandBuilder().setName("setticketcategory").setDescription("Set the category used for new tickets.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addChannelOption((o) => o.setName("category").setDescription("Ticket category").addChannelTypes(ChannelType.GuildCategory).setRequired(true)),
  new SlashCommandBuilder().setName("aisettings").setDescription("Configure the Polaris AI assistant.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption((o) => o.setName("enabled").setDescription("Enable or disable AI").setRequired(true))
    .addStringOption((o) => o.setName("system_prompt").setDescription("Custom system prompt").setMaxLength(3000)),
  new SlashCommandBuilder().setName("automod").setDescription("Configure the server automod filters.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .addBooleanOption((o) => o.setName("enabled").setDescription("Enable automod").setRequired(true))
    .addBooleanOption((o) => o.setName("block_invites").setDescription("Delete Discord invite links"))
    .addIntegerOption((o) => o.setName("mention_limit").setDescription("Mention spam threshold (2–20)").setMinValue(2).setMaxValue(20))
    .addIntegerOption((o) => o.setName("timeout_seconds").setDescription("Automod timeout (10–3600 seconds)").setMinValue(10).setMaxValue(3600)),
  new SlashCommandBuilder().setName("play").setDescription("Play a SoundCloud track or search.")
    .addStringOption((o) => o.setName("query").setDescription("SoundCloud URL or search phrase").setRequired(true).setMaxLength(500)),
  new SlashCommandBuilder().setName("skip").setDescription("Skip the current track."),
  new SlashCommandBuilder().setName("warnings").setDescription("View recorded warnings for a member.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers)
    .addUserOption((o) => o.setName("user").setDescription("Member to inspect").setRequired(true)),
  new SlashCommandBuilder().setName("purge").setDescription("Delete up to 100 recent messages.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages)
    .addIntegerOption((o) => o.setName("amount").setDescription("Number of messages (2–100)").setMinValue(2).setMaxValue(100).setRequired(true)),
  new SlashCommandBuilder().setName("lock").setDescription("Lock the current text channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder().setName("unlock").setDescription("Unlock the current text channel.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),
  new SlashCommandBuilder().setName("slowmode").setDescription("Set channel slowmode.")
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .addIntegerOption((o) => o.setName("seconds").setDescription("Seconds between messages (0–21600)").setMinValue(0).setMaxValue(21600).setRequired(true)),
  new SlashCommandBuilder().setName("stop").setDescription("Stop playback and leave voice."),
  new SlashCommandBuilder().setName("pause").setDescription("Pause playback."),
  new SlashCommandBuilder().setName("resume").setDescription("Resume playback."),
  new SlashCommandBuilder().setName("volume").setDescription("Set playback volume.")
    .addIntegerOption((o) => o.setName("percent").setDescription("Volume from 1 to 100").setMinValue(1).setMaxValue(100).setRequired(true))
].map((command) => command.toJSON());

const rest = new REST({ version: "10" }).setToken(config.DISCORD_TOKEN);
if (config.DISCORD_GUILD_ID) {
  await rest.put(Routes.applicationGuildCommands(config.DISCORD_CLIENT_ID, config.DISCORD_GUILD_ID), { body: commands });
  console.log("Guild commands deployed.");
} else {
  await rest.put(Routes.applicationCommands(config.DISCORD_CLIENT_ID), { body: commands });
  console.log("Global commands deployed. Global command updates can take time to appear.");
}
