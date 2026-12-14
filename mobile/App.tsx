import { StatusBar } from 'expo-status-bar';
import * as Crypto from 'expo-crypto';
import { useEffect, useState } from 'react';
import {
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { io, type Socket } from 'socket.io-client';
import {
  apiUrl,
  type AuthResponse,
  type ChatMessage,
  type StoredAuthSession,
} from './src/api';
import {
  clearAuthSession,
  loadAuthSession,
  saveAuthSession,
} from './src/auth-storage';

type AuthMode = 'login' | 'register';

export default function App() {
  const [session, setSession] = useState<StoredAuthSession | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [apiStatus, setApiStatus] = useState<'checking' | 'up' | 'down'>(
    'checking',
  );
  const [live, setLive] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [pendingMessageKey, setPendingMessageKey] = useState<string | null>(
    null,
  );
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function restoreSession() {
      try {
        const stored = await loadAuthSession();
        if (!stored || stored.expiresAt <= Date.now()) {
          if (stored) {
            await clearAuthSession();
          }
          return;
        }

        if (cancelled) {
          return;
        }
        setSession(stored);

        try {
          const response = await fetch(`${apiUrl}/auth/me`, {
            headers: { Authorization: `Bearer ${stored.accessToken}` },
          });
          if (response.status === 401) {
            await clearAuthSession();
            if (!cancelled) {
              setSession(null);
            }
          } else if (response.ok) {
            const user = (await response.json()) as StoredAuthSession['user'];
            const refreshedSession = { ...stored, user };
            await saveAuthSession(refreshedSession);
            if (!cancelled) {
              setSession(refreshedSession);
            }
          } else {
            setApiStatus('down');
          }
        } catch {
          if (!cancelled) {
            setApiStatus('down');
          }
        }
      } catch {
        if (!cancelled) {
          setAuthError('Could not read the saved sign-in. Please try again.');
        }
      } finally {
        if (!cancelled) {
          setAuthLoading(false);
        }
      }
    }

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!session) {
      setSocket(null);
      setLive(false);
      setMessages([]);
      return;
    }

    let cancelled = false;
    const headers = { Authorization: `Bearer ${session.accessToken}` };

    fetch(`${apiUrl}/chat/messages`, { headers })
      .then(async (response) => {
        if (response.status === 401) {
          await signOut(false);
          return;
        }
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const body = (await response.json()) as ChatMessage[];
        if (!cancelled) {
          setMessages(body);
          setApiStatus('up');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setApiStatus('down');
        }
      });

    const client = io(apiUrl, {
      transports: ['websocket'],
      auth: { token: session.accessToken },
    });
    client.on('connect', () => setLive(true));
    client.on('disconnect', () => setLive(false));
    client.on('connect_error', () => setLive(false));
    client.on('history', (history: ChatMessage[]) => setMessages(history));
    client.on('message', (message: ChatMessage) => {
      setMessages((current) =>
        current.some((item) => item.id === message.id)
          ? current
          : [...current, message],
      );
    });
    setSocket(client);

    return () => {
      cancelled = true;
      client.removeAllListeners();
      client.close();
    };
  }, [session]);

  async function submitAuth() {
    if (authBusy) {
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    try {
      const response = await fetch(`${apiUrl}/auth/${authMode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password }),
      });
      const result = (await response.json()) as AuthResponse & {
        message?: string | string[];
      };
      if (!response.ok) {
        const message = Array.isArray(result.message)
          ? result.message.join(', ')
          : result.message;
        throw new Error(message ?? `Sign-in failed (HTTP ${response.status})`);
      }

      const nextSession: StoredAuthSession = {
        user: result.user,
        accessToken: result.accessToken,
        expiresAt: Date.now() + result.expiresIn * 1000,
      };
      await saveAuthSession(nextSession);
      setSession(nextSession);
      setPassword('');
      setAuthError(null);
    } catch (error) {
      setAuthError(
        error instanceof Error ? error.message : 'Unable to sign in.',
      );
    } finally {
      setAuthBusy(false);
    }
  }

  async function signOut(revoke = true) {
    if (revoke && session) {
      try {
        const response = await fetch(`${apiUrl}/auth/logout`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.accessToken}` },
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
      } catch {
        setAuthError(
          'Signed out on this device, but the server could not revoke the token.',
        );
      }
    }
    try {
      await clearAuthSession();
      setSession(null);
    } catch {
      setAuthError('Could not clear the saved sign-in. Please try again.');
    }
  }

  function send() {
    const text = draft.trim();
    if (!socket?.connected || !text || sending) {
      return;
    }
    const idempotencyKey = pendingMessageKey ?? Crypto.randomUUID();
    setPendingMessageKey(idempotencyKey);
    setSending(true);
    setSendError(null);
    socket
      .timeout(5000)
      .emit(
        'message',
        { text, idempotencyKey },
        (error: Error | null, message?: ChatMessage) => {
          setSending(false);
          if (error || !message) {
            setSendError('Message not confirmed. Retry to safely send it.');
            return;
          }
          setDraft((current) => (current.trim() === text ? '' : current));
          setPendingMessageKey(null);
          setSendError(null);
        },
      );
  }

  if (authLoading) {
    return (
      <View style={styles.centered}>
        <Text style={styles.status}>Checking saved sign-in...</Text>
      </View>
    );
  }

  if (!session) {
    return (
      <KeyboardAvoidingView
        style={styles.authScreen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <StatusBar style="dark" />
        <View style={styles.authCard}>
          <Text style={styles.title}>Chatroom</Text>
          <Text style={styles.authSubtitle}>
            {authMode === 'login'
              ? 'Sign in to join the conversation.'
              : 'Create an account to get started.'}
          </Text>
          <TextInput
            style={styles.authInput}
            value={username}
            onChangeText={setUsername}
            placeholder="Username"
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="username"
            autoComplete="username"
            editable={!authBusy}
          />
          <TextInput
            style={styles.authInput}
            value={password}
            onChangeText={setPassword}
            placeholder="Password (at least 12 characters)"
            secureTextEntry
            autoCapitalize="none"
            autoComplete={
              authMode === 'register' ? 'new-password' : 'current-password'
            }
            textContentType={
              authMode === 'register' ? 'newPassword' : 'password'
            }
            editable={!authBusy}
            onSubmitEditing={() => void submitAuth()}
          />
          {authError ? <Text style={styles.authError}>{authError}</Text> : null}
          <Pressable
            style={[styles.authButton, authBusy && styles.sendDisabled]}
            onPress={() => void submitAuth()}
            disabled={authBusy || !username.trim() || !password}
          >
            <Text style={styles.sendLabel}>
              {authBusy
                ? 'Please wait...'
                : authMode === 'login'
                  ? 'Sign in'
                  : 'Create account'}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              setAuthMode(authMode === 'login' ? 'register' : 'login');
              setAuthError(null);
            }}
            disabled={authBusy}
          >
            <Text style={styles.authToggle}>
              {authMode === 'login'
                ? 'New here? Create an account'
                : 'Already have an account? Sign in'}
            </Text>
          </Pressable>
          <Text style={styles.url}>{apiUrl}</Text>
        </View>
      </KeyboardAvoidingView>
    );
  }

  const apiLabel =
    apiStatus === 'checking'
      ? 'Checking API'
      : apiStatus === 'up'
        ? 'API connected'
        : 'API unreachable';

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Text style={styles.title}>Chatroom</Text>
          <Text style={styles.status}>
            {apiLabel}
            {live ? ' · live' : ' · socket connecting'}
          </Text>
          <Text style={styles.status}>
            Signed in as @{session.user.username}
          </Text>
        </View>
        <Pressable onPress={() => void signOut()}>
          <Text style={styles.authToggle}>Sign out</Text>
        </Pressable>
      </View>

      <FlatList
        style={styles.list}
        contentContainerStyle={styles.listContent}
        data={messages}
        keyExtractor={(item) => item.id}
        ListEmptyComponent={<Text style={styles.empty}>No messages yet.</Text>}
        renderItem={({ item }) => (
          <View style={styles.message}>
            <Text style={styles.author}>{item.author}</Text>
            <Text style={styles.text}>{item.text}</Text>
          </View>
        )}
      />

      <View style={styles.composer}>
        <TextInput
          style={styles.draft}
          value={draft}
          onChangeText={(text) => {
            setDraft(text);
            setPendingMessageKey(null);
            setSendError(null);
          }}
          placeholder="Message"
          onSubmitEditing={send}
          returnKeyType="send"
          editable={!sending}
        />
        <Pressable
          style={[
            styles.send,
            (!live || draft.trim().length === 0 || sending) &&
              styles.sendDisabled,
          ]}
          onPress={send}
          disabled={!live || draft.trim().length === 0 || sending}
        >
          <Text style={styles.sendLabel}>{sending ? 'Sending' : 'Send'}</Text>
        </Pressable>
      </View>
      {sendError ? <Text style={styles.sendError}>{sendError}</Text> : null}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  centered: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f4f1ea',
  },
  authScreen: {
    flex: 1,
    justifyContent: 'center',
    backgroundColor: '#f4f1ea',
    padding: 20,
  },
  authCard: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
  },
  authSubtitle: {
    color: '#5c564c',
    marginBottom: 8,
  },
  authInput: {
    borderWidth: 1,
    borderColor: '#d9d2c5',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  authButton: {
    backgroundColor: '#1c1915',
    borderRadius: 10,
    padding: 14,
    alignItems: 'center',
  },
  authToggle: {
    color: '#5c564c',
    textAlign: 'center',
    paddingVertical: 8,
  },
  authError: {
    color: '#a33b2f',
  },
  screen: {
    flex: 1,
    backgroundColor: '#f4f1ea',
  },
  header: {
    paddingTop: 56,
    paddingHorizontal: 20,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2dcd0',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1c1915',
  },
  status: {
    marginTop: 4,
    color: '#5c564c',
  },
  url: {
    marginTop: 2,
    color: '#8a8378',
    fontSize: 12,
    textAlign: 'center',
  },
  list: {
    flex: 1,
  },
  listContent: {
    padding: 16,
    gap: 10,
  },
  empty: {
    color: '#8a8378',
  },
  message: {
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  author: {
    fontWeight: '700',
    color: '#1c1915',
    marginBottom: 2,
  },
  text: {
    color: '#1c1915',
    fontSize: 16,
  },
  composer: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: '#e2dcd0',
    backgroundColor: '#fff',
  },
  draft: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#d9d2c5',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  send: {
    backgroundColor: '#1c1915',
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  sendDisabled: {
    opacity: 0.4,
  },
  sendLabel: {
    color: '#fff',
    fontWeight: '700',
  },
  sendError: {
    paddingHorizontal: 12,
    paddingBottom: 8,
    color: '#a33b2f',
  },
});
