import {
  IsBoolean,
  IsString,
  IsOptional,
  MinLength,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { stripHtml } from '../../../common/sanitize.helper.js';
import { toBool } from '../../../common/transforms.js';

export class CreateQuestionDto {
  @Transform(({ value }: { value: unknown }) => stripHtml(value))
  @IsString()
  @MinLength(5)
  @MaxLength(200)
  title!: string;

  @Transform(({ value }: { value: unknown }) => stripHtml(value))
  @IsString()
  @MinLength(10)
  @MaxLength(5000)
  body!: string;

  /** Optional trade; the question's service is derived from it. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  tradeSlug?: string;

  /** Show "Anonymous" instead of the asker's name on public views. */
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  hideAuthorName?: boolean;

  /** Legacy: used only when no trade is given. */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  serviceSlug?: string;
}
