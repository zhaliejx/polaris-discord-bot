import { config } from "../config.js";

type UptimeStats = { samples: number; onlineSamples: number };
export type MinecraftStatus =
  | { online: true; playersOnline: number; playersMax: number; version: string; motd: string; uptimePercent: number; uptimeSamples: number; latencyMs: number }
  | { online: false; error: string; uptimePercent: number; uptimeSamples: number; latencyMs?: number };

type McStatusResponse = {
  online?: boolean;
  players?: { online?: number; max?: number };
  version?: { name?: string | { clean?: string }; name_clean?: string; name_raw?: string; name_html?: string };
  motd?: { clean?: string };
};

const uptime: UptimeStats = { samples: 0, onlineSamples: 0 };

function recordSample<T extends { online: boolean }>(status: T): T & { uptimePercent: number; uptimeSamples: number } {
  uptime.samples++;
  if (status.online) uptime.onlineSamples++;
  return {
    ...status,
    uptimePercent: Number(((uptime.onlineSamples / uptime.samples) * 100).toFixed(2)),
    uptimeSamples: uptime.samples
  };
}

export async function refreshMinecraftStatuses(): Promise<MinecraftStatus> {
  const host = config.MINECRAFT_JAVA_HOST?.trim();
  if (!host) return recordSample({ online: false, error: "Java server host is not configured." });

  const startedAt = Date.now();
  try {
    const address = encodeURIComponent(`${host}:${config.MINECRAFT_JAVA_PORT}`);
    const response = await fetch(`https://api.mcstatus.io/v2/status/java/${address}?timeout=5`, {
      signal: AbortSignal.timeout(7000),
      headers: { accept: "application/json" }
    });
    if (!response.ok) {
      return recordSample({ online: false, error: "The status provider could not reach the Java server.", latencyMs: Date.now() - startedAt });
    }

    const data = await response.json() as McStatusResponse;
    if (!data.online) {
      return recordSample({ online: false, error: "The Java server is offline or unreachable.", latencyMs: Date.now() - startedAt });
    }

    const version = data.version?.name_clean || data.version?.name_raw || (typeof data.version?.name === "string"
      ? data.version.name
      : data.version?.name?.clean) || "Unknown";
    return recordSample({
      online: true,
      playersOnline: data.players?.online ?? 0,
      playersMax: data.players?.max ?? 0,
      version,
      motd: data.motd?.clean || "Welcome to Polaris SMP.",
      latencyMs: Date.now() - startedAt
    });
  } catch {
    return recordSample({
      online: false,
      error: "The Java status request timed out or the status provider is unavailable.",
      latencyMs: Date.now() - startedAt
    });
  }
}
