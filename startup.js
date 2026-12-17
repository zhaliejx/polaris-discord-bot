#!/usr/bin/env node
/**
 * Polaris Discord Bot — universal panel startup
 *
 * Set the host startup command to: node startup.js
 * This script installs dependencies when needed, generates Prisma Client,
 * applies database migrations, compiles TypeScript, deploys slash commands,
 * and finally starts the bot.
 */

import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.dirname(fileURLToPath(import.meta.url));
const isWindows = process.platform === "win32";
const npm = isWindows ? "npm.cmd" : "npm";

function run(command, args, label) {
  console.log("\n========================================");
  console.log(" " + label);
  console.log("========================================\n");

  const result = spawnSync(command, args, {
    cwd: root,
    env: process.env,
    stdio: "inherit",
    shell: isWindows
  });

  if (result.error) {
    console.error("[STARTUP] Failed to run " + label + ":", result.error.message);
    process.exit(1);
  }

  if (result.status !== 0) {
    console.error("[STARTUP] " + label + " failed with exit code " + result.status);
    process.exit(result.status ?? 1);
  }
}

console.log("[STARTUP] Polaris Discord Bot startup");
console.log("[STARTUP] Node.js " + process.version);

if (!existsSync(path.join(root, "node_modules"))) {
  run(npm, ["install", "--include=dev"], "Installing dependencies");
}

run(npm, ["run", "db:generate"], "Generating Prisma Client");
run(npm, ["run", "db:migrate"], "Applying database migrations");
run(npm, ["run", "build"], "Building application");
run(npm, ["run", "commands:deploy:built"], "Deploying Discord slash commands");

console.log("\n[STARTUP] Launching Polaris Discord Bot...\n");
const bot = spawnSync(process.execPath, [path.join(root, "dist", "index.js")], {
  cwd: root,
  env: process.env,
  stdio: "inherit"
});

if (bot.error) {
  console.error("[STARTUP] Could not launch bot:", bot.error.message);
  process.exit(1);
}

process.exit(bot.status ?? 1);
