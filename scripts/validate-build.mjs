import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const scanRoots = ["api", "assets", "scripts"];
const errors = [];
const warnings = [];

function walk(directory) {
  if (!existsSync(directory)) return [];
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".git" || entry.name === ".vercel") continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) files.push(...walk(path));
    else if (entry.isFile() && /\.(?:cjs|js|mjs)$/.test(entry.name)) files.push(path);
  }
  return files;
}

function readJson(path) {
  try {
    return JSON.parse(readFileSync(join(root, path), "utf8"));
  } catch (error) {
    errors.push(`Invalid or unreadable JSON in ${path}: ${error.message}`);
    return null;
  }
}

for (const path of ["package.json", "package-lock.json", "vercel.json"]) {
  if (!existsSync(join(root, path))) errors.push(`Required configuration file is missing: ${path}`);
}

const packageJson = readJson("package.json");
const lockFile = readJson("package-lock.json");
const vercel = readJson("vercel.json");

let checked = 0;
for (const directory of scanRoots) {
  for (const file of walk(join(root, directory))) {
    checked += 1;
    const result = spawnSync(process.execPath, ["--check", file], {
      cwd: root,
      encoding: "utf8",
      maxBuffer: 1024 * 1024
    });
    if (result.error || result.status !== 0) {
      const detail = (result.stderr || result.stdout || result.error?.message || "Syntax check failed").trim();
      errors.push(`JavaScript syntax error in ${relative(root, file)}: ${detail}`);
    }
  }
}

if (vercel) {
  for (const functionPath of Object.keys(vercel.functions || {})) {
    if (!existsSync(join(root, functionPath))) {
      errors.push(`Vercel function mapping points to a missing file: ${functionPath}`);
    }
  }

  for (const cron of vercel.crons || []) {
    const route = String(cron.path || "").replace(/^\/api\//, "");
    const routeFile = join(root, "api", route + ".js");
    if (!cron.path?.startsWith("/api/") || !existsSync(routeFile)) {
      errors.push(`Vercel cron route does not resolve to an API file: ${cron.path || "(missing path)"}`);
    }
  }
}

if (packageJson && lockFile) {
  const declared = packageJson.dependencies || {};
  const locked = lockFile.packages?.[""]?.dependencies || {};
  const missing = Object.keys(declared).filter(name => locked[name] !== declared[name]);
  if (missing.length) {
    warnings.push(
      `package-lock.json is out of sync with package.json for: ${missing.join(", ")}. Refresh the lockfile before using npm ci.`
    );
  }
}

for (const warning of warnings) console.warn(`[visionhr-check] WARN: ${warning}`);
for (const error of errors) console.error(`[visionhr-check] ERROR: ${error}`);

if (errors.length) {
  console.error(`[visionhr-check] FAILED: ${errors.length} issue(s); checked ${checked} JavaScript file(s).`);
  process.exitCode = 1;
} else {
  console.log(`[visionhr-check] PASS: ${checked} JavaScript file(s), JSON configuration, Vercel function mappings and cron routes checked.`);
}
