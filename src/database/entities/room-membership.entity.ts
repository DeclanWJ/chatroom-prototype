import {
  CreateDateColumn,
  Entity,
  PrimaryGeneratedColumn,
  Column,
  Unique,
} from 'typeorm';

export enum RoomMemberRole {
  Owner = 'owner',
  Admin = 'admin',
  Member = 'member',
}

@Entity('room_memberships')
@Unique('uq_room_memberships_room_user', ['roomId', 'userId'])
export class RoomMembershipEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'room_id', type: 'uuid' })
  roomId!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ type: 'enum', enum: RoomMemberRole, enumName: 'room_member_role' })
  role!: RoomMemberRole;

  @CreateDateColumn({ name: 'joined_at', type: 'timestamptz' })
  joinedAt!: Date;
}
