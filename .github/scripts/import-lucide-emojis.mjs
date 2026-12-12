// © Shun - Polaris Dev All rights reserve
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const icons = [
  "activity",
  "alert-circle",
  "alert-triangle",
  "arrow-left",
  "arrow-right",
  "audio-lines",
  "badge-check",
  "ban",
  "bell",
  "check",
  "check-circle",
  "chevron-down",
  "circle-help",
  "clock",
  "command",
  "compass",
  "database",
  "download",
  "edit",
  "external-link",
  "file-text",
  "flag",
  "gauge",
  "gift",
  "globe",
  "hash",
  "headphones",
  "heart",
  "info",
  "list-music",
  "loader-circle",
  "lock",
  "log-in",
  "log-out",
  "message-circle",
  "mic",
  "minus",
  "music",
  "pause",
  "play",
  "plus",
  "refresh-cw",
  "search",
  "server",
  "settings",
  "shield",
  "shield-alert",
  "shield-check",
  "skip-back",
  "skip-forward",
  "sparkles",
  "star",
  "stop-circle",
  "terminal",
  "ticket",
  "trash2",
  "trophy",
  "user",
  "user-check",
  "user-minus",
  "user-plus",
  "users",
  "volume1",
  "volume2",
  "volume-x",
  "x",
  "x-circle"
];
const archive = resolve("Reference Folder/lucide-all-icons-png.zip");
const temporary = mkdtempSync(join(tmpdir(), "polaris-lucide-"));
const destination = resolve("src/emojis");
try {
  execFileSync("unzip", ["-q", archive, "-d", temporary]);
  const inner = join(temporary, "lucide-all-icons-png.zip");
  const unpacked = join(temporary, "unpacked");
  execFileSync("unzip", ["-q", inner, "-d", unpacked]);
  const source = join(unpacked, "lucide-png");
  mkdirSync(destination, { recursive: true });
  for (const name of icons) copyFileSync(join(source, name + ".png"), join(destination, name + ".png"));
  const entries = icons.map(name => `  "${name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())}": "${name}.png",`).join("\n");
  const registry = `// © Shun - Polaris Dev All rights reserve
import { resolve } from "node:path";

export const emojiRegistry = {
${entries}
} as const;

export type EmojiName = keyof typeof emojiRegistry;
export function getEmojiPath(name: EmojiName): string {
  return resolve(process.cwd(), "src", "emojis", emojiRegistry[name]);
}
`;
  writeFileSync(join(destination, "registry.ts"), registry);
  console.log(`Imported ${icons.length} Lucide PNGs into src/emojis.`);
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
