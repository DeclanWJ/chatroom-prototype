import { z } from 'zod';

export const createMessageSchema = z.object({
  text: z.string().trim().min(1).max(500),
  idempotencyKey: z.uuid(),
});

export type CreateMessage = z.infer<typeof createMessageSchema>;

export type ChatMessage = Pick<CreateMessage, 'text'> & {
  author: string;
  id: string;
  sentAt: string;
};
