// © Shun - Polaris Dev All rights reserve
import type { ChatInputCommandInteraction } from "discord.js";
import { handleFeatureCommand } from "../../services/features.js";
import type { CommandContext } from "../types.js";

/** Dedicated reactionrole command entry point. */
export async function execute(interaction: ChatInputCommandInteraction, _context: CommandContext): Promise<boolean> {
  if (interaction.commandName !== "reactionrole") return false;
  return handleFeatureCommand(interaction);
}
