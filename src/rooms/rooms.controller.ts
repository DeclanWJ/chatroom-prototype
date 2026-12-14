import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import type { AuthenticatedUser } from '../auth/auth.types.js';
import {
  createRoomSchema,
  type CreateRoom,
  type RoomSummary,
} from './rooms.schema.js';
import { RoomsService } from './rooms.service.js';
import { z } from 'zod';

@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser): Promise<RoomSummary[]> {
    return this.rooms.list(user.id);
  }

  @Post()
  create(
    @Body({ schema: createRoomSchema }) body: CreateRoom,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<RoomSummary> {
    return this.rooms.create(body, user.id);
  }

  @Post(':roomId/join')
  @HttpCode(200)
  join(
    @Param('roomId', { schema: z.uuid() }) roomId: string,
    @CurrentUser() user: AuthenticatedUser,
  ): Promise<RoomSummary> {
    return this.rooms.join(roomId, user.id);
  }
}
