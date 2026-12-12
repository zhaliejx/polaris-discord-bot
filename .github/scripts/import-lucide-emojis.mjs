// © Shun - Polaris Dev All rights reserve
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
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
  "stop",
  "terminal",
  "ticket",
  "trash-2",
  "trophy",
  "user",
  "user-check",
  "user-minus",
  "user-plus",
  "users",
  "volume-1",
  "volume-2",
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
  for (const name of icons) cpSync(join(source, name + ".png"), join(destination, name + ".png"));
  const entries = icons.map(name => `  "${name.replace(/-([a-z])/g, (_, c) => c.toUpperCase())}": "${name}.png",`).join("\\n");
  const registry = `// © Shun - Polaris Dev All rights reserve\\nimport { resolve } from "node:path";\\n\\nexport const emojiRegistry = {\\n${entries}\\n} as const;\\n\\nexport type EmojiName = keyof typeof emojiRegistry;\\nexport function getEmojiPath(name: EmojiName): string {\\n  return resolve(process.cwd(), "src", "emojis", emojiRegistry[name]);\\n}\\n`;
  await import("node:fs/promises").then(fs => fs.writeFile(join(destination, "registry.ts"), registry));
  console.log(`Imported ${icons.length} Lucide PNGs into src/emojis.`);
} finally { rmSync(temporary, { recursive: true, force: true }); }
