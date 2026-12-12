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

const categories = [
  ["status", /^(check|x|alert|info|help|circle|badge_check|loader|clock|timer|hourglass|refresh|rotate|activity|signal|wifi|zap|warning|shield_alert)/],
  ["moderation", /^(shield|ban|gavel|siren|lock|unlock|eye|fingerprint|key|user_x|user_check|user_minus|user_cog|scan|alarm|hand)/],
  ["music", /^(music|audio|headphone|play|pause|skip|rewind|fast_forward|volume|mic|microphone|disc|radio|list_music|podcast|repeat|shuffle|speaker|equalizer|cassette|track)/],
  ["community", /^(ticket|message|messages|mail|inbox|users|user_plus|megaphone|bell|heart|thumb|flag|calendar|party|gift|send|share|handshake|smile|at_sign)/],
  ["minecraft", /^(server|blocks|pickaxe|sword|swords|gamepad|gem|box|package|circuit|network|cloud|globe|monitor|hard_drive|database|cpu|activity|terminal|wrench)/],
  ["economy", /^(wallet|coins|coin|banknote|credit_card|chart|trending|trophy|crown|medal|star|gem|gift|award|target|receipt|shopping|badge|piggy)/],
  ["ai", /^(bot|brain|sparkles|wand|code|terminal|cpu|search|file_text|clipboard|calculator|languages|message_square|lightbulb|workflow|scan_text)/],
  ["dashboard", /^(layout|panels|grid|chart|monitor|settings|sliders|folder|file_cog|logs|gauge|app_window|sidebar|table|columns|kanban|filter)/],
  ["users", /^(user|users|contact|id_card|badge|person|accessibility|fingerprint|baby|smile|circle_user)/],
  ["files", /^(file|folder|paperclip|image|video|audio|file_|folder_|clipboard|download|upload|archive|attachment|files)/],
  ["developer", /^(code|terminal|git|bug|braces|brackets|binary|database|cpu|workflow|command|variable|webhook|plug|package|code_xml)/],
  ["utilities", /^(calculator|calendar|clock|timer|map|compass|search|filter|sort|hash|link|qr|calculator|ruler|globe|translate|text|type|list|copy|clipboard)/]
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
  return basename(path, extname(path)).toLowerCase()
    .replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "").slice(0, 32);
}

function categoryFor(name) {
  for (const [category, pattern] of categories) if (pattern.test(name)) return category;
  return "utilities";
}

try {
  if (!existsSync(archive)) throw new Error(`Source archive not found: ${archive}`);
  const outer = join(temporary, "outer");
  mkdirSync(outer, { recursive: true });
  execFileSync("unzip", ["-q", archive, "-d", outer]);
  const nestedArchives = walk(outer).filter(path => extname(path).toLowerCase() === ".zip");
  for (let index = 0; index < nestedArchives.length; index++) {
    const extracted = join(temporary, `nested-${index}`);
    mkdirSync(extracted, { recursive: true });
    execFileSync("unzip", ["-q", nestedArchives[index], "-d", extracted]);
  }

  const unique = new Map();
  for (const path of walk(temporary).filter(path => extname(path).toLowerCase() === ".png" && !path.includes("__MACOSX"))) {
    const name = emojiName(path);
    if (name.length >= 2 && !unique.has(name)) unique.set(name, { path, name });
  }

  const preferred = new Map(priority.map((name, index) => [emojiName(name), index]));
  const selected = [...unique.values()].sort((a, b) => {
    const ai = preferred.has(a.name) ? preferred.get(a.name) : Number.MAX_SAFE_INTEGER;
    const bi = preferred.has(b.name) ? preferred.get(b.name) : Number.MAX_SAFE_INTEGER;
    return ai - bi || a.name.localeCompare(b.name);
  }).slice(0, MAX_SELECTED);

  if (!selected.length) throw new Error("No valid PNG emoji assets were found in the supplied archive.");

  mkdirSync(destination, { recursive: true });
  for (const path of walk(destination)) {
    if (extname(path).toLowerCase() === ".png" || ["manifest.json", "registry.ts"].includes(basename(path))) rmSync(path);
  }
  for (const entry of readdirSync(destination, { withFileTypes: true })) {
    if (entry.isDirectory()) rmSync(join(destination, entry.name), { recursive: true, force: true });
  }

  const manifestEntries = [];
  const registryEntries = [];
  const counts = {};
  for (const item of selected) {
    const category = categoryFor(item.name);
    const relativeFile = `${category}/${item.name}.png`;
    const target = join(destination, relativeFile);
    mkdirSync(join(destination, category), { recursive: true });
    copyFileSync(item.path, target);
    manifestEntries.push({ name: item.name, category, file: relativeFile });
    registryEntries.push(`  "${item.name}": "${relativeFile}",`);
    counts[category] = (counts[category] ?? 0) + 1;
  }

  const manifest = {
    version: 2,
    source: "Reference Folder/lucide-all-icons-png.zip",
    selectionLimit: MAX_SELECTED,
    selectedCount: selected.length,
    categories: counts,
    emojis: manifestEntries
  };
  writeFileSync(join(destination, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
  const registry = `// © Shun - Polaris Dev All rights reserve
import { resolve } from "node:path";

export const emojiRegistry = {
${registryEntries.join("\n")}
} as const;

export type EmojiName = keyof typeof emojiRegistry;
export function getEmojiPath(name: EmojiName): string {
  return resolve(process.cwd(), "src", "emojis", emojiRegistry[name]);
}
`;
  writeFileSync(join(destination, "registry.ts"), registry);
  console.log(`Imported ${selected.length} selected Lucide PNGs (maximum ${MAX_SELECTED}) into categorized src/emojis subfolders.`);
  console.log("Created src/emojis/manifest.json and src/emojis/registry.ts.");
  console.log("Category counts:", JSON.stringify(counts));
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
