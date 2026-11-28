import {
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
} from 'class-validator';

const MAX_SITE_VALUE_LENGTH = 255;
const MAX_SITE_NOTE_LENGTH = 1000;

export class SiteOptionsDto {
  @IsInt()
  @IsPositive()
  id: number;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_SITE_NOTE_LENGTH)
  note?: string;

  @IsOptional()
  @IsString()
  @MaxLength(MAX_SITE_VALUE_LENGTH)
  value?: string;
}
