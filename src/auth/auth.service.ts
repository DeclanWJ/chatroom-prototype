import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { PasswordHasher, TokenService } from '@nestjs/authentication';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { UserEntity } from '../database/entities/user.entity.js';
import type { AuthenticatedUser } from './auth.types.js';
import type { Credentials } from './auth.schema.js';

@Injectable()
export class AuthService {
  constructor(
    @InjectRepository(UserEntity)
    private readonly users: Repository<UserEntity>,
    private readonly passwordHasher: PasswordHasher,
    private readonly tokens: TokenService,
  ) {}

  async register(credentials: Credentials) {
    const username = this.normalizeUsername(credentials.username);
    if (await this.users.findOneBy({ username })) {
      throw new ConflictException('Username is already taken');
    }

    const user = this.users.create({
      username,
      passwordHash: await this.passwordHasher.hash(credentials.password),
      tokenVersion: 0,
    });

    try {
      await this.users.save(user);
    } catch (error) {
      if (this.isUniqueViolation(error)) {
        throw new ConflictException('Username is already taken');
      }
      throw error;
    }

    return this.issueTokens(user);
  }

  async login(credentials: Credentials) {
    const username = this.normalizeUsername(credentials.username);
    const user = await this.users.findOneBy({ username });
    const valid = await this.passwordHasher.verify(
      credentials.password,
      user?.passwordHash,
    );

    if (!valid || !user) {
      throw new UnauthorizedException('Invalid username or password');
    }

    if (this.passwordHasher.needsRehash(user.passwordHash)) {
      user.passwordHash = await this.passwordHasher.hash(credentials.password);
      await this.users.save(user);
    }

    return this.issueTokens(user);
  }

  async logout(userId: string): Promise<void> {
    await this.users.increment({ id: userId }, 'tokenVersion', 1);
  }

  private async issueTokens(user: UserEntity) {
    const token = await this.tokens.issue(user.id, {
      method: 'password',
      claims: { tokenVersion: user.tokenVersion },
    });
    return {
      user: this.toAuthenticatedUser(user),
      ...token,
    };
  }

  private toAuthenticatedUser(user: UserEntity): AuthenticatedUser {
    return { id: user.id, username: user.username };
  }

  private normalizeUsername(username: string): string {
    return username.trim().normalize('NFC').toLowerCase();
  }

  private isUniqueViolation(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) {
      return false;
    }

    const driverError: unknown = error.driverError;
    return (
      typeof driverError === 'object' &&
      driverError !== null &&
      'code' in driverError &&
      driverError.code === '23505'
    );
  }
}
