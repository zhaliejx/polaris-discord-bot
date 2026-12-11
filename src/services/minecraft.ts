import { config } from "../config.js";

type Edition = "java" | "bedrock";
type UptimeStats = { samples: number; onlineSamples: number };
export type MinecraftStatus =
  | { online: true; playersOnline: number; playersMax: number; version: string; motd: string; uptimePercent: number; uptimeSamples: number; latencyMs: number }
  | { online: false; error: string; uptimePercent: number; uptimeSamples: number; latencyMs?: number };

type McStatusResponse = {
  online?: boolean;
  players?: { online?: number; max?: number };
  version?: { name?: string | { clean?: string } };
  motd?: { clean?: string };
};

const uptime = new Map<Edition, UptimeStats>([
  ["java", { samples: 0, onlineSamples: 0 }],
  ["bedrock", { samples: 0, onlineSamples: 0 }]
]);

function recordSample<T extends { online: boolean }>(edition: Edition, status: T): T & { uptimePercent: number; uptimeSamples: number } {
  const stats = uptime.get(edition)!;
  stats.samples++;
  if (status.online) stats.onlineSamples++;
  const uptimePercent = Number(((stats.onlineSamples / stats.samples) * 100).toFixed(2));
  return { ...status, uptimePercent, uptimeSamples: stats.samples };
}

async function queryStatus(edition: Edition, host: string | undefined, port: number): Promise<MinecraftStatus> {
  if (!host) return recordSample(edition, { online: false, error: `${edition} server host is not configured.` });
  const startedAt = Date.now();
  try {
    const address = encodeURIComponent(`${host}:${port}`);
    const response = await fetch(`https://api.mcstatus.io/v2/status/${edition}/${address}?timeout=5`, {
      signal: AbortSignal.timeout(7000),
      headers: { accept: "application/json" }
    });
    if (!response.ok) return recordSample(edition, { online: false, error: "The status provider could not reach the server.", latencyMs: Date.now() - startedAt });
    const data = await response.json() as McStatusResponse;
    if (!data.online) return recordSample(edition, { online: false, error: "The server is offline or unreachable.", latencyMs: Date.now() - startedAt });
    const version = typeof data.version?.name === "string"
      ? data.version.name
      : data.version?.name?.clean || "Unknown";
    return recordSample(edition, {
      online: true,
      playersOnline: data.players?.online ?? 0,
      playersMax: data.players?.max ?? 0,
      version,
      motd: data.motd?.clean || "Welcome to Polaris SMP.",
      latencyMs: Date.now() - startedAt
    });
  } catch {
    return recordSample(edition, { online: false, error: "The status request timed out or the status provider is unavailable.", latencyMs: Date.now() - startedAt });
  }
}

export function refreshMinecraftStatuses(): Promise<[MinecraftStatus, MinecraftStatus]> {
  return Promise.all([
    queryStatus("java", config.MINECRAFT_JAVA_HOST, config.MINECRAFT_JAVA_PORT),
    queryStatus("bedrock", config.MINECRAFT_BEDROCK_HOST, config.MINECRAFT_BEDROCK_PORT)
  ]);
}

export function getJavaStatus(): Promise<MinecraftStatus> {
  return queryStatus("java", config.MINECRAFT_JAVA_HOST, config.MINECRAFT_JAVA_PORT);
}

export function getBedrockStatus(): Promise<MinecraftStatus> {
  return queryStatus("bedrock", config.MINECRAFT_BEDROCK_HOST, config.MINECRAFT_BEDROCK_PORT);
}
