import { Injectable } from '@nestjs/common';
import {
  AuthenticationRegistry,
  JwtBearerProvider,
  type JwtClaims,
} from '@nestjs/authentication';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { UserEntity } from '../database/entities/user.entity.js';
import type { AuthenticatedUser } from './auth.types.js';

@Injectable()
export class JwtAuthProvider extends JwtBearerProvider<AuthenticatedUser> {
  constructor(
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    registry: AuthenticationRegistry,
  ) {
    super({ realm: 'chatroom' });
    registry.registerProvider(this);
  }

  async validate(claims: JwtClaims): Promise<AuthenticatedUser | null> {
    const tokenVersion = claims['tokenVersion'];
    if (
      !claims.sub ||
      typeof tokenVersion !== 'number' ||
      !Number.isInteger(tokenVersion)
    ) {
      return null;
    }

    const user = await this.users.findOne({
      where: { id: claims.sub, tokenVersion },
      select: { id: true, username: true },
    });
    return user ? { id: user.id, username: user.username } : null;
  }
}
