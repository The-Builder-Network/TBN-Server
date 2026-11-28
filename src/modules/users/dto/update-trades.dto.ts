import { ArrayMaxSize, IsArray, IsString, MaxLength } from 'class-validator';

/** Replaces the tradesperson's whole set of trades (slugs are checked against the DB). */
export class UpdateTradesDto {
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  tradeSlugs!: string[];
}
