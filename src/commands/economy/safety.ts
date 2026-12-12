// © Shun - Polaris Dev All rights reserve
import type { ChatInputCommandInteraction } from "discord.js";
import { handleFeatureCommand } from "../../services/features.js";
import type { CommandContext } from "../types.js";

/** Dedicated safety command entry point. */
export async function execute(interaction: ChatInputCommandInteraction, _context: CommandContext): Promise<boolean> {
  if (interaction.commandName !== "safety") return false;
  return handleFeatureCommand(interaction);
}
