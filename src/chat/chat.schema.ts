import { z } from 'zod';

export const createMessageSchema = z.object({
  author: z.string().trim().min(1).max(40),
  text: z.string().trim().min(1).max(500),
  idempotencyKey: z.uuid(),
});

export type CreateMessage = z.infer<typeof createMessageSchema>;

export type ChatMessage = Omit<CreateMessage, 'idempotencyKey'> & {
  id: string;
  sentAt: string;
};
