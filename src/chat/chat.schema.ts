import { z } from 'zod';

export const createMessageSchema = z.object({
  author: z.string().trim().min(1).max(40),
  text: z.string().trim().min(1).max(500),
});

export type CreateMessage = z.infer<typeof createMessageSchema>;

export type ChatMessage = CreateMessage & {
  id: string;
  sentAt: string;
};
