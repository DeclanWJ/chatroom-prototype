import { StatusBar } from 'expo-status-bar';
import * as Crypto from 'expo-crypto';
import { useEffect, useRef, useState } from 'react';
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
  type RoomHistory,
  type RoomSummary,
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
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(true);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [roomName, setRoomName] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);
  const [joiningRoomId, setJoiningRoomId] = useState<string | null>(null);
  const [selectedRoom, setSelectedRoom] = useState<RoomSummary | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [apiStatus, setApiStatus] = useState<'checking' | 'up' | 'down'>(
    'checking',
  );
  const [live, setLive] = useState(false);
  const [socket, setSocket] = useState<Socket | null>(null);
  const [joinedRoomId, setJoinedRoomId] = useState<string | null>(null);
  const activeRoomId = useRef<string | null>(null);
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
      setRooms([]);
      setSelectedRoom(null);
      setMessages([]);
      activeRoomId.current = null;
      return;
    }

    let cancelled = false;
    const headers = { Authorization: `Bearer ${session.accessToken}` };

    setApiStatus('checking');
    setRoomsLoading(true);
    setRoomsError(null);
    fetch(`${apiUrl}/rooms`, { headers })
      .then(async (response) => {
        if (response.status === 401) {
          await signOut(false);
          return;
        }
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const body = (await response.json()) as RoomSummary[];
        if (!cancelled) {
          setRooms(body);
          setRoomsLoading(false);
          setApiStatus('up');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRoomsLoading(false);
          setRoomsError('Could not load rooms. Check the API connection.');
          setApiStatus('down');
        }
      });

    const client = io(apiUrl, {
      transports: ['websocket'],
      auth: { token: session.accessToken },
    });
    client.on('connect', () => {
      setLive(true);
      setApiStatus('up');
    });
    client.on('disconnect', () => {
      setLive(false);
      setJoinedRoomId(null);
    });
    client.on('connect_error', () => setLive(false));
    client.on('message', (message: ChatMessage) => {
      if (message.roomId !== activeRoomId.current) {
        return;
      }
      setMessages((current) =>
        mergeRoomMessages(current, [message], message.roomId),
      );
    });
    setSocket(client);

    return () => {
      cancelled = true;
      client.removeAllListeners();
      client.close();
    };
  }, [session]);

  useEffect(() => {
    if (!session || !selectedRoom) {
      return;
    }

    let cancelled = false;
    fetch(`${apiUrl}/rooms/${selectedRoom.id}/messages`, {
      headers: { Authorization: `Bearer ${session.accessToken}` },
    })
      .then(async (response) => {
        if (response.status === 401) {
          await signOut(false);
          return;
        }
        if (response.status === 403) {
          setRoomError('Join this room before viewing its messages.');
          activeRoomId.current = null;
          setSelectedRoom(null);
          return;
        }
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const history = (await response.json()) as ChatMessage[];
        if (!cancelled) {
          setMessages((current) =>
            mergeRoomMessages(current, history, selectedRoom.id),
          );
          setApiStatus('up');
        }
      })
      .catch(() => {
        if (!cancelled) {
          setRoomError('Could not load this room. Please try again.');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [session, selectedRoom]);

  useEffect(() => {
    if (!selectedRoom || !socket?.connected || !live) {
      return;
    }

    const roomId = selectedRoom.id;
    socket
      .timeout(5000)
      .emit(
        'joinRoom',
        { roomId },
        (error: Error | null, history?: RoomHistory) => {
          if (activeRoomId.current !== roomId) {
            return;
          }
          if (error || !history || history.roomId !== roomId) {
            setRoomError('Could not join this room over the live connection.');
            setJoinedRoomId(null);
            return;
          }
          setJoinedRoomId(roomId);
          setMessages((current) =>
            mergeRoomMessages(current, history.messages, roomId),
          );
          setRoomError(null);
        },
      );
  }, [live, selectedRoom, socket]);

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

  function openRoom(room: RoomSummary) {
    activeRoomId.current = room.id;
    setSelectedRoom(room);
    setJoinedRoomId(null);
    setMessages([]);
    setDraft('');
    setRoomError(null);
    setSendError(null);
  }

  async function createRoom() {
    if (!session || !roomName.trim() || creatingRoom) {
      return;
    }

    setCreatingRoom(true);
    setRoomsError(null);
    try {
      const response = await fetch(`${apiUrl}/rooms`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${session.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ name: roomName }),
      });
      const result = (await response.json()) as
        RoomSummary | { message?: string | string[] };
      if (!response.ok || !('id' in result)) {
        const message = getResponseError(result);
        throw new Error(
          message ?? `Could not create room (HTTP ${response.status})`,
        );
      }

      setRooms((current) =>
        [...current.filter((room) => room.id !== result.id), result].sort(
          (left, right) => left.name.localeCompare(right.name),
        ),
      );
      setRoomName('');
      openRoom(result);
    } catch (error) {
      setRoomsError(
        error instanceof Error ? error.message : 'Could not create room.',
      );
    } finally {
      setCreatingRoom(false);
    }
  }

  async function enterRoom(room: RoomSummary) {
    if (!session || joiningRoomId) {
      return;
    }
    if (room.isMember) {
      openRoom(room);
      return;
    }

    setJoiningRoomId(room.id);
    setRoomsError(null);
    try {
      const response = await fetch(`${apiUrl}/rooms/${room.id}/join`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.accessToken}` },
      });
      const result = (await response.json()) as
        RoomSummary | { message?: string | string[] };
      if (!response.ok || !('id' in result)) {
        const message = getResponseError(result);
        throw new Error(
          message ?? `Could not join room (HTTP ${response.status})`,
        );
      }

      setRooms((current) =>
        current.map((item) => (item.id === result.id ? result : item)),
      );
      openRoom(result);
    } catch (error) {
      setRoomsError(
        error instanceof Error ? error.message : 'Could not join room.',
      );
    } finally {
      setJoiningRoomId(null);
    }
  }

  function returnToRooms() {
    if (socket?.connected) {
      socket.emit('leaveRoom');
    }
    activeRoomId.current = null;
    setSelectedRoom(null);
    setJoinedRoomId(null);
    setMessages([]);
    setDraft('');
    setRoomError(null);
    setSendError(null);
  }

  function send() {
    const text = draft.trim();
    if (
      !socket?.connected ||
      !selectedRoom ||
      joinedRoomId !== selectedRoom.id ||
      !text ||
      sending
    ) {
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
        { roomId: selectedRoom.id, text, idempotencyKey },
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

  if (!selectedRoom) {
    return (
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <StatusBar style="dark" />
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Rooms</Text>
            <Text style={styles.status}>
              Signed in as @{session.user.username}
            </Text>
          </View>
          <Pressable onPress={() => void signOut()}>
            <Text style={styles.authToggle}>Sign out</Text>
          </Pressable>
        </View>

        <View style={styles.roomCreate}>
          <TextInput
            style={styles.draft}
            value={roomName}
            onChangeText={setRoomName}
            placeholder="New room name"
            maxLength={100}
            returnKeyType="done"
            onSubmitEditing={() => void createRoom()}
            editable={!creatingRoom}
          />
          <Pressable
            style={[
              styles.send,
              (!roomName.trim() || creatingRoom) && styles.sendDisabled,
            ]}
            onPress={() => void createRoom()}
            disabled={!roomName.trim() || creatingRoom}
          >
            <Text style={styles.sendLabel}>
              {creatingRoom ? 'Creating...' : 'Create'}
            </Text>
          </Pressable>
        </View>
        {roomsError ? <Text style={styles.authError}>{roomsError}</Text> : null}

        <FlatList
          style={styles.list}
          contentContainerStyle={styles.roomListContent}
          data={rooms}
          keyExtractor={(item) => item.id}
          ListEmptyComponent={
            <Text style={styles.empty}>
              {roomsLoading
                ? 'Loading rooms...'
                : 'No rooms yet. Create one to start chatting.'}
            </Text>
          }
          renderItem={({ item }) => (
            <View style={styles.roomCard}>
              <View style={styles.roomDetails}>
                <Text style={styles.roomTitle}>{item.name}</Text>
                <Text style={styles.status}>
                  {item.memberCount}{' '}
                  {item.memberCount === 1 ? 'member' : 'members'}
                </Text>
              </View>
              <Pressable
                style={[
                  styles.roomAction,
                  joiningRoomId === item.id && styles.sendDisabled,
                ]}
                onPress={() => void enterRoom(item)}
                disabled={joiningRoomId !== null}
              >
                <Text style={styles.roomActionLabel}>
                  {joiningRoomId === item.id
                    ? 'Joining...'
                    : item.isMember
                      ? 'Open'
                      : 'Join'}
                </Text>
              </Pressable>
            </View>
          )}
        />
        <Text style={styles.url}>{apiUrl}</Text>
      </KeyboardAvoidingView>
    );
  }

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <StatusBar style="dark" />
      <View style={styles.header}>
        <View>
          <Pressable onPress={returnToRooms}>
            <Text style={styles.authToggle}>All rooms</Text>
          </Pressable>
          <Text style={styles.title}>{selectedRoom.name}</Text>
          <Text style={styles.status}>
            {apiLabel}
            {live && joinedRoomId === selectedRoom.id
              ? ' · live'
              : ' · connecting to room'}
          </Text>
        </View>
        <Pressable onPress={() => void signOut()}>
          <Text style={styles.authToggle}>Sign out</Text>
        </Pressable>
      </View>
      {roomError ? <Text style={styles.authError}>{roomError}</Text> : null}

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
            (!live ||
              joinedRoomId !== selectedRoom.id ||
              draft.trim().length === 0 ||
              sending) &&
              styles.sendDisabled,
          ]}
          onPress={send}
          disabled={
            !live ||
            joinedRoomId !== selectedRoom.id ||
            draft.trim().length === 0 ||
            sending
          }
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
  roomCreate: {
    flexDirection: 'row',
    gap: 8,
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#e2dcd0',
    backgroundColor: '#fff',
  },
  roomListContent: {
    padding: 16,
    gap: 10,
    flexGrow: 1,
  },
  roomCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 14,
  },
  roomDetails: {
    flex: 1,
  },
  roomTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1c1915',
  },
  roomAction: {
    minWidth: 72,
    alignItems: 'center',
    backgroundColor: '#1c1915',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  roomActionLabel: {
    color: '#fff',
    fontWeight: '700',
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

function getResponseError(
  result: RoomSummary | { message?: string | string[] },
): string | undefined {
  if (!('message' in result)) {
    return undefined;
  }
  return Array.isArray(result.message)
    ? result.message.join(', ')
    : result.message;
}

function mergeRoomMessages(
  current: ChatMessage[],
  incoming: ChatMessage[],
  roomId: string,
): ChatMessage[] {
  const messages = new Map<string, ChatMessage>();
  for (const message of [...current, ...incoming]) {
    if (message.roomId === roomId) {
      messages.set(message.id, message);
    }
  }
  return [...messages.values()].sort(
    (left, right) =>
      left.sentAt.localeCompare(right.sentAt) ||
      left.id.localeCompare(right.id),
  );
}
