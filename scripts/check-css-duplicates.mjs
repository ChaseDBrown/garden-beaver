import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = process.cwd();
const SCAN_DIR = path.join(REPO_ROOT, 'src');

function collectCssFiles(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectCssFiles(fullPath));
    } else if (entry.isFile() && entry.name.endsWith('.css')) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function stripCommentsPreserveLines(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '));
}

function normalizeHeader(text) {
  return text.replace(/\s+/g, ' ').trim();
}

function findDuplicateSelectors(css) {
  const cleaned = stripCommentsPreserveLines(css);
  const seen = new Map();
  const contextStack = [];
  let inRuleBody = false;
  let ruleBodyDepth = 0;
  let headerStartLine = 1;
  let headerBuf = '';
  let line = 1;
  let quote = null;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    const prev = i > 0 ? cleaned[i - 1] : '';

    if (ch === '\n') {
      line++;
    }

    if (quote) {
      if (ch === quote && prev !== '\\') {
        quote = null;
      }
      if (!inRuleBody) headerBuf += ch;
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      if (!inRuleBody) {
        if (!headerBuf.trim()) headerStartLine = line;
        headerBuf += ch;
      }
      continue;
    }

    if (inRuleBody) {
      if (ch === '{') {
        ruleBodyDepth++;
      } else if (ch === '}') {
        ruleBodyDepth--;
        if (ruleBodyDepth === 0) {
          inRuleBody = false;
          headerBuf = '';
        }
      }
      continue;
    }

    if (ch === ';') {
      headerBuf = '';
      continue;
    }

    if (ch === '{') {
      const normalized = normalizeHeader(headerBuf);
      if (normalized.startsWith('@')) {
        contextStack.push(normalized);
      } else if (normalized) {
        const inKeyframes = contextStack.some((ctx) => /^@(?:-\w+-)?keyframes\b/i.test(ctx));
        if (!inKeyframes) {
          const contextKey = contextStack.join(' > ') || 'root';
          const key = `${contextKey}\0${normalized}`;
          if (!seen.has(key)) {
            seen.set(key, { context: contextKey, selector: normalized, lines: [] });
          }
          seen.get(key).lines.push(headerStartLine);
        }
        inRuleBody = true;
        ruleBodyDepth = 1;
      }
      headerBuf = '';
      continue;
    }

    if (ch === '}') {
      if (contextStack.length > 0) {
        contextStack.pop();
      }
      headerBuf = '';
      continue;
    }

    if (!headerBuf.trim() && !/\s/.test(ch)) {
      headerStartLine = line;
    }
    headerBuf += ch;
  }

  return Array.from(seen.values()).filter((entry) => entry.lines.length > 1);
}

const cssFiles = collectCssFiles(SCAN_DIR);
const failures = [];

for (const filePath of cssFiles) {
  const relPath = path.relative(REPO_ROOT, filePath);
  const content = fs.readFileSync(filePath, 'utf8');
  const duplicates = findDuplicateSelectors(content);
  for (const dup of duplicates) {
    failures.push(
      `${relPath}: duplicate selector "${dup.selector}" in [${dup.context}] at lines ${dup.lines.join(', ')}`,
    );
  }
}

if (failures.length > 0) {
  console.error('CSS duplicate selector check failed:');
  for (const line of failures) {
    console.error(`  - ${line}`);
  }
  process.exit(1);
}

console.log(`CSS duplicate selector check passed (${cssFiles.length} files scanned).`);
