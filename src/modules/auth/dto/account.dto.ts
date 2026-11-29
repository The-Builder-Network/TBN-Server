import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { toEmail } from '../../../common/transforms.js';
import {
  UK_PHONE_E164,
  UK_PHONE_MESSAGE,
  toUkPhone,
} from '../../../common/uk-phone.js';

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(128)
  newPassword!: string;
}

export class CheckEmailDto {
  @Transform(toEmail)
  @IsEmail()
  email!: string;
}

export class UsernameAvailableDto {
  @IsString()
  @MaxLength(60)
  username!: string;
}

export class CheckPhoneDto {
  @Transform(toUkPhone)
  @IsString()
  @Matches(UK_PHONE_E164, { message: UK_PHONE_MESSAGE })
  phone!: string;
}
