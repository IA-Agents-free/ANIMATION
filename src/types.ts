export type QuizPhase =
  | 'setup'
  | 'registration_open'
  | 'registration_closed'
  | 'quiz_live'
  | 'finished';

export type DmDeliveryStatus = 'pending' | 'sent' | 'failed';
export type RoleAssignStatus = 'pending' | 'assigned' | 'failed';

export interface DiscordGuildSummary {
  id: string;
  name: string;
  iconUrl: string | null;
  memberCount: number;
}

export interface DiscordChannelSummary {
  id: string;
  name: string;
  type: 'text' | 'announcement';
  parentName: string | null;
}

export interface DiscordRoleSummary {
  id: string;
  name: string;
  colorHex: string;
  position: number;
  managed: boolean;
}

export interface QuizConfig {
  guildId: string;
  registrationChannelId: string;
  rulesChannelId: string;
  quizLinkChannelId: string;
  podiumChannelId: string;
  participantRoleId: string;
  publicBaseUrl: string;
  questionCount: number;
  secondsPerQuestion: number;
  sessionTitle: string;
  themeFocus: string;
  rulesText: string;
  newsDateLabel: string;
}

export interface QuizSource {
  title: string;
  url: string;
}

export interface QuizQuestion {
  id: string;
  category: string;
  question: string;
  options: [string, string, string, string];
  correctIndex: number;
  explanation: string;
  sourceTitle?: string;
  sourceUrl?: string;
}

export interface PublicQuizQuestion {
  id: string;
  category: string;
  question: string;
  options: [string, string, string, string];
}

export interface QuizPlayerAdmin {
  discordUserId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  registeredAt: string;
  code: string | null;
  dmStatus: DmDeliveryStatus;
  dmError?: string;
  roleStatus: RoleAssignStatus;
  roleError?: string;
  hasStarted: boolean;
  hasSubmitted: boolean;
  startedAt: string | null;
  submittedAt: string | null;
  correctCount: number;
  totalQuestions: number;
  durationSeconds: number;
  score: number;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  message: string;
}

export interface BotConnectionStatus {
  connected: boolean;
  connecting: boolean;
  botTag: string | null;
  botAvatarUrl: string | null;
  lastError: string | null;
  hasServerDiscordToken: boolean;
  hasServerGeminiKey: boolean;
  usingCustomAiKey: boolean;
  aiKeySource: 'custom' | 'env' | 'none';
  setupCompleted: boolean;
}

export interface AdminStateSnapshot {
  sessionId: string;
  phase: QuizPhase;
  config: QuizConfig;
  bot: BotConnectionStatus;
  guilds: DiscordGuildSummary[];
  channels: DiscordChannelSummary[];
  roles: DiscordRoleSummary[];
  registrationMessageId: string | null;
  registrationChannelIdUsed: string | null;
  players: QuizPlayerAdmin[];
  questions: QuizQuestion[];
  sources: QuizSource[];
  quizGeneratedAt: string | null;
  quizLaunchedAt: string | null;
  quizFinishedAt: string | null;
  activity: ActivityLogEntry[];
}

export interface LeaderboardEntry {
  rank: number;
  discordUserId: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  score: number;
  correctCount: number;
  totalQuestions: number;
  durationSeconds: number;
  hasSubmitted: boolean;
  submittedAt: string | null;
}

export interface PodiumPayload {
  sessionId: string;
  sessionTitle: string;
  newsDateLabel: string;
  phase: QuizPhase;
  totalPlayers: number;
  submittedCount: number;
  totalQuestions: number;
  quizFinishedAt: string | null;
  leaderboard: LeaderboardEntry[];
  sources: QuizSource[];
}

export interface PlayerSessionPayload {
  sessionTitle: string;
  newsDateLabel: string;
  secondsPerQuestion: number;
  player: {
    discordUserId: string;
    displayName: string;
    username: string;
    avatarUrl: string | null;
    hasSubmitted: boolean;
    score: number;
    correctCount: number;
    totalQuestions: number;
    durationSeconds: number;
  };
  phase: QuizPhase;
  questions: PublicQuizQuestion[];
  review?: Array<{
    id: string;
    category: string;
    question: string;
    options: [string, string, string, string];
    selectedIndex: number;
    correctIndex: number;
    explanation: string;
    sourceTitle?: string;
    sourceUrl?: string;
  }>;
  sources?: QuizSource[];
}
