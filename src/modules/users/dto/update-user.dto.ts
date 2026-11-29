import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { toBool, toTrimmed } from '../../../common/transforms.js';
import {
  UK_PHONE_E164,
  UK_PHONE_MESSAGE,
  toUkPhone,
} from '../../../common/uk-phone.js';

export class UpdateUserDto {
  @IsOptional()
  @Transform(toTrimmed)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name?: string;

  @IsOptional()
  @Transform(toUkPhone)
  @IsString()
  @Matches(UK_PHONE_E164, { message: UK_PHONE_MESSAGE })
  phone?: string;

  @IsOptional()
  @Transform(toBool)
  @IsBoolean()
  marketingOptIn?: boolean;
}

export class NotificationsPausedDto {
  @Transform(toBool)
  @IsBoolean()
  paused!: boolean;
}

export class DeleteAccountDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}
