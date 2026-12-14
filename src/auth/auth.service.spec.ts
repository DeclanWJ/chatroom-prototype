import { UnauthorizedException } from '@nestjs/common';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  function createAuthService() {
    const user = {
      id: 'user-id',
      username: 'ada',
      passwordHash: 'stored-hash',
      tokenVersion: 0,
    };
    const users = {
      findOneBy: vi.fn(async () => null),
      create: vi.fn((values: Record<string, unknown>) => ({
        ...values,
        id: user.id,
      })),
      save: vi.fn(async (value: typeof user) => value),
      increment: vi.fn(async () => undefined),
    };
    const passwordHasher = {
      hash: vi.fn(async () => 'stored-hash'),
      verify: vi.fn(async () => true),
      needsRehash: vi.fn(() => false),
    };
    const tokens = {
      issue: vi.fn(async () => ({
        accessToken: 'signed-token',
        expiresIn: 604800,
      })),
    };

    return {
      auth: new AuthService(
        users as never,
        passwordHasher as never,
        tokens as never,
      ),
      users,
      passwordHasher,
      tokens,
      user,
    };
  }

  it('stores a password hash and returns a public user with a token', async () => {
    const { auth, users, passwordHasher, tokens } = createAuthService();

    const response = await auth.register({
      username: ' Ada ',
      password: 'correct-horse-battery',
    });

    expect(passwordHasher.hash).toHaveBeenCalledWith('correct-horse-battery');
    expect(users.create).toHaveBeenCalledWith({
      username: 'ada',
      passwordHash: 'stored-hash',
      tokenVersion: 0,
    });
    expect(response).toEqual({
      user: { id: 'user-id', username: 'ada' },
      accessToken: 'signed-token',
      expiresIn: 604800,
    });
    expect(response.user).not.toHaveProperty('passwordHash');
    expect(tokens.issue).toHaveBeenCalledWith('user-id', {
      method: 'password',
      claims: { tokenVersion: 0 },
    });
  });

  it('uses the same unauthorized response for an unknown account', async () => {
    const { auth, passwordHasher } = createAuthService();
    passwordHasher.verify.mockResolvedValue(false);

    await expect(
      auth.login({ username: 'missing', password: 'incorrect-password' }),
    ).rejects.toBeInstanceOf(UnauthorizedException);
    expect(passwordHasher.verify).toHaveBeenCalledWith(
      'incorrect-password',
      undefined,
    );
  });

  it('increments the token version when logging out', async () => {
    const { auth, users } = createAuthService();

    await auth.logout('user-id');

    expect(users.increment).toHaveBeenCalledWith(
      { id: 'user-id' },
      'tokenVersion',
      1,
    );
  });
});
