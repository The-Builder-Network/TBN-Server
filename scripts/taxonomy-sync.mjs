/**
 * The trade/service taxonomy has one master copy: prisma/data/taxonomy.json (+ taxonomy-legacy.json).
 *   node scripts/taxonomy-sync.mjs           validate, then copy both files into ../TBN-Web/src/data/taxonomy/
 *   node scripts/taxonomy-sync.mjs --check   validate and fail if the TBN-Web copy differs (no writes)
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(root, 'prisma', 'data');
const webDir = path.join(root, '..', 'TBN-Web', 'src', 'data', 'taxonomy');
const files = ['taxonomy.json', 'taxonomy-legacy.json'];
const check = process.argv.includes('--check');

const { services, trades } = JSON.parse(readFileSync(path.join(srcDir, 'taxonomy.json'), 'utf8'));
const legacy = JSON.parse(readFileSync(path.join(srcDir, 'taxonomy-legacy.json'), 'utf8'));
const errors = [];
const slugRe = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const dup = (xs) => xs.filter((x, i) => xs.indexOf(x) !== i);

const svcSlugs = new Set(services.map((s) => s.slug));
const tradeSlugs = new Set(trades.map((t) => t.slug));
for (const d of dup(services.map((s) => s.slug))) errors.push(`duplicate service slug ${d}`);
for (const d of dup(trades.map((t) => t.slug))) errors.push(`duplicate trade slug ${d}`);
for (const d of dup(trades.map((t) => t.name.toLowerCase()))) errors.push(`duplicate trade name ${d}`);
for (const s of services) if (!slugRe.test(s.slug)) errors.push(`bad service slug ${s.slug}`);
for (const t of trades) {
  if (!slugRe.test(t.slug)) errors.push(`bad trade slug ${t.slug}`);
  if (!svcSlugs.has(t.serviceSlug)) errors.push(`trade ${t.slug} has unknown service ${t.serviceSlug}`);
  if (!Number.isInteger(t.leadFeeCredits) || t.leadFeeCredits < 0 || t.leadFeeCredits > 500)
    errors.push(`trade ${t.slug} has bad fee ${t.leadFeeCredits}`);
}
for (const s of services) if (!trades.some((t) => t.serviceSlug === s.slug)) errors.push(`service ${s.slug} has no trades`);
for (const [o, n] of Object.entries(legacy.services)) if (!svcSlugs.has(n)) errors.push(`legacy service ${o} -> unknown ${n}`);
for (const [o, n] of Object.entries(legacy.trades)) if (!tradeSlugs.has(n)) errors.push(`legacy trade ${o} -> unknown ${n}`);

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}

if (check) {
  const stale = files.filter(
    (f) => !existsSync(path.join(webDir, f)) || readFileSync(path.join(webDir, f), 'utf8') !== readFileSync(path.join(srcDir, f), 'utf8'),
  );
  if (stale.length) {
    console.error(`TBN-Web copy is out of date: ${stale.join(', ')}. Run: node scripts/taxonomy-sync.mjs`);
    process.exit(1);
  }
} else {
  mkdirSync(webDir, { recursive: true });
  for (const f of files) writeFileSync(path.join(webDir, f), readFileSync(path.join(srcDir, f), 'utf8'));
}
console.log(`taxonomy ok: ${services.length} services, ${trades.length} trades${check ? ' (web copy in sync)' : ' (copied to TBN-Web)'}`);
