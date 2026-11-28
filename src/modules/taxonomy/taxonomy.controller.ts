import { Controller, Get, Header } from '@nestjs/common';
import { TaxonomyService } from './taxonomy.service.js';

@Controller('api/v1/taxonomy')
export class TaxonomyController {
  constructor(private readonly taxonomy: TaxonomyService) {}

  /** Public: every service and trade with its current lead fee. */
  @Get()
  @Header('Cache-Control', 'public, max-age=300')
  getTaxonomy() {
    return this.taxonomy.getTaxonomy();
  }
}
