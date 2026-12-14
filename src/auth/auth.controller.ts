import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import type { AuthenticatedUser } from './auth.types.js';
import { AuthService } from './auth.service.js';
import {
  loginSchema,
  registerSchema,
  type Credentials,
} from './auth.schema.js';

@Public()
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  register(@Body({ schema: registerSchema }) body: Credentials) {
    return this.auth.register(body);
  }

  @Post('login')
  @HttpCode(200)
  login(@Body({ schema: loginSchema }) body: Credentials) {
    return this.auth.login(body);
  }
}

@Controller('auth')
export class ProfileController {
  constructor(private readonly auth: AuthService) {}

  @Get('me')
  getProfile(@CurrentUser() user: AuthenticatedUser): AuthenticatedUser {
    return user;
  }

  @Post('logout')
  @HttpCode(204)
  logout(@CurrentUser() user: AuthenticatedUser): Promise<void> {
    return this.auth.logout(user.id);
  }
}
