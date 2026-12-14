import { Platform } from 'react-native';

export type ChatMessage = {
  id: string;
  roomId: string;
  author: string;
  text: string;
  sentAt: string;
};

export type RoomSummary = {
  id: string;
  slug: string;
  name: string;
  memberCount: number;
  isMember: boolean;
};

export type RoomHistory = {
  roomId: string;
  messages: ChatMessage[];
};

export type AuthUser = {
  id: string;
  username: string;
};

export type AuthResponse = {
  user: AuthUser;
  accessToken: string;
  expiresIn: number;
};

export type StoredAuthSession = {
  user: AuthUser;
  accessToken: string;
  expiresAt: number;
};

const configured = process.env.EXPO_PUBLIC_API_URL;

export const apiUrl =
  configured && configured.length > 0
    ? configured
    : Platform.OS === 'android'
      ? 'http://10.0.2.2:3000'
      : 'http://localhost:3000';
