import { randomUUID } from 'node:crypto';
import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import {
  RoomMembershipEntity,
  RoomMemberRole,
} from '../database/entities/room-membership.entity.js';
import { RoomEntity } from '../database/entities/room.entity.js';
import type { CreateRoom, RoomSummary } from './rooms.schema.js';

@Injectable()
export class RoomsService {
  constructor(
    @InjectRepository(RoomEntity)
    private readonly rooms: Repository<RoomEntity>,
    @InjectRepository(RoomMembershipEntity)
    private readonly memberships: Repository<RoomMembershipEntity>,
    private readonly dataSource: DataSource,
  ) {}

  async list(userId: string): Promise<RoomSummary[]> {
    const [rooms, counts, memberships] = await Promise.all([
      this.rooms.find({ order: { name: 'ASC', id: 'ASC' } }),
      this.memberships
        .createQueryBuilder('membership')
        .select('membership.roomId', 'roomId')
        .addSelect('COUNT(*)', 'memberCount')
        .groupBy('membership.roomId')
        .getRawMany<{ roomId: string; memberCount: string }>(),
      this.memberships.find({
        where: { userId },
        select: { roomId: true },
      }),
    ]);

    const memberCounts = new Map(
      counts.map(({ roomId, memberCount }) => [roomId, Number(memberCount)]),
    );
    const joinedRoomIds = new Set(memberships.map(({ roomId }) => roomId));

    return rooms.map((room) => ({
      ...this.toSummary(room),
      memberCount: memberCounts.get(room.id) ?? 0,
      isMember: joinedRoomIds.has(room.id),
    }));
  }

  async create(input: CreateRoom, userId: string): Promise<RoomSummary> {
    return this.dataSource.transaction(async (manager) => {
      const rooms = manager.getRepository(RoomEntity);
      const memberships = manager.getRepository(RoomMembershipEntity);
      const room = await rooms.save(
        rooms.create({
          name: input.name,
          slug: this.createSlug(input.name),
        }),
      );
      await memberships.save(
        memberships.create({
          roomId: room.id,
          userId,
          role: RoomMemberRole.Owner,
        }),
      );
      return {
        ...this.toSummary(room),
        memberCount: 1,
        isMember: true,
      };
    });
  }

  async join(roomId: string, userId: string): Promise<RoomSummary> {
    const room = await this.rooms.findOneBy({ id: roomId });
    if (!room) {
      throw new NotFoundException('Room not found');
    }

    await this.memberships
      .createQueryBuilder()
      .insert()
      .into(RoomMembershipEntity)
      .values({ roomId, userId, role: RoomMemberRole.Member })
      .orIgnore()
      .execute();

    const [membership, memberCount] = await Promise.all([
      this.memberships.findOneBy({ roomId, userId }),
      this.memberships.countBy({ roomId }),
    ]);
    if (!membership) {
      throw new NotFoundException('Room membership could not be created');
    }

    return {
      ...this.toSummary(room),
      memberCount,
      isMember: true,
    };
  }

  async assertMember(roomId: string, userId: string): Promise<void> {
    const room = await this.rooms.findOneBy({ id: roomId });
    if (!room) {
      throw new NotFoundException('Room not found');
    }

    const membership = await this.memberships.findOneBy({ roomId, userId });
    if (!membership) {
      throw new ForbiddenException('Join this room before accessing it');
    }
  }

  private toSummary(
    room: RoomEntity,
  ): Pick<RoomSummary, 'id' | 'slug' | 'name'> {
    return { id: room.id, slug: room.slug, name: room.name };
  }

  private createSlug(name: string): string {
    const prefix =
      name
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60)
        .replace(/-+$/g, '') || 'room';
    const suffix = randomUUID().replace(/-/g, '').slice(0, 12);
    return `${prefix}-${suffix}`;
  }
}
