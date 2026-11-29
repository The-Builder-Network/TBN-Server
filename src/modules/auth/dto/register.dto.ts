import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { toBool, toEmail, toTrimmed } from '../../../common/transforms.js';

export class RegisterDto {
  @Transform(toEmail)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @Transform(toTrimmed)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name!: string;

  @IsEnum(['HOMEOWNER', 'TRADESPERSON'])
  role!: 'HOMEOWNER' | 'TRADESPERSON';

  @IsOptional()
  @IsString()
  @Matches(/^\+44[1-9]\d{9}$/, {
    message: 'Phone must be a valid UK number (e.g. +447911123456)',
  })
  phone?: string;

  /**
   * TRADESPERSON only: chosen public username (/tradesperson/<username>).
   * Rules and uniqueness are enforced in AuthService for clear messages;
   * omitted by legacy clients, which get one derived from their name.
   */
  @IsOptional()
  @IsString()
  @MaxLength(60)
  username?: string;

  /** TRADESPERSON only: the trades they offer (validated against the DB). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  tradeSlugs?: string[];

  /** Optional marketing consent (never required to create an account). */
  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  marketingOptIn?: boolean;
}
