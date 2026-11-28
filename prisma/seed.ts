import 'dotenv/config';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter } as any);

// Master taxonomy (see scripts/taxonomy-sync.mjs). Run from the TBN-Server folder.
interface Taxonomy {
  services: { slug: string; name: string; sortOrder: number }[];
  trades: { slug: string; name: string; serviceSlug: string; leadFeeCredits: number }[];
}
const taxonomy: Taxonomy = JSON.parse(
  readFileSync(path.join(process.cwd(), 'prisma', 'data', 'taxonomy.json'), 'utf8'),
);

async function main() {
  const [dbServices, dbTrades] = await Promise.all([
    prisma.service.findMany(),
    prisma.trade.findMany(),
  ]);
  const svcBySlug = new Map(dbServices.map((s) => [s.slug, s]));
  const tradeBySlug = new Map(dbTrades.map((t) => [t.slug, t]));

  // Services: create missing, keep names and order in step with the master file.
  const newServices = taxonomy.services.filter((s) => !svcBySlug.has(s.slug));
  if (newServices.length) await prisma.service.createMany({ data: newServices });
  for (const s of taxonomy.services) {
    const cur = svcBySlug.get(s.slug);
    if (cur && (cur.name !== s.name || cur.sortOrder !== s.sortOrder)) {
      await prisma.service.update({ where: { slug: s.slug }, data: { name: s.name, sortOrder: s.sortOrder } });
    }
  }

  // Trades: the fee is only set on creation; admins own it afterwards (Admin › Lead fees).
  const newTrades = taxonomy.trades.filter((t) => !tradeBySlug.has(t.slug));
  if (newTrades.length) await prisma.trade.createMany({ data: newTrades });
  for (const t of taxonomy.trades) {
    const cur = tradeBySlug.get(t.slug);
    if (cur && (cur.name !== t.name || cur.serviceSlug !== t.serviceSlug)) {
      await prisma.trade.update({ where: { slug: t.slug }, data: { name: t.name, serviceSlug: t.serviceSlug } });
    }
  }

  const unknown = dbTrades.filter((t) => !taxonomy.trades.some((x) => x.slug === t.slug));
  if (unknown.length) console.warn(`! ${unknown.length} trades in the DB are not in taxonomy.json: ${unknown.map((t) => t.slug).join(', ')}`);
  console.log(
    `✓ taxonomy: ${taxonomy.services.length} services (${newServices.length} new), ${taxonomy.trades.length} trades (${newTrades.length} new)`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
