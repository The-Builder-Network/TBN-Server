import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';

/** Select for the `TradeWithService` API shape. */
export const tradeWithServiceSelect = {
  slug: true,
  name: true,
  serviceSlug: true,
  service: { select: { name: true, sortOrder: true } },
} satisfies Prisma.TradeSelect;

type TradeRow = Prisma.TradeGetPayload<{
  select: typeof tradeWithServiceSelect;
}>;

export interface TradeWithService {
  slug: string;
  name: string;
  serviceSlug: string;
  serviceName: string;
}

/** API shape, sorted by service (master order) then trade name. */
export function toTradesWithService(rows: TradeRow[]): TradeWithService[] {
  return [...rows]
    .sort(
      (a, b) =>
        a.service.sortOrder - b.service.sortOrder ||
        a.name.localeCompare(b.name),
    )
    .map((t) => ({
      slug: t.slug,
      name: t.name,
      serviceSlug: t.serviceSlug,
      serviceName: t.service.name,
    }));
}

/** "Kitchen Fitter" → "Kitchen Fitters", "Skip Hire Company" → "Skip Hire Companies". */
export function pluralTrade(name: string): string {
  if (/[^aeiou]y$/i.test(name)) return `${name.slice(0, -1)}ies`;
  if (/(s|x|z|ch|sh)$/i.test(name)) return `${name}es`;
  return `${name}s`;
}

@Injectable()
export class TaxonomyService {
  constructor(private readonly prisma: PrismaService) {}

  async getTaxonomy() {
    const [services, trades] = await Promise.all([
      this.prisma.service.findMany({
        orderBy: { sortOrder: 'asc' },
        select: { slug: true, name: true, sortOrder: true },
      }),
      this.prisma.trade.findMany({
        orderBy: [{ service: { sortOrder: 'asc' } }, { name: 'asc' }],
        select: {
          slug: true,
          name: true,
          serviceSlug: true,
          leadFeeCredits: true,
        },
      }),
    ]);
    return { services, trades };
  }

  /** The trade (with its service), or 400 if the slug is unknown. */
  async requireTrade(slug: string) {
    const trade = await this.prisma.trade.findUnique({
      where: { slug },
      include: { service: { select: { slug: true, name: true } } },
    });
    if (!trade) throw new BadRequestException(`Unknown trade: ${slug}`);
    return trade;
  }

  /** De-duplicated slugs, all known, or 400 naming the unknown ones. */
  async requireTrades(slugs: string[]): Promise<string[]> {
    const unique = [...new Set(slugs)];
    const found = await this.prisma.trade.findMany({
      where: { slug: { in: unique } },
      select: { slug: true },
    });
    const known = new Set(found.map((t) => t.slug));
    const unknown = unique.filter((s) => !known.has(s));
    if (unknown.length)
      throw new BadRequestException(`Unknown trade(s): ${unknown.join(', ')}`);
    return unique;
  }

  async requireService(slug: string) {
    const service = await this.prisma.service.findUnique({ where: { slug } });
    if (!service) throw new BadRequestException(`Unknown service: ${slug}`);
    return service;
  }
}
