// © Shun - Polaris Dev All rights reserve
import type { ChatInputCommandInteraction } from "discord.js";
import { handleMusic } from "../../services/music.js";
import type { CommandContext } from "../types.js";

/** Dedicated nowplaying command entry point; playback state remains in the music domain service. */
export async function execute(interaction: ChatInputCommandInteraction, context: CommandContext): Promise<boolean> {
  if (interaction.commandName !== "nowplaying") return false;
  await handleMusic(interaction, context.music);
  return true;
}
