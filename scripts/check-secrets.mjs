#!/usr/bin/env node
// scripts/check-secrets.mjs – Lightweight pre-commit & CI secret guard.
// Blocks committing .env secrets, private key files, or real webhook/API credentials.

import { execSync } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

const FORBIDDEN_FILES = [
  /^\.env$/,
  /^\.env\.(?!example$).+$/,
  /\.(pem|key|cert|crt|p12|pfx)$/i,
  /^serviceAccountKey\.json$/i,
  /firebase-adminsdk.*\.json$/i,
  /^secrets\//i,
  /^config\/secrets\./i,
];

const SECRET_PATTERNS = [
  { name: "Zapier Catch Hook", re: /https:\/\/hooks\.zapier\.com\/hooks\/catch\/\d+\/[A-Za-z0-9_-]{8,}/g },
  { name: "Google / Gemini API Key", re: /AIza[0-9A-Za-z_-]{20,}/g },
  { name: "OpenAI / Anthropic Secret Key", re: /\bsk-(?:proj-|ant-)?[A-Za-z0-9_-]{20,}\b/g },
  { name: "GitHub Token", re: /\b(?:ghp_|gho_|ghu_|github_pat_)[A-Za-z0-9_]{20,}\b/g },
  { name: "AWS Access Key", re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: "Private Key Block", re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----/g },
];

const useStaged = process.argv.includes("--staged");
const cmd = useStaged
  ? "git diff --cached --name-only --diff-filter=ACMR"
  : "git ls-files";

const files = execSync(cmd, { encoding: "utf8" })
  .split(/\r?\n/)
  .map((s) => s.trim())
  .filter(Boolean);

let violations = 0;

for (const file of files) {
  if (FORBIDDEN_FILES.some((rx) => rx.test(file))) {
    console.error(`[SECRET GUARD] Forbidden sensitive file tracked/staged: ${file}`);
    violations++;
    continue;
  }

  if (file === ".env.example" || file.endsWith(".png") || file.endsWith(".ico") || !existsSync(file)) {
    continue;
  }

  const content = readFileSync(file, "utf8");
  for (const { name, re } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(content)) {
      console.error(`[SECRET GUARD] Potential ${name} found in ${file}`);
      violations++;
    }
  }
}

if (violations > 0) {
  console.error(`\nCommit/check blocked: ${violations} secret hygiene issue(s) found.`);
  process.exit(1);
}

console.log(`Secret guard passed (${files.length} file(s) checked).`);
