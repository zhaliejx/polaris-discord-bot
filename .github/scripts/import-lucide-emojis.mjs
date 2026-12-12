// © Shun - Polaris Dev All rights reserve
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync
} from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { basename, extname, join, resolve } from "node:path";

const MAX_SELECTED = 1_500;
const archive = resolve("Reference Folder/lucide-all-icons-png.zip");
const temporary = mkdtempSync(join(tmpdir(), "polaris-lucide-"));
const destination = resolve("src/emojis");

// Put common bot/UI symbols first, then fill the remaining slots alphabetically.
// The importer never copies more than MAX_SELECTED PNGs from the source archive.
// Discord upload is handled separately by the bot at runtime.
const priority = [
  "activity", "alert-circle", "alert-triangle", "arrow-left", "arrow-right",
  "audio-lines", "badge-check", "ban", "bell", "check", "check-circle",
  "chevron-down", "circle-help", "clock", "command", "compass", "database",
  "download", "edit", "external-link", "file-text", "flag", "gauge", "gift",
  "globe", "hash", "headphones", "heart", "info", "list-music", "loader-circle",
  "lock", "log-in", "log-out", "message-circle", "mic", "minus", "music",
  "pause", "play", "plus", "refresh-cw", "search", "server", "settings",
  "shield", "shield-alert", "shield-check", "skip-back", "skip-forward",
  "sparkles", "star", "stop-circle", "terminal", "ticket", "trash2", "trophy",
  "user", "user-check", "user-minus", "user-plus", "users", "volume1",
  "volume2", "volume-x", "x", "x-circle"
];

function walk(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else if (entry.isFile()) files.push(path);
  }
  return files;
}

function emojiName(path) {
  return basename(path, extname(path))
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 32);
}

try {
  if (!existsSync(archive)) throw new Error(`Source archive not found: ${archive}`);

  const outer = join(temporary, "outer");
  mkdirSync(outer, { recursive: true });
  execFileSync("unzip", ["-q", archive, "-d", outer]);

  // The supplied pack may wrap the actual PNG archive inside the outer ZIP.
  const nestedArchives = walk(outer).filter(path => extname(path).toLowerCase() === ".zip");
  for (let index = 0; index < nestedArchives.length; index++) {
    const extracted = join(temporary, `nested-${index}`);
    mkdirSync(extracted, { recursive: true });
    execFileSync("unzip", ["-q", nestedArchives[index], "-d", extracted]);
  }

  const allPngs = walk(temporary)
    .filter(path => extname(path).toLowerCase() === ".png" && !path.includes("__MACOSX"))
    .map(path => ({ path, name: emojiName(path) }))
    .filter(item => item.name.length >= 2);

  const unique = new Map();
  for (const item of allPngs) {
    if (!unique.has(item.name)) unique.set(item.name, item);
  }

  const preferred = new Map(priority.map((name, index) => [emojiName(name), index]));
  const candidates = [...unique.values()].sort((a, b) => {
    const ai = preferred.has(a.name) ? preferred.get(a.name) : Number.MAX_SAFE_INTEGER;
    const bi = preferred.has(b.name) ? preferred.get(b.name) : Number.MAX_SAFE_INTEGER;
    return ai - bi || a.name.localeCompare(b.name);
  });
  const selected = candidates.slice(0, MAX_SELECTED);

  if (!selected.length) throw new Error("No valid PNG emoji assets were found in the supplied archive.");

  mkdirSync(destination, { recursive: true });
  for (const entry of readdirSync(destination, { withFileTypes: true })) {
    if (entry.isFile() && entry.name.toLowerCase().endsWith(".png")) rmSync(join(destination, entry.name));
  }
  for (const generated of ["registry.ts", "manifest.json"]) {
    const path = join(destination, generated);
    if (existsSync(path)) rmSync(path);
  }

  for (const item of selected) copyFileSync(item.path, join(destination, item.name + ".png"));

  const manifest = {
    version: 1,
    source: "Reference Folder/lucide-all-icons-png.zip",
    selectionLimit: MAX_SELECTED,
    selectedCount: selected.length,
    emojis: selected.map(item => ({ name: item.name, file: item.name + ".png" }))
  };
  writeFileSync(join(destination, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

  const registryEntries = selected
    .map(item => `  "${item.name}": "${item.name}.png",`)
    .join("\n");
  const registry = `// © Shun - Polaris Dev All rights reserve
import { resolve } from "node:path";

export const emojiRegistry = {
${registryEntries}
} as const;

export type EmojiName = keyof typeof emojiRegistry;
export function getEmojiPath(name: EmojiName): string {
  return resolve(process.cwd(), "src", "emojis", emojiRegistry[name]);
}
`;
  writeFileSync(join(destination, "registry.ts"), registry);

  console.log(`Imported ${selected.length} selected Lucide PNGs (maximum ${MAX_SELECTED}) into src/emojis.`);
  console.log("Created src/emojis/manifest.json and src/emojis/registry.ts.");
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
