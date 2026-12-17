import fs from 'node:fs';
import path from 'node:path';

const REPO_ROOT = process.cwd();
const GLOSSARY_PATH = path.join(REPO_ROOT, 'GLOSSARY.md');
const SCAN_DIRS = ['src', 'e2e'];
const SCAN_EXTENSIONS = new Set(['.ts', '.tsx', '.css']);

// Unambiguous single-word or compound terms from GLOSSARY.md _Avoid_ lists
// (multi-word phrases from _Avoid_ are also extracted automatically).
const UNAMBIGUOUS_SINGLE_AVOIDS = new Set([
  'blueprint',
  'heatmap',
  'onboarding',
  'schematic',
  'polygonobstacle',
  'shadowcaster',
  'obstaclecaster',
  'canopycaster',
  'catalogitem',
  'basemap',
  'plantlist',
  'shoppinglist',
  'flowerbed',
]);

function parseGlossaryAvoids(markdown) {
  const lines = markdown.split(/\r?\n/);
  const rules = [];
  let currentCanonical = null;

  for (const line of lines) {
    const headingMatch = line.match(/^\*\*([^*]+)\*\*:/);
    if (headingMatch) {
      currentCanonical = headingMatch[1].trim();
      continue;
    }

    const avoidMatch = line.match(/^_Avoid_:\s*(.+)$/);
    if (avoidMatch && currentCanonical) {
      const terms = avoidMatch[1]
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      for (const term of terms) {
        const words = term.split(/\s+/);
        if (words.length >= 2) {
          // Match space- or hyphen-separated multi-word phrases at word boundaries
          const pattern = words.map(escapeRegex).join('[\\s-]+');
          rules.push({
            canonical: currentCanonical,
            term,
            regex: new RegExp(`\\b${pattern}\\b`, 'gi'),
          });
        }

        const collapsed = term.toLowerCase().replace(/[\s-]+/g, '');
        if (words.length === 1 && UNAMBIGUOUS_SINGLE_AVOIDS.has(term.toLowerCase())) {
          rules.push({
            canonical: currentCanonical,
            term,
            regex: new RegExp(`\\b${escapeRegex(term)}\\b`, 'gi'),
          });
        } else if (words.length >= 2 && UNAMBIGUOUS_SINGLE_AVOIDS.has(collapsed)) {
          rules.push({
            canonical: currentCanonical,
            term: collapsed,
            regex: new RegExp(`\\b${escapeRegex(collapsed)}\\b`, 'gi'),
          });
        }
      }
    }
  }

  // Explicitly guard prototype-era `PolygonObstacle` and `ObstacleCaster`/`CanopyCaster`
  rules.push(
    { canonical: 'Obstacle', term: 'PolygonObstacle', regex: /\bPolygonObstacle\b/g },
    { canonical: 'Obstacle', term: 'ObstacleCaster', regex: /\bObstacleCaster\b/g },
    { canonical: 'Existing Feature', term: 'CanopyCaster', regex: /\bCanopyCaster\b/g },
  );

  return rules;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function walkFiles(dirPath, collected = []) {
  if (!fs.existsSync(dirPath)) return collected;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkFiles(fullPath, collected);
    } else if (SCAN_EXTENSIONS.has(path.extname(entry.name))) {
      collected.push(fullPath);
    }
  }
  return collected;
}

const glossaryMarkdown = fs.readFileSync(GLOSSARY_PATH, 'utf8');
const rules = parseGlossaryAvoids(glossaryMarkdown);
const files = SCAN_DIRS.flatMap((dir) => walkFiles(path.join(REPO_ROOT, dir)));
const violations = [];

for (const filePath of files) {
  const relPath = path.relative(REPO_ROOT, filePath);
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const lineText = lines[i];
    if (lineText.includes('glossary-ok')) continue;

    for (const rule of rules) {
      rule.regex.lastIndex = 0;
      const match = rule.regex.exec(lineText);
      if (match) {
        violations.push(`${relPath}:${i + 1}: avoided term "${match[0]}" — use "${rule.canonical}"`);
      }
    }
  }
}

if (violations.length > 0) {
  console.error(`Glossary check failed with ${violations.length} violation(s):`);
  for (const v of violations) {
    console.error(`  ${v}`);
  }
  process.exit(1);
}

console.log(`Glossary check passed (${files.length} files scanned).`);
