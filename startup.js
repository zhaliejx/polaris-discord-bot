#!/usr/bin/env node
/**
 * Polaris Discord Bot — panel-safe startup
 *
 * Recommended startup command: node startup.js
 *
 * Responsibilities:
 *  1. Install production + build dependencies.
 *  2. Generate Prisma Client and apply pending migrations.
 *  3. Compile the TypeScript application.
 *  4. Attempt slash-command deployment with a hard timeout.
 *  5. Start the bot even if Discord command deployment is unavailable.
 *
 * Environment overrides:
 *   SKIP_INSTALL=true             Skip npm install
 *   SKIP_MIGRATIONS=true          Skip Prisma migrations
 *   SKIP_COMMAND_DEPLOY=true      Skip slash-command deployment
 *   COMMAND_DEPLOY_TIMEOUT=45000  Deployment timeout in milliseconds
 */

import { existsSync } from "node:fs";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const IS_WINDOWS = process.platform === "win32";
const NPM = IS_WINDOWS ? "npm.cmd" : "npm";
const COMMAND_TIMEOUT = Math.max(
  5_000,
  Number.parseInt(process.env.COMMAND_DEPLOY_TIMEOUT || "45000", 10) || 45_000
);

let botProcess = null;
let shuttingDown = false;

function log(message) {
  console.log(`[POLARIS STARTUP] ${message}`);
}

function fail(message, code = 1) {
  console.error(`[POLARIS STARTUP] ERROR: ${message}`);
  process.exit(code);
}

function run(command, args, label, options = {}) {
  const { timeout = 10 * 60 * 1000, optional = false } = options;

  return new Promise((resolve, reject) => {
    log(`Starting: ${label}`);
    const child = spawn(command, args, {
      cwd: ROOT,
      env: process.env,
      stdio: "inherit",
      shell: IS_WINDOWS,
      windowsHide: true
    });

    let settled = false;
    let timedOut = false;

    const timer = timeout > 0
      ? setTimeout(() => {
          timedOut = true;
          log(`${label} exceeded its ${Math.round(timeout / 1000)}s timeout; stopping it.`);
          child.kill("SIGTERM");
          const forceKill = setTimeout(() => child.kill("SIGKILL"), 5_000);
          forceKill.unref();
        }, timeout)
      : null;

    const finish = (error, code) => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);

      if (timedOut) {
        const reason = new Error(`${label} timed out`);
        if (optional) {
          log(`WARNING: ${reason.message}. Continuing startup; slash commands may not be updated.`);
          resolve(false);
        } else {
          reject(reason);
        }
        return;
      }

      if (error || code !== 0) {
        const reason = error || new Error(`${label} exited with code ${code ?? "unknown"}`);
        if (optional) {
          console.error(`[POLARIS STARTUP] WARNING: ${reason.message}`);
          log("Continuing startup. You can deploy slash commands later by running: npm run commands:deploy:built");
          resolve(false);
        } else {
          reject(reason);
        }
        return;
      }

      log(`Completed: ${label}`);
      resolve(true);
    };

    child.once("error", error => finish(error, null));
    child.once("exit", (code, signal) => {
      if (signal && !timedOut) {
        finish(new Error(`${label} was stopped by signal ${signal}`), code);
      } else {
        finish(null, code);
      }
    });
  });
}

async function start() {
  log("Polaris Discord Bot");
  log(`Node.js ${process.version} | Platform: ${process.platform} | Working directory: ${ROOT}`);

  if (Number(process.versions.node.split(".")[0]) < 22) {
    fail("Node.js 22 or newer is required. Select Node.js 22+ in your hosting panel.");
  }

  if (!existsSync(path.join(ROOT, "package.json"))) {
    fail("package.json was not found. Make sure startup.js is in the project root.");
  }

  if (process.env.SKIP_INSTALL !== "true") {
    await run(NPM, ["install", "--include=dev", "--no-audit", "--no-fund"], "Installing dependencies");
  } else {
    log("Dependency installation skipped (SKIP_INSTALL=true).");
  }

  await run(NPM, ["run", "db:generate"], "Generating Prisma Client");

  if (process.env.SKIP_MIGRATIONS !== "true") {
    await run(NPM, ["run", "db:migrate"], "Applying database migrations");
  } else {
    log("Database migrations skipped (SKIP_MIGRATIONS=true).");
  }

  await run(NPM, ["run", "build"], "Building TypeScript application");

  if (process.env.SKIP_COMMAND_DEPLOY !== "true") {
    await run(
      NPM,
      ["run", "commands:deploy:built"],
      "Deploying Discord slash commands",
      { timeout: COMMAND_TIMEOUT, optional: true }
    );
  } else {
    log("Slash-command deployment skipped (SKIP_COMMAND_DEPLOY=true).");
  }

  const entry = path.join(ROOT, "dist", "index.js");
  if (!existsSync(entry)) {
    fail("Build completed but dist/index.js does not exist.");
  }

  log("Starting the bot process...");
  botProcess = spawn(process.execPath, [entry], {
    cwd: ROOT,
    env: process.env,
    stdio: "inherit",
    windowsHide: true
  });

  botProcess.once("error", error => {
    console.error("[POLARIS STARTUP] Could not launch bot:", error);
    process.exitCode = 1;
  });

  botProcess.once("exit", (code, signal) => {
    if (signal) log(`Bot stopped by signal ${signal}.`);
    else log(`Bot exited with code ${code ?? 1}.`);
    process.exitCode = code ?? 1;
  });
}

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  log(`Received ${signal}; shutting down cleanly...`);
  if (botProcess && !botProcess.killed) {
    botProcess.kill(signal);
    setTimeout(() => {
      if (botProcess && !botProcess.killed) botProcess.kill("SIGKILL");
    }, 8_000).unref();
  } else {
    process.exit(0);
  }
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

start().catch(error => {
  console.error("[POLARIS STARTUP] Fatal startup error:", error?.stack || error);
  process.exit(1);
});
