// © Shun - Polaris Dev All rights reserve
import { PermissionFlagsBits, type ChatInputCommandInteraction } from "discord.js";
import { handleModeration } from "../../services/moderation.js";
import type { CommandContext } from "../types.js";

/** Dedicated unban command entry point with permission checks at the boundary. */
export async function execute(interaction: ChatInputCommandInteraction, _context: CommandContext): Promise<boolean> {
  if (interaction.commandName !== "unban") return false;
  if (!interaction.memberPermissions?.has(PermissionFlagsBits.BanMembers)) {
    await interaction.reply({ content: "You do not have permission to use this command.", ephemeral: true });
    return true;
  }
  await handleModeration(interaction);
  return true;
}
