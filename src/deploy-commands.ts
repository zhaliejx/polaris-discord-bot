import { REST, Routes, SlashCommandBuilder } from "discord.js";
import { config } from "./config.js";

const commands = [
  new SlashCommandBuilder().setName("ping").setDescription("Check bot latency."),
  new SlashCommandBuilder().setName("server").setDescription("Show Polaris SMP server status."),
  new SlashCommandBuilder().setName("help").setDescription("Show available Polaris bot features.")
].map((command) => command.toJSON());

const rest = new REST({ version: "10" }).setToken(config.DISCORD_TOKEN);

if (config.DISCORD_GUILD_ID) {
  await rest.put(Routes.applicationGuildCommands(config.DISCORD_CLIENT_ID, config.DISCORD_GUILD_ID), { body: commands });
  console.log("Guild commands deployed.");
} else {
  await rest.put(Routes.applicationCommands(config.DISCORD_CLIENT_ID), { body: commands });
  console.log("Global commands deployed.");
}
