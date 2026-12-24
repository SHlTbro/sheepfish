#!/usr/bin/env node
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const DEFAULT_DB =
  process.env.DATABASE_URL ??
  "postgresql://sheepfish:sheepfish@127.0.0.1:5432/sheepfish_test";
const DEFAULT_CHROME =
  process.env.PLAYWRIGHT_CHROME_PATH ??
  (fs.existsSync("/usr/bin/google-chrome") ? "/usr/bin/google-chrome" : "");

function parseArgs(argv) {
  const [command, ...rest] = argv;
  const flags = {};
  for (let i = 0; i < rest.length; i += 1) {
    const token = rest[i];
    if (token && token.startsWith("--")) {
      const key = token.slice(2);
      const next = rest[i + 1];
      if (next && !next.startsWith("--")) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = "true";
      }
    }
  }
  return { command, flags };
}

function getRunPaths(runId, evidenceOverride) {
  const safeId = runId.replace(/[^a-zA-Z0-9._-]/g, "_");
  const runDir = path.join("/tmp", `sheepfish-verify-${safeId}`);
  const evidenceDir = evidenceOverride
    ? path.resolve(evidenceOverride)
    : path.join("/tmp", `sheepfish-evidence-${safeId}`);
  return {
    runDir,
    stateFile: path.join(runDir, "state.json"),
    uploadsDir: path.join(runDir, "uploads"),
    logFile: path.join(runDir, "server.log"),
    evidenceDir,
  };
}

function readState(stateFile) {
  if (!fs.existsSync(stateFile)) {
    throw new Error(`No active verification state at ${stateFile}. Run 'launch' first.`);
  }
  return JSON.parse(fs.readFileSync(stateFile, "utf8"));
}

function isPidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function waitForReady(baseUrl, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const healthRes = await fetch(`${baseUrl}/api/health`);
      const homeRes = await fetch(`${baseUrl}/`);
      if (healthRes.status === 200 && homeRes.status === 200) {
        const body = await healthRes.json();
        if (body?.status === "ok" && body?.database === "connected") {
          return;
        }
      }
    } catch {
      // Server still booting
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${baseUrl}/api/health and / to become ready.`);
}

async function cmdLaunch(flags) {
  const runId = flags["run-id"] ?? "default";
  const port = Number(flags.port ?? process.env.VERIFY_PORT ?? 3110);
  const paths = getRunPaths(runId, flags["evidence-dir"]);

  if (fs.existsSync(paths.stateFile)) {
    const prev = readState(paths.stateFile);
    if (isPidAlive(prev.pid)) {
      throw new Error(`Run '${runId}' already active on PID ${prev.pid} (${prev.baseUrl}). Run cleanup first.`);
    }
  }

  fs.mkdirSync(paths.uploadsDir, { recursive: true });
  const env = {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: DEFAULT_DB,
    STORAGE_DRIVER: "local",
    LOCAL_STORAGE_DIR: paths.uploadsDir,
    ADMIN_BOOTSTRAP_USERNAME: process.env.ADMIN_BOOTSTRAP_USERNAME ?? "admin",
    ADMIN_BOOTSTRAP_PASSWORD: process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "sheepfish-e2e-pass1",
    COOKIE_SECURE: "auto",
  };

  const outFd = fs.openSync(paths.logFile, "w");
  const child = spawn("npx", ["next", "start", "-p", String(port), "-H", "127.0.0.1"], {
    cwd: ROOT,
    env,
    detached: true,
    stdio: ["ignore", outFd, outFd],
  });
  child.unref();

  const baseUrl = `http://127.0.0.1:${port}`;
  const state = {
    runId,
    pid: child.pid,
    port,
    baseUrl,
    databaseUrl: DEFAULT_DB,
    uploadsDir: paths.uploadsDir,
    logFile: paths.logFile,
    startedAt: new Date().toISOString(),
  };
  fs.writeFileSync(paths.stateFile, JSON.stringify(state, null, 2));

  try {
    await waitForReady(baseUrl);
  } catch (err) {
    if (child.pid && isPidAlive(child.pid)) {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        process.kill(child.pid, "SIGTERM");
      }
    }
    throw err;
  }

  console.log(`LAUNCH OK: runId=${runId} pid=${child.pid} url=${baseUrl}`);
}

async function cmdDoctor(flags) {
  const runId = flags["run-id"] ?? "default";
  const paths = getRunPaths(runId, flags["evidence-dir"]);
  const state = readState(paths.stateFile);

  if (!isPidAlive(state.pid)) {
    throw new Error(`Doctor failed: PID ${state.pid} is not running.`);
  }

  const healthRes = await fetch(`${state.baseUrl}/api/health`);
  const healthJson = await healthRes.json();
  if (healthRes.status !== 200 || healthJson?.database !== "connected") {
    throw new Error(`Doctor failed: /api/health returned ${healthRes.status}`);
  }

  const publicRes = await fetch(`${state.baseUrl}/api/public/profile`);
  const publicJson = await publicRes.json();
  if (publicRes.status !== 200 || "defaultWatermarkText" in publicJson) {
    throw new Error("Doctor failed: /api/public/profile unhealthy or leaked admin field");
  }

  const adminRes = await fetch(`${state.baseUrl}/api/admin/profile`);
  if (adminRes.status !== 401) {
    throw new Error(`Doctor failed: unauthenticated /api/admin/profile returned ${adminRes.status}`);
  }

  const publicCostumesRes = await fetch(`${state.baseUrl}/api/public/costumes`);
  const publicCostumesJson = await publicCostumesRes.json();
  if (publicCostumesRes.status !== 200 || !Array.isArray(publicCostumesJson?.items)) {
    throw new Error(`Doctor failed: /api/public/costumes returned ${publicCostumesRes.status}`);
  }

  const adminCostumesRes = await fetch(`${state.baseUrl}/api/admin/costumes`);
  if (adminCostumesRes.status !== 401) {
    throw new Error(
      `Doctor failed: unauthenticated /api/admin/costumes returned ${adminCostumesRes.status}`
    );
  }

  for (const adminPath of [
    "/api/admin/costumes/1/media",
    "/api/admin/costumes/1/links",
    "/api/admin/rules",
    "/api/admin/packing",
    "/api/admin/schedule",
  ]) {
    const res = await fetch(`${state.baseUrl}${adminPath}`);
    if (res.status !== 401) {
      throw new Error(`Doctor failed: unauthenticated ${adminPath} returned ${res.status}`);
    }
  }

  const publicRulesRes = await fetch(`${state.baseUrl}/api/public/rules`);
  if (publicRulesRes.status !== 200) {
    throw new Error(`Doctor failed: /api/public/rules returned ${publicRulesRes.status}`);
  }

  const publicPackingRes = await fetch(`${state.baseUrl}/api/public/packing`);
  const publicPackingText = await publicPackingRes.text();
  if (
    publicPackingRes.status !== 200 ||
    publicPackingText.includes("objectKey") ||
    publicPackingText.includes("coverObjectKey")
  ) {
    throw new Error(
      `Doctor failed: /api/public/packing returned ${publicPackingRes.status} or leaked objectKey`
    );
  }

  const blankMonthRes = await fetch(
    `${state.baseUrl}/api/public/costumes/nonexistent-doctor/schedule?month=%20`
  );
  if (blankMonthRes.status !== 400) {
    throw new Error(
      `Doctor failed: public schedule blank month returned ${blankMonthRes.status}`
    );
  }

  console.log(
    `DOCTOR OK: pid=${state.pid} url=${state.baseUrl} health=200 publicProfile=sanitized publicCostumes=200 publicRules=200 publicPacking=sanitized scheduleBlankMonth=400 adminGuards=401`
  );
}

async function cmdDrive(flags) {
  const runId = flags["run-id"] ?? "default";
  const paths = getRunPaths(runId, flags["evidence-dir"]);
  const state = readState(paths.stateFile);
  fs.mkdirSync(paths.evidenceDir, { recursive: true });

  const specArg = flags.spec ? [flags.spec] : [];
  const pwArgs = ["playwright", "test", ...specArg];
  const env = {
    ...process.env,
    PLAYWRIGHT_SKIP_SERVER: "1",
    PLAYWRIGHT_BASE_URL: state.baseUrl,
    VERIFY_EVIDENCE_DIR: paths.evidenceDir,
    DATABASE_URL: state.databaseUrl,
    LOCAL_STORAGE_DIR: state.uploadsDir,
    ADMIN_BOOTSTRAP_USERNAME: process.env.ADMIN_BOOTSTRAP_USERNAME ?? "admin",
    ADMIN_BOOTSTRAP_PASSWORD: process.env.ADMIN_BOOTSTRAP_PASSWORD ?? "sheepfish-e2e-pass1",
    ...(DEFAULT_CHROME ? { PLAYWRIGHT_CHROME_PATH: DEFAULT_CHROME } : {}),
  };

  const result = spawnSync("npx", pwArgs, {
    cwd: ROOT,
    env,
    encoding: "utf8",
  });

  const summary = {
    runId,
    baseUrl: state.baseUrl,
    spec: flags.spec ?? "all",
    exitCode: result.status,
    executedAt: new Date().toISOString(),
    stdout: result.stdout,
    stderr: result.stderr,
  };
  fs.writeFileSync(
    path.join(paths.evidenceDir, "drive-summary.json"),
    JSON.stringify(summary, null, 2)
  );

  process.stdout.write(result.stdout ?? "");
  process.stderr.write(result.stderr ?? "");
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
  console.log(`DRIVE OK: evidence saved at ${paths.evidenceDir}`);
}

async function cmdCleanup(flags) {
  const runId = flags["run-id"] ?? "default";
  const paths = getRunPaths(runId, flags["evidence-dir"]);
  if (fs.existsSync(paths.stateFile)) {
    const state = readState(paths.stateFile);
    if (state.pid && isPidAlive(state.pid)) {
      try {
        process.kill(-state.pid, "SIGTERM");
      } catch {
        try {
          process.kill(state.pid, "SIGTERM");
        } catch {
          // Already exited
        }
      }
      await new Promise((r) => setTimeout(r, 300));
    }
  }
  fs.rmSync(paths.runDir, { recursive: true, force: true });
  console.log(`CLEANUP OK: removed ${paths.runDir} (evidence preserved at ${paths.evidenceDir})`);
}

const { command, flags } = parseArgs(process.argv.slice(2));
const handlers = {
  launch: cmdLaunch,
  doctor: cmdDoctor,
  drive: cmdDrive,
  cleanup: cmdCleanup,
};

if (!command || !(command in handlers)) {
  console.error("Usage: verify-sheepfish.mjs <launch|doctor|drive|cleanup> [--run-id <id>] [--port <n>] [--spec <path>] [--evidence-dir <dir>]");
  process.exit(1);
}

handlers[command](flags).catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
