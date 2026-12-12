// © Shun - Polaris Dev All rights reserve
import type { ChatInputCommandInteraction } from "discord.js";
import type { createMusic } from "../services/music.js";

export type MusicRuntime = ReturnType<typeof createMusic>;
export interface CommandContext { music: MusicRuntime; }
export interface CommandModule { execute(interaction: ChatInputCommandInteraction, context: CommandContext): Promise<boolean>; }
