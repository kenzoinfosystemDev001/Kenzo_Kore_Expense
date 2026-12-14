import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class LoginDto {
  // A username (e.g. "sujalkumar") or an email address
  @IsString({ message: 'Username or email is required' })
  @IsNotEmpty({ message: 'Username or email is required' })
  @MaxLength(254, { message: 'Username or email is too long' })
  email: string;

  @IsString()
  @IsNotEmpty({ message: 'Password is required' })
  password: string;
}

export class RefreshTokenDto {
  @IsString()
  @IsNotEmpty({ message: 'Refresh token is required' })
  refreshToken: string;
}
