import { status } from "minecraft-server-util";
import { config } from "../config.js";

export type MinecraftStatus =
  | { online: true; playersOnline: number; playersMax: number; version: string; motd: string }
  | { online: false; error: string };

export async function getJavaStatus(): Promise<MinecraftStatus> {
  if (!config.MINECRAFT_JAVA_HOST) {
    return { online: false, error: "Java server host is not configured yet." };
  }

  try {
    const result = await status(config.MINECRAFT_JAVA_HOST, config.MINECRAFT_JAVA_PORT, { timeout: 5000 });
    const motd = typeof result.motd.clean === "string"
      ? result.motd.clean
      : result.motd.clean.join(" ");
    return {
      online: true,
      playersOnline: result.players.online,
      playersMax: result.players.max,
      version: result.version.name,
      motd
    };
  } catch {
    return { online: false, error: "The Minecraft server did not respond to the status query." };
  }
}
