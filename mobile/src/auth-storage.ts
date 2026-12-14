import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { StoredAuthSession } from './api';

const STORAGE_KEY = 'chatroom.auth';

export async function loadAuthSession(): Promise<StoredAuthSession | null> {
  const value =
    Platform.OS === 'web'
      ? window.localStorage.getItem(STORAGE_KEY)
      : await SecureStore.getItemAsync(STORAGE_KEY);
  if (!value) {
    return null;
  }

  try {
    const session: unknown = JSON.parse(value);
    if (isStoredAuthSession(session)) {
      return session;
    }
  } catch {
    await clearAuthSession();
    return null;
  }

  await clearAuthSession();
  return null;
}

export async function saveAuthSession(
  session: StoredAuthSession,
): Promise<void> {
  const value = JSON.stringify(session);
  if (Platform.OS === 'web') {
    window.localStorage.setItem(STORAGE_KEY, value);
    return;
  }
  await SecureStore.setItemAsync(STORAGE_KEY, value);
}

export async function clearAuthSession(): Promise<void> {
  if (Platform.OS === 'web') {
    window.localStorage.removeItem(STORAGE_KEY);
    return;
  }
  await SecureStore.deleteItemAsync(STORAGE_KEY);
}

function isStoredAuthSession(value: unknown): value is StoredAuthSession {
  if (typeof value !== 'object' || value === null) {
    return false;
  }

  return (
    'accessToken' in value &&
    typeof value.accessToken === 'string' &&
    'expiresAt' in value &&
    typeof value.expiresAt === 'number' &&
    'user' in value &&
    typeof value.user === 'object' &&
    value.user !== null &&
    'id' in value.user &&
    typeof value.user.id === 'string' &&
    'username' in value.user &&
    typeof value.user.username === 'string'
  );
}
