// © Shun - Polaris Dev All rights reserve
import { inspect } from "node:util";

type Level = "INFO" | "WARN" | "ERROR" | "DEBUG";
const bootAt = Date.now();
const colors = { reset: "\u001b[0m", dim: "\u001b[2m", cyan: "\u001b[36m", green: "\u001b[32m", yellow: "\u001b[33m", red: "\u001b[31m", magenta: "\u001b[35m" };
const symbols: Record<Level, string> = { INFO: "◆", WARN: "▲", ERROR: "✖", DEBUG: "◇" };
const palette: Record<Level, string> = { INFO: colors.green, WARN: colors.yellow, ERROR: colors.red, DEBUG: colors.magenta };
function category(message: string): string {
  if (/database|prisma|migration/i.test(message)) return "Database";
  if (/music|lavalink|track|queue/i.test(message)) return "Music";
  if (/dashboard|oauth|control plane/i.test(message)) return "Dashboard";
  if (/raid|nuke|automod|moderation|security/i.test(message)) return "Security";
  if (/health|online|ready|shutdown|listening|startup/i.test(message)) return "Health";
  if (/discord|gateway|interaction|command/i.test(message)) return "Gateway";
  return "node";
}
function paint(value: string, color: string): string { return process.stdout.isTTY ? color + value + colors.reset : value; }
function write(level: Level, ...args: any[]): void {
  const fields = args[0] && typeof args[0] === "object" ? args[0] : undefined;
  const message = String(fields ? args[1] ?? "" : args[0] ?? "");
  const time = new Date().toLocaleTimeString("en-GB", { hour12: false });
  const elapsed = ((Date.now() - bootAt) / 1000).toFixed(1).padStart(6, " ");
  const detail = fields ? inspect(fields, { depth: 3, colors: process.stdout.isTTY, compact: true, breakLength: 130 }) : "";
  const line = `${paint(time, colors.dim)} ${paint("+" + elapsed + "s", colors.dim)} ${paint(symbols[level], palette[level])} ${paint(level.toLowerCase().padEnd(5), palette[level])} [${category(message)}] ${message}`;
  const output = detail && detail !== "{}" ? line + " " + detail : line;
  (level === "ERROR" ? console.error : level === "WARN" ? console.warn : console.log)(output);
}
function banner(): void {
  const rule = "─".repeat(58);
  console.log(paint(`╭${rule}\n│ POLARIS // DISCORD BOT\n│ node ${process.version} · ${process.platform} ${process.arch} · pid ${process.pid}\n╰${rule}`, colors.cyan));
}
export const logger = {
  info: (...args: any[]) => write("INFO", ...args),
  warn: (...args: any[]) => write("WARN", ...args),
  error: (...args: any[]) => write("ERROR", ...args),
  debug: (...args: any[]) => write("DEBUG", ...args),
  banner
};
