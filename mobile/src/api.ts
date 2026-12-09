import { Platform } from 'react-native';

export type ChatMessage = {
  id: string;
  author: string;
  text: string;
  sentAt: string;
};

const configured = process.env.EXPO_PUBLIC_API_URL;

export const apiUrl =
  configured && configured.length > 0
    ? configured
    : Platform.OS === 'android'
      ? 'http://10.0.2.2:3000'
      : 'http://localhost:3000';
