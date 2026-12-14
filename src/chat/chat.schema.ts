import { z } from 'zod';

export const createMessageSchema = z.object({
  text: z.string().trim().min(1).max(500),
  idempotencyKey: z.uuid(),
});

export const socketMessageSchema = createMessageSchema.extend({
  roomId: z.uuid(),
});

export const joinRoomSchema = z.object({
  roomId: z.uuid(),
});

export type CreateMessage = z.infer<typeof createMessageSchema>;
export type SocketMessage = z.infer<typeof socketMessageSchema>;

export type ChatMessage = Pick<CreateMessage, 'text'> & {
  roomId: string;
  author: string;
  id: string;
  sentAt: string;
};
