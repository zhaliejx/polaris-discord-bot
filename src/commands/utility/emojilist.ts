// © Shun - Polaris Dev All rights reserve
import type { ChatInputCommandInteraction } from "discord.js";
import { handleExtendedSlashCommand } from "../../services/extended-commands.js";
import type { CommandContext } from "../types.js";

/** Dedicated emojilist command entry point. */
export async function execute(interaction: ChatInputCommandInteraction, _context: CommandContext): Promise<boolean> {
  if (interaction.commandName !== "emojilist") return false;
  return handleExtendedSlashCommand(interaction);
}
