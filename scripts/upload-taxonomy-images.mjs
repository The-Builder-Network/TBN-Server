/**
 * Upload service/trade images (named <slug>.webp) to S3 under taxonomy/<kind>/ and record them in
 * the TBN-Web image manifest (src/data/taxonomy/image-manifest.json). Safe to re-run; reuses AWS_* from .env.
 *   node scripts/upload-taxonomy-images.mjs services "<folder>"
 *   node scripts/upload-taxonomy-images.mjs trades "<folder>" [--dry-run]
 */
import 'dotenv/config';
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';

const [kind, dir] = process.argv.slice(2);
const dry = process.argv.includes('--dry-run');
if (!['services', 'trades'].includes(kind) || !dir) {
  console.error('usage: upload-taxonomy-images.mjs <services|trades> <folder> [--dry-run]');
  process.exit(1);
}
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const tax = JSON.parse(readFileSync(path.join(root, 'prisma/data/taxonomy.json'), 'utf8'));
const valid = new Set(tax[kind].map((x) => x.slug));
const manifestPath = path.join(root, '..', 'TBN-Web/src/data/taxonomy/image-manifest.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

const all = readdirSync(dir).filter((f) => f.endsWith('.webp'));
const files = all.filter((f) => valid.has(f.slice(0, -5)));
const skipped = all.filter((f) => !files.includes(f));
if (skipped.length) console.warn('Skipping (not a known slug):', skipped.join(', '));
console.log(`${files.length} ${kind} images (${valid.size - files.length} slugs without one)`);
if (dry) process.exit(0);

const s3 = new S3Client({ region: process.env.AWS_REGION });
for (const f of files) {
  await s3.send(
    new PutObjectCommand({
      Bucket: process.env.AWS_S3_BUCKET,
      Key: `taxonomy/${kind}/${f}`,
      Body: readFileSync(path.join(dir, f)),
      ContentType: 'image/webp',
      CacheControl: 'public, max-age=86400',
    }),
  );
}
manifest[kind] = [...new Set([...manifest[kind], ...files.map((f) => f.slice(0, -5))])].sort();
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
console.log(`uploaded ${files.length}; manifest now lists ${manifest[kind].length} ${kind}`);
