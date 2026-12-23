#!/usr/bin/env node
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const errors = [];

function fail(msg) {
  errors.push(msg);
}

function readText(relPath) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return null;
  return fs.readFileSync(full, "utf8");
}

function walkFiles(dirRel, predicate = () => true) {
  const fullDir = path.join(ROOT, dirRel);
  if (!fs.existsSync(fullDir)) return [];
  const results = [];
  for (const entry of fs.readdirSync(fullDir, { withFileTypes: true })) {
    const rel = path.join(dirRel, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(rel, predicate));
    } else if (predicate(rel)) {
      results.push(rel);
    }
  }
  return results;
}

// 1. AGENTS.md and CLAUDE.md checks
const agentsText = readText("AGENTS.md");
if (!agentsText) {
  fail("Missing root AGENTS.md");
} else {
  const lineCount = agentsText.split(/\r?\n/).length;
  if (lineCount > 70) {
    fail(`AGENTS.md exceeds line budget (${lineCount} > 70 lines). Keep AGENTS.md concise.`);
  }
}

const claudeText = readText("CLAUDE.md");
if (!claudeText || claudeText.trim() !== "@AGENTS.md") {
  fail("CLAUDE.md must exist and contain solely '@AGENTS.md'.");
}

// 2. Living docs bidirectional index & anti-rot checks
const livingDocs = walkFiles("docs", (rel) => rel.endsWith(".md")).filter((rel) => {
  const norm = rel.replace(/\\/g, "/");
  return !norm.startsWith("docs/adr/") && !norm.startsWith("docs/specs/");
});

if (livingDocs.length > 5) {
  fail(`Too many living docs under docs/ (${livingDocs.length} > 5): ${livingDocs.join(", ")}`);
}

for (const doc of livingDocs) {
  const norm = doc.replace(/\\/g, "/");
  if (/index\.md$/i.test(norm)) {
    fail(`Forbidden intermediate index doc: ${norm}. Register directly in AGENTS.md.`);
  }
  if (/[-_]v\d+\.md$/i.test(norm)) {
    fail(`Forbidden versioned living doc: ${norm}. Update living docs in-place.`);
  }
  if (agentsText && !agentsText.includes(norm)) {
    fail(`Orphan living doc not indexed in AGENTS.md: ${norm}`);
  }
}

// 3. docs/specs exit gate
const specDocs = walkFiles("docs/specs", (rel) => rel.endsWith(".md"));
if (specDocs.length > 5) {
  fail(`Too many concurrent ephemeral specs in docs/specs/ (${specDocs.length} > 5).`);
}
for (const spec of specDocs) {
  const content = readText(spec) || "";
  if (!/^---[\s\S]*?\bissue:\s*#\d+[\s\S]*?---/m.test(content)) {
    fail(`Ephemeral spec ${spec} must declare 'issue: #<id>' in YAML frontmatter.`);
  }
}

// 4. Broken repo path link checks across AGENTS.md, GLOSSARY.md, docs/**/*.md
const mdFilesToCheck = [
  "AGENTS.md",
  "GLOSSARY.md",
  ...walkFiles("docs", (rel) => rel.endsWith(".md")),
].filter((rel) => fs.existsSync(path.join(ROOT, rel)));

const knownRepoPrefixes = [".agents/", "docs/", "scripts/", "src/", "app/", ".github/"];
const exactRootFiles = new Set(["AGENTS.md", "CLAUDE.md", "GLOSSARY.md", "README.md"]);

for (const mdFile of mdFilesToCheck) {
  const text = readText(mdFile) || "";
  // Check markdown links to local paths (ignore http/https/mailto/#)
  const linkRe = /\[[^\]]+\]\(([^)]+)\)/g;
  for (const match of text.matchAll(linkRe)) {
    const target = match[1].split("#")[0].trim();
    if (!target || /^(https?:|mailto:|#)/i.test(target)) continue;
    const resolved = path.resolve(ROOT, path.dirname(mdFile), target);
    if (!fs.existsSync(resolved)) {
      fail(`Broken markdown link in ${mdFile}: '${target}'`);
    }
  }
  // Check backticked repo file references
  const tickRe = /`([^`\n]+)`/g;
  for (const match of text.matchAll(tickRe)) {
    const token = match[1].trim();
    if (token.includes(" ") || token.includes("*") || token.includes("<") || token.includes(":")) {
      continue;
    }
    const isTrackedPath =
      exactRootFiles.has(token) ||
      knownRepoPrefixes.some((p) => token.startsWith(p));
    if (!isTrackedPath) continue;
    // Allow forward-looking src/ or app/ references only in docs/architecture.md before app scaffold exists
    if ((token.startsWith("src/") || token.startsWith("app/")) && !fs.existsSync(path.join(ROOT, "package.json"))) {
      continue;
    }
    if (!fs.existsSync(path.join(ROOT, token))) {
      fail(`Broken path reference in ${mdFile}: \`${token}\``);
    }
  }
}

// 5. .agents/skills integrity check
const skillsRoot = path.join(ROOT, ".agents/skills");
if (!fs.existsSync(skillsRoot)) {
  fail("Missing .agents/skills directory.");
} else {
  const seenNames = new Map();
  for (const entry of fs.readdirSync(skillsRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skillMd = path.join(skillsRoot, entry.name, "SKILL.md");
    if (!fs.existsSync(skillMd)) {
      fail(`Skill directory .agents/skills/${entry.name} is missing SKILL.md`);
      continue;
    }
    const content = fs.readFileSync(skillMd, "utf8");
    const fm = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (!fm) {
      fail(`Skill .agents/skills/${entry.name}/SKILL.md is missing YAML frontmatter`);
      continue;
    }
    const nameMatch = fm[1].match(/^name:\s*["']?([^"'\r\n]+)["']?/m);
    const descMatch = fm[1].match(/^description:/m);
    if (!nameMatch || !descMatch) {
      fail(`Skill .agents/skills/${entry.name}/SKILL.md must define 'name' and 'description'`);
      continue;
    }
    const skillName = nameMatch[1].trim();
    if (seenNames.has(skillName)) {
      fail(`Duplicate skill name '${skillName}' in ${seenNames.get(skillName)} and ${entry.name}`);
    } else {
      seenNames.set(skillName, entry.name);
    }
  }
}

// 6. Code redline static checks (active once src/ or app/ exists)
const codeFiles = [
  ...walkFiles("src", (rel) => /\.(ts|tsx|js|jsx|mjs)$/.test(rel)),
  ...walkFiles("app", (rel) => /\.(ts|tsx|js|jsx|mjs)$/.test(rel)),
].filter((rel) => !/\.test\.|\.spec\.|\/__tests__\//.test(rel));

const serverSecrets = ["DATABASE_URL", "S3_SECRET_ACCESS_KEY", "ADMIN_BOOTSTRAP_PASSWORD"];
for (const file of codeFiles) {
  const content = readText(file) || "";
  if (/\bMOCK_DATA\b/.test(content)) {
    fail(`Code redline violation in ${file}: MOCK_DATA is forbidden in production code.`);
  }
  if (/\bwindow\.confirm\s*\(/.test(content)) {
    fail(`Code redline violation in ${file}: bare window.confirm() is forbidden; use explicit UI confirmation.`);
  }
  const isClientComponent = /^\s*["']use client["']/.test(content);
  if (isClientComponent) {
    for (const secret of serverSecrets) {
      if (content.includes(secret)) {
        fail(`Security violation in client component ${file}: references server secret ${secret}.`);
      }
    }
  }
}

if (errors.length > 0) {
  console.error("Governance check FAILED:");
  for (const err of errors) {
    console.error(`  - ${err}`);
  }
  process.exit(1);
}

console.log(
  `Governance check PASSED (${livingDocs.length} living docs, ${fs.readdirSync(skillsRoot).length} skills, ${codeFiles.length} code files scanned).`
);
