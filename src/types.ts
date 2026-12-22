export interface UserProfile {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  online: boolean;
  lastSeen: number;
}

export interface Room {
  id: string;
  name: string;
  topic: string;
  type: 'channel' | 'dm';
  dmKey?: string | null;
  createdBy: string;
  createdAt: number;
}

export interface ReplyPreview {
  id: string;
  authorName: string;
  content: string;
}

export interface MessageReaction {
  emoji: string;
  userIds: string[];
  userNames: string[];
}

export interface Attachment {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  size: number;
}

export interface CodeSnippet {
  title: string;
  language: string;
  code: string;
}

export interface ChatMessage {
  id: string;
  roomId: string;
  authorId: string;
  authorName: string;
  authorColor: string;
  content: string;
  attachments: Attachment[];
  snippet: CodeSnippet | null;
  replyTo: ReplyPreview | null;
  reactions: MessageReaction[];
  createdAt: number;
  editedAt: number | null;
  deleted: boolean;
}

export interface ServerInfo {
  port: number;
  localUrl: string;
  lanUrls: string[];
  passcodeRequired: boolean;
  passcode?: string;
}

export interface UploadedFileInfo {
  filename: string;
  url: string;
  size: number;
  createdAt: number;
}

export interface AiBotConfig {
  userId: string;
  name: string;
  color: string;
  provider: 'ollama' | 'openai';
  baseUrl: string;
  model: string;
}

export interface AdminChannelInfo extends Room {
  messageCount: number;
}

export interface CallParticipant {
  userId: string;
  name: string;
  color: string;
  audioMuted: boolean;
  videoEnabled: boolean;
  screenSharing: boolean;
  screenStreamId?: string | null;
  joinedAt: number;
}

export interface IncomingCallInfo {
  roomId: string;
  fromUserId: string;
  fromName: string;
  fromColor: string;
  withVideo: boolean;
  roomLabel?: string;
  isGroupInvite?: boolean;
}

export interface AdminOverview {
  stats: {
    totalUsers: number;
    onlineUsers: number;
    channels: number;
    totalMessages: number;
    uploadCount: number;
    uploadBytes: number;
  };
  passcode: string | null;
  hostRecoveryKey: string;
  channels: AdminChannelInfo[];
  uploads: UploadedFileInfo[];
}

export interface LocalIdentity {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  sessionToken: string;
}
