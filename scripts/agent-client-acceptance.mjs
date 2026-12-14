#!/usr/bin/env node
/**
 * Read-only preflight for real agent-client acceptance.
 *
 * The script deliberately does not install clients, edit their files, or read
 * credentials. It only discovers the executable and, when a command is placed
 * after `--`, runs the exact command supplied by the operator.
 */
import { spawnSync } from "node:child_process";

const clients = [
  { id: "grok", label: "Grok Build", commands: ["grok", "grok-build"] },
  { id: "hermes", label: "Hermes Agent", commands: ["hermes", "hermes-agent"] },
  { id: "pi", label: "Pi", commands: ["pi"] },
  { id: "mcode", label: "MiniMax Code", commands: ["minimax", "mcode"] },
  { id: "opencode", label: "OpenCode", commands: ["opencode"] },
  { id: "openclaw", label: "OpenClaw", commands: ["openclaw"] },
  { id: "omp", label: "Oh My Pi", commands: ["omp"] },
  { id: "kimi", label: "Kimi Code", commands: ["kimi", "kimi-code"] },
];

const args = process.argv.slice(2);
const separator = args.indexOf("--");
const commandArgs = separator >= 0 ? args.slice(separator + 1) : [];
const options = separator >= 0 ? args.slice(0, separator) : args;
const clientIndex = options.indexOf("--client");
const clientArg = clientIndex >= 0 ? options[clientIndex + 1] : undefined;
const strict = options.includes("--strict");
const json = options.includes("--json");
if (options.includes("--help") || options.includes("-h")) {
  console.log("usage: node scripts/agent-client-acceptance.mjs [--client id] [--strict] [--json] [-- command args...]");
  process.exit(0);
}

const selected = clientArg && clientArg !== "all"
  ? clients.filter((client) => client.id === clientArg)
  : clients;
if (selected.length === 0) {
  console.error(`unknown client: ${clientArg}`);
  process.exit(2);
}
if (commandArgs.length > 0 && selected.length !== 1) {
  console.error("a command after -- requires exactly one --client");
  process.exit(2);
}

function resolveExecutable(candidates) {
  const resolver = process.platform === "win32" ? "where.exe" : "which";
  for (const candidate of candidates) {
    const result = spawnSync(resolver, [candidate], { encoding: "utf8", windowsHide: true });
    if (result.status === 0) {
      const path = (result.stdout || "").split(/\r?\n/).find(Boolean);
      if (path) return { name: candidate, path: path.trim() };
    }
  }
  return null;
}

const report = selected.map((client) => ({
  ...client,
  executable: resolveExecutable(client.commands),
}));

if (commandArgs.length > 0) {
  const [command, ...rest] = commandArgs;
  const run = spawnSync(command, rest, {
    encoding: "utf8",
    windowsHide: true,
    timeout: 30_000,
    maxBuffer: 512 * 1024,
  });
  const output = `${run.stdout || ""}${run.stderr || ""}`.trim();
  report[0].command = commandArgs;
  report[0].commandStatus = run.error ? "error" : run.status === 0 ? "ok" : "failed";
  report[0].commandExitCode = run.status;
  report[0].commandOutput = output.slice(0, 4000);
}

if (json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  for (const client of report) {
    const state = client.executable ? `FOUND ${client.executable.path}` : "MISSING";
    console.log(`${client.id.padEnd(9)} ${client.label.padEnd(16)} ${state}`);
    if (client.commandStatus) console.log(`  command ${client.commandStatus} (exit ${client.commandExitCode ?? "n/a"})`);
    if (client.commandOutput) console.log(`  ${client.commandOutput.replace(/\r?\n/g, "\n  ")}`);
  }
}

const missing = report.filter((client) => !client.executable);
if (strict && missing.length > 0) {
  console.error(`missing client executable(s): ${missing.map((client) => client.id).join(", ")}`);
  process.exitCode = 1;
}
if (commandArgs.length > 0 && report[0].commandStatus !== "ok") process.exitCode = 1;
