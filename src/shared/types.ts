export const MAX_ROOM_MEMBERS = 6;

export type AvatarColor =
  | 'indigo'
  | 'emerald'
  | 'amber'
  | 'rose'
  | 'sky'
  | 'violet';

export const AVATAR_COLORS: AvatarColor[] = [
  'indigo',
  'emerald',
  'amber',
  'rose',
  'sky',
  'violet',
];

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '🔥', '👏'] as const;

export interface Member {
  id: string;
  name: string;
  color: AvatarColor;
  seat: number; // 1..6
  joinedAt: string;
  online: boolean;
}

export interface Channel {
  id: string;
  name: string;
  topic?: string;
  type: 'channel' | 'dm';
  dmParticipants?: [string, string];
  createdAt: string;
}

export interface PollOption {
  id: string;
  label: string;
  voterIds: string[];
}

export interface PollData {
  question: string;
  options: PollOption[];
}

export interface AudioData {
  dataUrl: string;
  durationSec: number;
}

export type AttachmentCategory = 'image' | 'video' | 'audio' | 'pdf' | 'apk' | 'file';

export interface AttachmentData {
  fileId?: string;
  name: string;
  mimeType: string;
  category: AttachmentCategory;
  sizeBytes: number;
  chunkCount: number;
  inlineDataUrl?: string;
}

export interface PreparedAttachmentPayload {
  fileId: string;
  name: string;
  mimeType: string;
  category: AttachmentCategory;
  sizeBytes: number;
  chunkCount: number;
  inlineDataUrl?: string;
  chunks?: string[];
  previewUrl?: string;
}

export interface Message {
  id: string;
  channelId: string;
  senderId: string;
  senderName: string;
  senderColor: AvatarColor;
  content: string;
  createdAt: string;
  editedAt?: string;
  deleted?: boolean;
  pinned?: boolean;
  replyToId?: string;
  reactions: Record<string, string[]>;
  poll?: PollData;
  audio?: AudioData;
  attachment?: AttachmentData;
}

export interface Room {
  code: string;
  name: string;
  createdAt: string;
  members: Member[];
  channels: Channel[];
  messages: Message[];
}

export interface RoomSummary {
  code: string;
  name: string;
  memberCount: number;
  maxMembers: number;
  onlineCount: number;
}

export interface ClientSession {
  roomCode: string;
  memberId: string;
  memberName: string;
  color: AvatarColor;
}

export type ServerEvent =
  | { type: 'room:state'; room: Room; typingByChannel: Record<string, string[]> }
  | { type: 'presence:update'; members: Member[] }
  | { type: 'typing:update'; channelId: string; memberIds: string[] }
  | { type: 'message:upsert'; message: Message }
  | { type: 'channel:upsert'; channel: Channel }
  | { type: 'member:left'; memberId: string; members: Member[] }
  | { type: 'error'; message: string };

export type ClientEvent =
  | { type: 'auth:join'; roomCode: string; memberId: string }
  | {
      type: 'message:send';
      id: string;
      channelId: string;
      content: string;
      replyToId?: string;
      poll?: { question: string; options: string[] };
      audio?: AudioData;
      attachment?: AttachmentData;
    }
  | { type: 'message:edit'; messageId: string; content: string }
  | { type: 'message:delete'; messageId: string }
  | { type: 'message:react'; messageId: string; emoji: string }
  | { type: 'message:pin'; messageId: string }
  | { type: 'poll:vote'; messageId: string; optionId: string }
  | { type: 'typing:set'; channelId: string; isTyping: boolean }
  | { type: 'channel:create'; name: string; topic?: string }
  | { type: 'dm:open'; targetMemberId: string };
