import fs from 'node:fs';
import path from 'node:path';

// The hosted build is served from a subpath (GitHub Pages project site), so
// root-absolute asset URLs in dist/ would 404. Run after `npm run build`.
const DIST_DIR = path.join(process.cwd(), 'dist');
const ABSOLUTE_URL = /(?:src|href)=["']\/(?!\/)|url\(\s*["']?\/(?!\/)/g;

if (!fs.existsSync(DIST_DIR)) {
  console.error('dist/ not found. Run `npm run build` first.');
  process.exit(1);
}

function collect(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return collect(full);
    return /\.(html|css)$/.test(entry.name) ? [full] : [];
  });
}

const violations = [];
for (const file of collect(DIST_DIR)) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (line.match(ABSOLUTE_URL)) {
      violations.push(`${path.relative(process.cwd(), file)}:${i + 1}: ${line.trim().slice(0, 120)}`);
    }
  });
}

if (violations.length > 0) {
  console.error('Root-absolute URLs break subpath hosting (use relative URLs):');
  violations.forEach((v) => console.error(`  ${v}`));
  process.exit(1);
}
console.log('Dist path check passed.');
