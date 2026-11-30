// just lab3b-mcp [agent] [access]: connect your Lab 3b wallet's MCP server to a coding agent.
//
// The MCP server is "wavecli mcp serve". It runs inside your wallet's container and talks to
// your agent over stdio (its input and output), through "docker exec".
//
// access:
//   read  (default): the wallet's read-only macaroon. The agent can see the balance, the VTXOs
//                    and the activity, but it cannot receive, pay or leave Ark.
//   spend:           the admin macaroon. The agent can pay from the whole balance: Wavelength has
//                    no spending budget like the NWC connection of Lab 1.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { isRunning, WALLET, LAB } from "./lab3b.mjs";
import { recordAdded } from "../../../infra/mcp-registry.mjs";

const [agent = "claude-code", access = "read"] = process.argv.slice(2);
const MACAROONS = {
  read: "/root/.waved/data/signet/readonly.macaroon",
  spend: "/root/.waved/data/signet/admin.macaroon",
};
if (!MACAROONS[access]) {
  console.log(`FAIL: access must be "read" or "spend", not "${access}".`);
  process.exit(1);
}
if (!isRunning(WALLET)) {
  console.log("FAIL: your Lab 3b wallet is not running.");
  console.log("  What to do: run  just up-lab3b");
  process.exit(1);
}

const NAME = access === "read" ? "wavelength-lab3b" : "wavelength-lab3b-spend";
const command = "docker";
const args = ["exec", "-i", WALLET, "wavecli", "--network=signet", `--macaroonpath=${MACAROONS[access]}`, "mcp", "serve"];

if (agent === "claude-code") {
  const run = (a) => execFileSync("claude", a, { stdio: "pipe", encoding: "utf8" });
  try {
    run(["mcp", "remove", "--scope", "user", NAME]);
  } catch {
    // Nothing to remove the first time.
  }
  try {
    run(["mcp", "add", "--scope", "user", NAME, "--", command, ...args]);
  } catch (error) {
    console.log(`FAIL: could not add the MCP server to Claude Code: ${String(error.stderr || error.message).trim()}`);
    console.log("  What to do: check that Claude Code is installed (claude --version), or use: just lab3b-mcp config");
    process.exit(1);
  }
  const remove = `claude mcp remove --scope user ${NAME}`;
  recordAdded({ agent: "claude-code", name: NAME, scope: "user", remove });
  console.log(`OK: Claude Code now has the MCP server "${NAME}" (${access === "read" ? "read only" : "can spend"}).`);
  console.log(`Check it with: claude mcp list   (look for ${NAME} ... Connected)`);
  console.log("Then open a new Claude Code session and type /mcp to see its tools.");
  console.log(`To remove it later: ${remove}   (or: just uninstall)`);
} else if (agent === "config") {
  const file = path.join(LAB, `mcp-config-${NAME}.json`);
  fs.writeFileSync(file, JSON.stringify({ mcpServers: { [NAME]: { command, args } } }, null, 2) + "\n");
  console.log(`OK: the MCP config is in ${path.relative(process.cwd(), file)}`);
  console.log("Copy its entry into your agent's MCP settings. It holds no secret: the key stays inside Docker.");
} else {
  console.log(`FAIL: unknown agent "${agent}". Use: just lab3b-mcp claude-code, or just lab3b-mcp config`);
  process.exit(1);
}
