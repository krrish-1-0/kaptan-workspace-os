#!/usr/bin/env node
/**
 * Lightweight zero-dependency configuration validator for WarpMesh.
 * Verifies required config files exist and parse cleanly.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

/**
 * Strip inline comments outside of quoted strings.
 */
function stripComment(line) {
  let inSingle = false;
  let inDouble = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && inDouble) {
      i++;
      continue;
    }
    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;
    else if (ch === '#' && !inSingle && !inDouble) {
      return line.slice(0, i);
    }
  }
  return line;
}

/**
 * Validate basic JSON file existence, syntax, and custom assertions.
 */
function validateJsonFile(relPath, checkFn) {
  const fullPath = path.join(ROOT_DIR, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${relPath}`);
  }
  const raw = fs.readFileSync(fullPath, 'utf8');
  let parsed;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    throw new Error(`Invalid JSON in ${relPath}: ${err.message}`);
  }
  if (checkFn) checkFn(parsed);
  return parsed;
}

/**
 * Lightweight TOML syntax & structure validator (supports tables, array-of-tables,
 * multi-line arrays, inline tables, and scalar key-value assignments).
 */
function validateWranglerToml(relPath) {
  const fullPath = path.join(ROOT_DIR, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${relPath}`);
  }
  const raw = fs.readFileSync(fullPath, 'utf8');
  const lines = raw.split(/\r?\n/);

  let bracketDepth = 0;
  let braceDepth = 0;
  let currentSection = 'root';
  const sections = new Set(['root']);
  const keys = new Set();

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const stripped = stripComment(lines[idx]).trim();
    if (!stripped) continue;

    // Check unclosed quotes on single-line entries
    let inSingle = false;
    let inDouble = false;
    for (let i = 0; i < stripped.length; i++) {
      const ch = stripped[i];
      if (ch === '\\' && inDouble) {
        i++;
        continue;
      }
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
    }
    if (inSingle || inDouble) {
      throw new Error(`${relPath}:${lineNo} has an unclosed string literal`);
    }

    if (bracketDepth === 0 && braceDepth === 0) {
      if (stripped.startsWith('[[')) {
        const m = stripped.match(/^\[\[([A-Za-z0-9_.-]+)\]\]$/);
        if (!m) throw new Error(`${relPath}:${lineNo} invalid array-of-tables header: ${stripped}`);
        currentSection = m[1];
        sections.add(currentSection);
        continue;
      }
      if (stripped.startsWith('[')) {
        const m = stripped.match(/^\[([A-Za-z0-9_.-]+)\]$/);
        if (!m) throw new Error(`${relPath}:${lineNo} invalid table header: ${stripped}`);
        currentSection = m[1];
        sections.add(currentSection);
        continue;
      }

      const eqIdx = stripped.indexOf('=');
      if (eqIdx === -1) {
        throw new Error(`${relPath}:${lineNo} expected key = value, got: ${stripped}`);
      }
      const key = stripped.slice(0, eqIdx).trim();
      const val = stripped.slice(eqIdx + 1).trim();
      if (!/^[A-Za-z0-9_.-]+$/.test(key) || !val) {
        throw new Error(`${relPath}:${lineNo} invalid key/value assignment: ${stripped}`);
      }
      keys.add(`${currentSection}.${key}`);
    }

    // Track multi-line brackets/braces outside quotes
    inSingle = false;
    inDouble = false;
    for (let i = 0; i < stripped.length; i++) {
      const ch = stripped[i];
      if (ch === '\\' && inDouble) {
        i++;
        continue;
      }
      if (ch === "'" && !inDouble) inSingle = !inSingle;
      else if (ch === '"' && !inSingle) inDouble = !inDouble;
      else if (!inSingle && !inDouble) {
        if (ch === '[') bracketDepth++;
        else if (ch === ']') bracketDepth--;
        else if (ch === '{') braceDepth++;
        else if (ch === '}') braceDepth--;
        if (bracketDepth < 0 || braceDepth < 0) {
          throw new Error(`${relPath}:${lineNo} unexpected closing delimiter '${ch}'`);
        }
      }
    }
  }

  if (bracketDepth !== 0 || braceDepth !== 0) {
    throw new Error(`${relPath} has unclosed '[' or '{' delimiters`);
  }

  for (const required of ['root.name', 'root.main', 'root.compatibility_date']) {
    if (!keys.has(required)) {
      throw new Error(`${relPath} is missing required field '${required.replace('root.', '')}'`);
    }
  }
  if (!sections.has('durable_objects') || !keys.has('durable_objects.bindings')) {
    throw new Error(`${relPath} is missing [durable_objects] bindings`);
  }
  if (!sections.has('migrations')) {
    throw new Error(`${relPath} is missing [[migrations]] section`);
  }
}

/**
 * Lightweight YAML syntax & structure validator for render.yaml.
 */
function validateRenderYaml(relPath) {
  const fullPath = path.join(ROOT_DIR, relPath);
  if (!fs.existsSync(fullPath)) {
    throw new Error(`File not found: ${relPath}`);
  }
  const raw = fs.readFileSync(fullPath, 'utf8');
  const lines = raw.split(/\r?\n/);

  let hasServices = false;
  const foundKeys = new Set();

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNo = idx + 1;
    const rawLine = lines[idx];
    if (rawLine.includes('\t')) {
      throw new Error(`${relPath}:${lineNo} contains tab indentation (invalid in YAML)`);
    }
    const stripped = stripComment(rawLine).trim();
    if (!stripped) continue;

    if (stripped === 'services:') {
      hasServices = true;
      continue;
    }

    const itemMatch = stripped.match(/^(?:-\s+)?([A-Za-z0-9_-]+)\s*:(.*)$/);
    if (!itemMatch) {
      throw new Error(`${relPath}:${lineNo} invalid YAML mapping/list entry: ${stripped}`);
    }
    foundKeys.add(itemMatch[1]);
  }

  if (!hasServices) {
    throw new Error(`${relPath} is missing top-level 'services:' block`);
  }
  for (const required of ['type', 'name', 'runtime', 'rootDir', 'dockerfilePath']) {
    if (!foundKeys.has(required)) {
      throw new Error(`${relPath} is missing required service field '${required}'`);
    }
  }
}

const checks = [
  {
    file: 'client/package.json',
    run: () =>
      validateJsonFile('client/package.json', (pkg) => {
        if (!pkg.name || !pkg.scripts?.build || !pkg.scripts?.dev) {
          throw new Error('client/package.json must define name, scripts.dev, and scripts.build');
        }
      }),
  },
  {
    file: 'client/vercel.json',
    run: () =>
      validateJsonFile('client/vercel.json', (cfg) => {
        if (!Array.isArray(cfg.rewrites) || cfg.rewrites.length === 0) {
          throw new Error('client/vercel.json must define a non-empty rewrites array');
        }
      }),
  },
  {
    file: 'signaling-server/package.json',
    run: () =>
      validateJsonFile('signaling-server/package.json', (pkg) => {
        if (!pkg.name || !pkg.scripts?.dev || !pkg.scripts?.['deploy:cf']) {
          throw new Error('signaling-server/package.json must define name, scripts.dev, and scripts.deploy:cf');
        }
      }),
  },
  {
    file: 'signaling-server/wrangler.toml',
    run: () => validateWranglerToml('signaling-server/wrangler.toml'),
  },
  {
    file: 'render.yaml',
    run: () => validateRenderYaml('render.yaml'),
  },
];

let failed = 0;
console.log(`[WarpMesh] Validating configuration files in ${ROOT_DIR}...\n`);

for (const check of checks) {
  try {
    check.run();
    console.log(`  PASS  ${check.file}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${check.file} -> ${err.message}`);
  }
}

// Guard against accidentally shipping live Vercel OIDC tokens in client/.env.local
const envLocalPath = path.join(ROOT_DIR, 'client/.env.local');
if (fs.existsSync(envLocalPath)) {
  const envContent = fs.readFileSync(envLocalPath, 'utf8');
  if (/VERCEL_OIDC_TOKEN\s*=\s*["']?eyJ/.test(envContent)) {
    failed++;
    console.error('  FAIL  client/.env.local -> Live VERCEL_OIDC_TOKEN JWT detected');
  } else {
    console.log('  PASS  client/.env.local (no live secrets detected)');
  }
} else {
  console.log('  PASS  client/.env.local (absent; safe to share)');
}

console.log('');
if (failed > 0) {
  console.error(`[WarpMesh] Config validation failed with ${failed} error(s).`);
  process.exit(1);
}
console.log(`[WarpMesh] All ${checks.length} required config files validated cleanly.`);
