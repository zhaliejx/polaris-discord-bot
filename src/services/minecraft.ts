import { config } from "../config.js";

export type MinecraftStatus =
  | { online: true; playersOnline: number; playersMax: number; version: string; motd: string }
  | { online: false; error: string };

type McStatusResponse = {
  online?: boolean;
  players?: { online?: number; max?: number };
  version?: { name?: string | { clean?: string } };
  motd?: { clean?: string };
};

async function queryStatus(edition: "java" | "bedrock", host: string | undefined, port: number): Promise<MinecraftStatus> {
  if (!host) return { online: false, error: `${edition} server host is not configured.` };
  try {
    const address = encodeURIComponent(`${host}:${port}`);
    const response = await fetch(`https://api.mcstatus.io/v2/status/${edition}/${address}?timeout=5`, {
      signal: AbortSignal.timeout(7000),
      headers: { accept: "application/json" }
    });
    if (!response.ok) return { online: false, error: "The status provider could not reach the server." };
    const data = await response.json() as McStatusResponse;
    if (!data.online) return { online: false, error: "The server is offline or unreachable." };
    const version = typeof data.version?.name === "string"
      ? data.version.name
      : data.version?.name?.clean || "Unknown";
    return {
      online: true,
      playersOnline: data.players?.online ?? 0,
      playersMax: data.players?.max ?? 0,
      version,
      motd: data.motd?.clean || "Welcome to Polaris SMP."
    };
  } catch {
    return { online: false, error: "The status request timed out or the status provider is unavailable." };
  }
}

export function getJavaStatus(): Promise<MinecraftStatus> {
  return queryStatus("java", config.MINECRAFT_JAVA_HOST, config.MINECRAFT_JAVA_PORT);
}

export function getBedrockStatus(): Promise<MinecraftStatus> {
  return queryStatus("bedrock", config.MINECRAFT_BEDROCK_HOST, config.MINECRAFT_BEDROCK_PORT);
}
