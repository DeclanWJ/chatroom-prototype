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
import { apiUrl, type ChatMessage } from './src/api';

export default function App() {
  const [author, setAuthor] = useState('guest');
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

    fetch(`${apiUrl}/chat/messages`)
      .then(async (response) => {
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

    const client = io(apiUrl, { transports: ['websocket'] });
    client.on('connect', () => setLive(true));
    client.on('disconnect', () => setLive(false));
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
  }, []);

  function send() {
    const name = author.trim();
    const text = draft.trim();
    if (!socket?.connected || !name || !text || sending) {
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
        { author: name, text, idempotencyKey },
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

  const status =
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
        <Text style={styles.title}>Chatroom</Text>
        <Text style={styles.status}>
          {status}
          {live ? ' · live' : ' · socket connecting'}
        </Text>
        <Text style={styles.url}>{apiUrl}</Text>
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
          style={styles.authorInput}
          value={author}
          onChangeText={setAuthor}
          placeholder="Name"
          autoCapitalize="none"
          autoCorrect={false}
        />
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
  authorInput: {
    width: 88,
    borderWidth: 1,
    borderColor: '#d9d2c5',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 10,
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
