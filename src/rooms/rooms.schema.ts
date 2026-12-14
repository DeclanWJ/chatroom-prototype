import { z } from 'zod';

export const createRoomSchema = z.object({
  name: z.string().trim().min(1).max(100),
});

export const roomJoinSchema = z.object({
  roomId: z.uuid(),
});

export type CreateRoom = z.infer<typeof createRoomSchema>;
export type RoomSummary = {
  id: string;
  slug: string;
  name: string;
  memberCount: number;
  isMember: boolean;
};
