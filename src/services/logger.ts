import { inspect } from "node:util";

type Level = "INFO" | "WARN" | "ERROR" | "DEBUG";
function category(message: string): string {
  if (/database|prisma|migration/i.test(message)) return "Database";
  if (/music|lavalink|track|queue/i.test(message)) return "Music";
  if (/dashboard|oauth|control plane/i.test(message)) return "Dashboard";
  if (/raid|nuke|automod|moderation|security/i.test(message)) return "Security";
  if (/health|online|ready|shutdown|listening|startup/i.test(message)) return "Health";
  if (/discord|gateway|interaction|command/i.test(message)) return "Gateway";
  return "node";
}
function write(level: Level, ...args: any[]): void {
  const fields = args[0] && typeof args[0] === "object" ? args[0] : undefined;
  const message = String(fields ? args[1] ?? "" : args[0] ?? "");
  const title = level === "INFO" ? "Info" : level === "WARN" ? "Warn" : level === "ERROR" ? "Error" : "Debug";
  const detail = fields ? inspect(fields, { depth: 3, colors: false, compact: true, breakLength: 110 }) : "";
  const line = "─".repeat(62);
  const output = [
    "╭" + line,
    "│ [" + title + "] [node] " + new Date().toISOString(),
    "│ [" + category(message) + "] " + message,
    ...(detail && detail !== "{}" ? detail.split("\n").map(part => "│ " + part) : []),
    "╰" + line
  ].join("\n");
  (level === "ERROR" ? console.error : level === "WARN" ? console.warn : console.log)(output);
}
export const logger = {
  info: (...args: any[]) => write("INFO", ...args),
  warn: (...args: any[]) => write("WARN", ...args),
  error: (...args: any[]) => write("ERROR", ...args),
  debug: (...args: any[]) => write("DEBUG", ...args)
};
