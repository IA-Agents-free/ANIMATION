import 'dotenv/config';
import express from 'express';
import http from 'http';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { z } from 'zod';
import { GoogleGenAI } from '@google/genai';
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  Client,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  type TextChannel,
  type NewsChannel,
  type Guild,
} from 'discord.js';
import type {
  ActivityLogEntry,
  AdminStateSnapshot,
  DiscordChannelSummary,
  DiscordGuildSummary,
  DiscordRoleSummary,
  LeaderboardEntry,
  PlayerSessionPayload,
  PodiumPayload,
  QuizConfig,
  QuizPhase,
  QuizPlayerAdmin,
  QuizQuestion,
  QuizSource,
} from './src/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = path.resolve(__dirname, 'data');
const STATE_FILE = path.resolve(DATA_DIR, 'session.json');

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

// Compute yesterday's date in French (Europe/Paris) for the news quiz default label
function getYesterdayFrenchLabel(): string {
  const now = new Date();
  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'Europe/Paris',
    }).format(yesterday);
  } catch {
    return yesterday.toISOString().slice(0, 10);
  }
}

function getYesterdayIsoDate(): string {
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  return yesterday.toISOString().slice(0, 10);
}

function isSafeHttpUrl(urlStr: string | undefined | null): urlStr is string {
  if (!urlStr || typeof urlStr !== 'string') return false;
  try {
    const parsed = new URL(urlStr);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function normalizeBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (!isSafeHttpUrl(trimmed)) return '';
  return trimmed;
}

function generateAccessCode(): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
    if (i === 3) out += '-';
  }
  return out;
}

function safeCodeEquals(a: string, b: string): boolean {
  const cleanA = a.trim().toUpperCase().replace(/\s+/g, '');
  const cleanB = b.trim().toUpperCase().replace(/\s+/g, '');
  const bufA = Buffer.from(cleanA, 'utf8');
  const bufB = Buffer.from(cleanB, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function makeId(prefix = 'evt'): string {
  return `${prefix}_${crypto.randomBytes(5).toString('hex')}`;
}

interface StoredSubmission {
  answers: number[];
  durationSeconds: number;
  submittedAt: string;
}

interface PersistedState {
  sessionId: string;
  phase: QuizPhase;
  setupCompleted: boolean;
  config: QuizConfig;
  registrationMessageId: string | null;
  registrationChannelIdUsed: string | null;
  players: QuizPlayerAdmin[];
  submissions: Record<string, StoredSubmission>;
  questions: QuizQuestion[];
  sources: QuizSource[];
  quizGeneratedAt: string | null;
  quizLaunchedAt: string | null;
  quizFinishedAt: string | null;
  activity: ActivityLogEntry[];
}

function createDefaultState(): PersistedState {
  const newsDateLabel = getYesterdayFrenchLabel();
  return {
    sessionId: makeId('ses'),
    phase: 'setup',
    setupCompleted: false,
    config: {
      guildId: '',
      registrationChannelId: '',
      rulesChannelId: '',
      quizLinkChannelId: '',
      podiumChannelId: '',
      participantRoleId: '',
      publicBaseUrl: normalizeBaseUrl(process.env.APP_URL || ''),
      questionCount: 8,
      secondsPerQuestion: 20,
      sessionTitle: 'Briefly ANIMATION — Le Grand Quiz de l’Actu',
      themeFocus: 'Actualité générale, France, international, tech, culture et sport',
      rulesText:
        '1. Chaque participant reçoit un code unique en message privé (MP).\n' +
        '2. Ouvrez le lien du quiz et saisissez votre code pour accéder aux questions.\n' +
        '3. Les questions portent sur l’actualité marquante de la veille.\n' +
        '4. Une seule tentative par joueur : rapidité et exactitude rapportent un maximum de points.\n' +
        '5. À la clôture, le lien du podium animé est publié dans le salon résultats.',
      newsDateLabel,
    },
    registrationMessageId: null,
    registrationChannelIdUsed: null,
    players: [],
    submissions: {},
    questions: [],
    sources: [],
    quizGeneratedAt: null,
    quizLaunchedAt: null,
    quizFinishedAt: null,
    activity: [],
  };
}

function loadState(): PersistedState {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      const fallback = createDefaultState();
      return {
        ...fallback,
        ...parsed,
        config: {
          ...fallback.config,
          ...(parsed.config ?? {}),
          newsDateLabel: parsed.config?.newsDateLabel || fallback.config.newsDateLabel,
          publicBaseUrl:
            normalizeBaseUrl(parsed.config?.publicBaseUrl || '') ||
            fallback.config.publicBaseUrl,
        },
        players: Array.isArray(parsed.players) ? parsed.players : [],
        submissions: parsed.submissions && typeof parsed.submissions === 'object' ? parsed.submissions : {},
        questions: Array.isArray(parsed.questions) ? parsed.questions : [],
        sources: Array.isArray(parsed.sources) ? parsed.sources : [],
        activity: Array.isArray(parsed.activity) ? parsed.activity.slice(0, 60) : [],
      };
    }
  } catch (err) {
    console.error('Failed to load session state, starting fresh:', err);
  }
  return createDefaultState();
}

function saveState(): void {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const resolved = path.resolve(DATA_DIR, path.basename(STATE_FILE));
    if (!resolved.startsWith(DATA_DIR + path.sep)) return;
    fs.writeFileSync(resolved, JSON.stringify(state, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist session state:', err);
  }
}

// Runtime secrets kept strictly in server memory (never persisted to disk or echoed to client)
let runtimeDiscordToken: string = (process.env.DISCORD_BOT_TOKEN || '').trim();
let runtimeCustomAiKey: string = '';

let state: PersistedState = loadState();

// Live Discord bot client state
let discordClient: Client | null = null;
let discordConnecting = false;
let discordLastError: string | null = null;
let cachedGuilds: DiscordGuildSummary[] = [];
let cachedChannels: DiscordChannelSummary[] = [];
let cachedRoles: DiscordRoleSummary[] = [];

function pushActivity(kind: ActivityLogEntry['kind'], message: string): void {
  state.activity.unshift({
    id: makeId('log'),
    timestamp: new Date().toISOString(),
    kind,
    message,
  });
  if (state.activity.length > 60) {
    state.activity = state.activity.slice(0, 60);
  }
  saveState();
}

function getEffectiveAiKey(): { key: string; source: 'custom' | 'env' | 'none' } {
  if (runtimeCustomAiKey.trim().length > 0) {
    return { key: runtimeCustomAiKey.trim(), source: 'custom' };
  }
  const envKey = (process.env.GEMINI_API_KEY || '').trim();
  if (envKey.length > 0 && envKey !== 'MY_GEMINI_API_KEY') {
    return { key: envKey, source: 'env' };
  }
  return { key: '', source: 'none' };
}

function buildLeaderboard(): LeaderboardEntry[] {
  const sorted = [...state.players].sort((a, b) => {
    if (a.hasSubmitted !== b.hasSubmitted) return a.hasSubmitted ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    if (b.correctCount !== a.correctCount) return b.correctCount - a.correctCount;
    return a.durationSeconds - b.durationSeconds;
  });

  return sorted.map((p, index) => ({
    rank: index + 1,
    discordUserId: p.discordUserId,
    displayName: p.displayName,
    username: p.username,
    avatarUrl: p.avatarUrl,
    score: p.score,
    correctCount: p.correctCount,
    totalQuestions: p.totalQuestions || state.questions.length,
    durationSeconds: p.durationSeconds,
    hasSubmitted: p.hasSubmitted,
    submittedAt: p.submittedAt,
  }));
}

function buildPodiumPayload(): PodiumPayload {
  return {
    sessionId: state.sessionId,
    sessionTitle: state.config.sessionTitle,
    newsDateLabel: state.config.newsDateLabel,
    phase: state.phase,
    totalPlayers: state.players.length,
    submittedCount: state.players.filter((p) => p.hasSubmitted).length,
    totalQuestions: state.questions.length,
    quizFinishedAt: state.quizFinishedAt,
    leaderboard: buildLeaderboard(),
    sources: state.sources,
  };
}

function buildAdminSnapshot(): AdminStateSnapshot {
  const aiInfo = getEffectiveAiKey();
  const isConnected = Boolean(discordClient && discordClient.isReady());
  return {
    sessionId: state.sessionId,
    phase: state.phase,
    config: state.config,
    bot: {
      connected: isConnected,
      connecting: discordConnecting,
      botTag: isConnected ? discordClient?.user?.tag ?? null : null,
      botAvatarUrl: isConnected ? discordClient?.user?.displayAvatarURL({ size: 128 }) ?? null : null,
      lastError: discordLastError,
      hasServerDiscordToken: runtimeDiscordToken.length > 0,
      hasServerGeminiKey: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ),
      usingCustomAiKey: runtimeCustomAiKey.length > 0,
      aiKeySource: aiInfo.source,
      setupCompleted: state.setupCompleted,
    },
    guilds: cachedGuilds,
    channels: cachedChannels,
    roles: cachedRoles,
    registrationMessageId: state.registrationMessageId,
    registrationChannelIdUsed: state.registrationChannelIdUsed,
    players: state.players,
    questions: state.questions,
    sources: state.sources,
    quizGeneratedAt: state.quizGeneratedAt,
    quizLaunchedAt: state.quizLaunchedAt,
    quizFinishedAt: state.quizFinishedAt,
    activity: state.activity,
  };
}

// WebSocket hub
interface TaggedSocket extends WebSocket {
  channel?: 'admin' | 'podium' | 'quiz';
}

let wss: WebSocketServer | null = null;

function broadcastAll(): void {
  if (!wss) return;
  const adminMsg = JSON.stringify({ type: 'admin:state', payload: buildAdminSnapshot() });
  const podiumMsg = JSON.stringify({ type: 'podium:state', payload: buildPodiumPayload() });
  const quizMsg = JSON.stringify({
    type: 'quiz:phase',
    payload: {
      phase: state.phase,
      sessionTitle: state.config.sessionTitle,
      newsDateLabel: state.config.newsDateLabel,
      totalQuestions: state.questions.length,
    },
  });

  wss.clients.forEach((client) => {
    const tagged = client as TaggedSocket;
    if (tagged.readyState !== WebSocket.OPEN) return;
    if (tagged.channel === 'podium') {
      tagged.send(podiumMsg);
    } else if (tagged.channel === 'quiz') {
      tagged.send(quizMsg);
    } else {
      tagged.send(adminMsg);
    }
  });
}

// Discord helpers
async function refreshGuildResources(guildId: string): Promise<void> {
  if (!discordClient || !discordClient.isReady() || !guildId) {
    cachedChannels = [];
    cachedRoles = [];
    return;
  }
  const guild: Guild | undefined =
    discordClient.guilds.cache.get(guildId) ?? (await discordClient.guilds.fetch(guildId).catch(() => undefined));
  if (!guild) {
    cachedChannels = [];
    cachedRoles = [];
    return;
  }

  const fetchedChannels = await guild.channels.fetch();
  const textChannels: DiscordChannelSummary[] = [];
  fetchedChannels.forEach((ch) => {
    if (!ch) return;
    if (ch.type === ChannelType.GuildText || ch.type === ChannelType.GuildAnnouncement) {
      textChannels.push({
        id: ch.id,
        name: ch.name,
        type: ch.type === ChannelType.GuildAnnouncement ? 'announcement' : 'text',
        parentName: ch.parent?.name ?? null,
      });
    }
  });
  textChannels.sort((a, b) => {
    const pA = a.parentName ?? '';
    const pB = b.parentName ?? '';
    if (pA !== pB) return pA.localeCompare(pB, 'fr');
    return a.name.localeCompare(b.name, 'fr');
  });
  cachedChannels = textChannels;

  const fetchedRoles = await guild.roles.fetch();
  const roles: DiscordRoleSummary[] = [];
  fetchedRoles.forEach((role) => {
    if (role.id === guild.id) return; // Skip @everyone
    roles.push({
      id: role.id,
      name: role.name,
      colorHex: role.hexColor === '#000000' ? '#64748B' : role.hexColor,
      position: role.position,
      managed: role.managed,
    });
  });
  roles.sort((a, b) => b.position - a.position);
  cachedRoles = roles;
}

async function refreshGuildList(): Promise<void> {
  if (!discordClient || !discordClient.isReady()) {
    cachedGuilds = [];
    cachedChannels = [];
    cachedRoles = [];
    return;
  }
  const fetched = await discordClient.guilds.fetch();
  const list: DiscordGuildSummary[] = [];
  for (const [, oauthGuild] of fetched) {
    const full = await oauthGuild.fetch().catch(() => null);
    list.push({
      id: oauthGuild.id,
      name: full?.name ?? oauthGuild.name,
      iconUrl: full?.iconURL({ size: 128 }) ?? oauthGuild.iconURL({ size: 128 }) ?? null,
      memberCount: full?.approximateMemberCount ?? full?.memberCount ?? 0,
    });
  }
  list.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  cachedGuilds = list;

  if (state.config.guildId && cachedGuilds.some((g) => g.id === state.config.guildId)) {
    await refreshGuildResources(state.config.guildId);
  } else if (cachedGuilds.length === 1) {
    state.config.guildId = cachedGuilds[0].id;
    saveState();
    await refreshGuildResources(state.config.guildId);
  } else {
    cachedChannels = [];
    cachedRoles = [];
  }
}

async function getTextChannel(channelId: string): Promise<TextChannel | NewsChannel> {
  if (!discordClient || !discordClient.isReady()) {
    throw new Error('Le bot Discord n’est pas connecté.');
  }
  if (!channelId) {
    throw new Error('Aucun salon Discord n’est sélectionné pour cette étape.');
  }
  const ch = await discordClient.channels.fetch(channelId);
  if (!ch || (ch.type !== ChannelType.GuildText && ch.type !== ChannelType.GuildAnnouncement)) {
    throw new Error('Le salon sélectionné est introuvable ou n’est pas un salon textuel.');
  }
  return ch as TextChannel | NewsChannel;
}

function buildRegistrationEmbed(count: number, closed: boolean): EmbedBuilder {
  const embed = new EmbedBuilder()
    .setTitle(state.config.sessionTitle || 'Briefly ANIMATION — Quiz d’actualité')
    .setDescription(
      closed
        ? `Les inscriptions pour la session consacrée à l’actualité du **${state.config.newsDateLabel}** sont désormais **fermées**.\n\nLes joueurs inscrits recevront prochainement leur rôle ainsi que leur **code unique en message privé**.`
        : `Testez vos connaissances sur l’actualité marquante du **${state.config.newsDateLabel}** !\n\nCliquez sur le bouton ci-dessous pour vous inscrire. Un code unique d’accès au QCM vous sera envoyé en message privé (MP) au lancement.\n\n*Assurez-vous que vos messages privés Discord sont ouverts.*`
    )
    .setColor(closed ? 0xd97706 : 0x2563eb)
    .addFields(
      { name: 'Questions', value: `${state.config.questionCount} QCM IA`, inline: true },
      { name: 'Temps / question', value: `${state.config.secondsPerQuestion} s`, inline: true },
      { name: 'Inscrits', value: `${count} joueur${count > 1 ? 's' : ''}`, inline: true }
    )
    .setFooter({
      text: closed
        ? 'Briefly ANIMATION · Inscriptions clôturées'
        : 'Briefly ANIMATION · Inscriptions ouvertes',
    })
    .setTimestamp();
  return embed;
}

function buildRegistrationRow(closed: boolean): ActionRowBuilder<ButtonBuilder> {
  const btn = new ButtonBuilder()
    .setCustomId(`briefly_register:${state.sessionId}`)
    .setLabel(closed ? 'Inscriptions fermées' : 'S’inscrire au quiz')
    .setStyle(closed ? ButtonStyle.Secondary : ButtonStyle.Primary)
    .setDisabled(closed);
  return new ActionRowBuilder<ButtonBuilder>().addComponents(btn);
}

async function connectDiscordBot(token: string): Promise<void> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    throw new Error('Veuillez fournir un token de bot Discord valide.');
  }

  discordConnecting = true;
  discordLastError = null;
  broadcastAll();

  if (discordClient) {
    try {
      await discordClient.destroy();
    } catch {
      // ignore destroy errors
    }
    discordClient = null;
  }

  const client = new Client({
    intents: [GatewayIntentBits.Guilds],
  });

  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      if (!interaction.isButton()) return;
      if (!interaction.customId.startsWith('briefly_register:')) return;

      const targetSession = interaction.customId.split(':')[1];
      if (targetSession !== state.sessionId) {
        await interaction.reply({
          content: 'Cette session de quiz est terminée ou remplacée.',
          ephemeral: true,
        });
        return;
      }

      if (state.phase !== 'registration_open') {
        await interaction.reply({
          content: 'Les inscriptions sont actuellement fermées pour ce quiz.',
          ephemeral: true,
        });
        return;
      }

      await interaction.deferReply({ ephemeral: true });

      const user = interaction.user;
      const memberDisplay =
        interaction.member && 'displayName' in interaction.member && interaction.member.displayName
          ? String(interaction.member.displayName)
          : user.globalName || user.username;

      const existing = state.players.find((p) => p.discordUserId === user.id);
      if (existing) {
        await interaction.editReply({
          content: 'Vous êtes déjà inscrit(e) au quiz ! Surveillez vos messages privés (MP) lors du lancement.',
        });
        return;
      }

      state.players.push({
        discordUserId: user.id,
        username: user.username,
        displayName: memberDisplay,
        avatarUrl: user.displayAvatarURL({ size: 128 }),
        registeredAt: new Date().toISOString(),
        code: null,
        dmStatus: 'pending',
        roleStatus: 'pending',
        hasStarted: false,
        hasSubmitted: false,
        startedAt: null,
        submittedAt: null,
        correctCount: 0,
        totalQuestions: 0,
        durationSeconds: 0,
        score: 0,
      });

      pushActivity('success', `Nouvelle inscription Discord : ${memberDisplay}`);

      // Update live participant count on the Discord message
      try {
        await interaction.message.edit({
          embeds: [buildRegistrationEmbed(state.players.length, false)],
          components: [buildRegistrationRow(false)],
        });
      } catch (editErr) {
        console.warn('Could not update registration counter on Discord:', editErr);
      }

      broadcastAll();

      await interaction.editReply({
        content: `Inscription confirmée pour **${state.config.sessionTitle}** ! Gardez vos messages privés ouverts : votre code unique vous sera envoyé au lancement.`,
      });
    } catch (err) {
      console.error('Discord interaction error:', err);
      if (interaction.isRepliable() && !interaction.replied && !interaction.deferred) {
        await interaction
          .reply({
            content: 'Une erreur est survenue lors de votre inscription. Réessayez dans un instant.',
            ephemeral: true,
          })
          .catch(() => undefined);
      }
    }
  });

  client.on(Events.Error, (err) => {
    console.error('Discord client error:', err);
    discordLastError = err.message;
    broadcastAll();
  });

  try {
    const readyPromise = new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        reject(new Error('Délai dépassé lors de la connexion à Discord (vérifiez le token).'));
      }, 20000);
      client.once(Events.ClientReady, () => {
        clearTimeout(timeout);
        resolve();
      });
      client.once('error', (err) => {
        clearTimeout(timeout);
        reject(err);
      });
    });

    await client.login(cleanToken);
    await readyPromise;

    discordClient = client;
    runtimeDiscordToken = cleanToken;
    discordConnecting = false;
    discordLastError = null;

    await refreshGuildList();
    pushActivity('success', `Bot Discord connecté en tant que ${client.user?.tag ?? 'Bot'}`);
    broadcastAll();
  } catch (err) {
    discordConnecting = false;
    const msg = err instanceof Error ? err.message : 'Échec de connexion au bot Discord.';
    discordLastError = msg.includes('TOKEN_INVALID') || msg.includes('invalid token')
      ? 'Token de bot Discord invalide. Vérifiez-le dans le Discord Developer Portal.'
      : msg;
    try {
      await client.destroy();
    } catch {
      // ignore
    }
    discordClient = null;
    pushActivity('error', `Connexion Discord échouée : ${discordLastError}`);
    broadcastAll();
    throw new Error(discordLastError);
  }
}

function resolveBaseUrl(req: express.Request): string {
  const configured = normalizeBaseUrl(state.config.publicBaseUrl);
  if (configured) return configured;
  const envUrl = normalizeBaseUrl(process.env.APP_URL || '');
  if (envUrl) return envUrl;
  const protoHeader = (req.headers['x-forwarded-proto'] as string | undefined)?.split(',')[0]?.trim();
  const hostHeader = (req.headers['x-forwarded-host'] as string | undefined)?.split(',')[0]?.trim() || req.get('host');
  if (hostHeader) {
    const proto = protoHeader || (hostHeader.startsWith('localhost') || hostHeader.startsWith('127.0.0.1') ? 'http' : 'https');
    return `${proto}://${hostHeader}`;
  }
  return `http://localhost:${PORT}`;
}

// Gemini AI question generation using Interactions API + Google Search grounding
const generatedQuestionSchema = z.object({
  category: z.string().min(1).max(60),
  question: z.string().min(10).max(400),
  options: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1), z.string().min(1)]),
  correctIndex: z.number().int().min(0).max(3),
  explanation: z.string().min(5).max(600),
  sourceTitle: z.string().optional(),
  sourceUrl: z.string().optional(),
});

const generatedPayloadSchema = z.object({
  newsDateLabel: z.string().optional(),
  questions: z.array(generatedQuestionSchema).min(1),
});

function extractJsonObject(raw: string): unknown {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(candidate.slice(start, end + 1));
    }
    throw new Error('La réponse de l’IA ne contient pas un JSON valide.');
  }
}

async function generateQuizWithGemini(
  count: number,
  themeFocus: string,
  newsDateLabel: string
): Promise<{ questions: QuizQuestion[]; sources: QuizSource[]; dateLabel: string }> {
  const aiInfo = getEffectiveAiKey();
  if (!aiInfo.key) {
    throw new Error(
      'Aucune clé API IA n’est configurée. Saisissez une clé API Gemini dans la configuration ou configurez GEMINI_API_KEY côté serveur.'
    );
  }

  const ai = new GoogleGenAI({
    apiKey: aiInfo.key,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const targetDateIso = getYesterdayIsoDate();
  const effectiveDateLabel = newsDateLabel.trim() || getYesterdayFrenchLabel();

  const prompt = `Tu es le rédacteur en chef de "Briefly ANIMATION", un jeu télévisé de quiz sur l'actualité destiné à une communauté Discord francophone.

Effectue une recherche Google sur les faits d'actualité réels et marquants de la veille (${effectiveDateLabel}, autour du ${targetDateIso}) dans le domaine : "${themeFocus}".

Génère exactement ${count} questions QCM en français, variées, engageantes, factuelles et vérifiées, portant sur ces actualités récentes.

Contraintes strictes :
- Chaque question a exactement 4 propositions plausibles (une seule est correcte).
- Indique l'index de la bonne réponse via "correctIndex" (0, 1, 2 ou 3).
- Ajoute une courte explication factuelle ("explanation") et la catégorie ("category", ex: France, International, Économie, Tech, Culture, Sport, Science).
- Inclus "sourceTitle" et "sourceUrl" uniquement si tu disposes de l'URL exacte issue de la recherche.
- Réponds UNIQUEMENT par un objet JSON valide sans aucun texte avant ni après, avec la structure exacte :
{
  "newsDateLabel": "${effectiveDateLabel}",
  "questions": [
    {
      "category": "France",
      "question": "...",
      "options": ["Choix A", "Choix B", "Choix C", "Choix D"],
      "correctIndex": 0,
      "explanation": "...",
      "sourceTitle": "...",
      "sourceUrl": "https://..."
    }
  ]
}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction:
      'Tu es un journaliste fact-checker francophone qui crée des QCM d’actualité rigoureux. Tu réponds strictement en JSON valide.',
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const rawText = interaction.output_text?.trim() || '';
  if (!rawText) {
    throw new Error('Le modèle IA a renvoyé une réponse vide. Réessayez.');
  }

  // Extract grounded web citations
  const sourceMap = new Map<string, QuizSource>();
  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && isSafeHttpUrl(ann.url)) {
              if (!sourceMap.has(ann.url)) {
                sourceMap.set(ann.url, {
                  url: ann.url,
                  title: ann.title?.trim() || new URL(ann.url).hostname,
                });
              }
            }
          }
        }
      }
    }
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = extractJsonObject(rawText);
  } catch {
    // Second pass strictly formatting into JSON without external tools
    const formatInteraction = await ai.interactions.create({
      model: 'gemini-helium',
      input: `Convertis fidèlement le contenu suivant en un objet JSON respectant exactement le schéma demandé (avec exactement ${count} questions QCM en français) :\n\n${rawText}`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            newsDateLabel: { type: 'string' },
            questions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  category: { type: 'string' },
                  question: { type: 'string' },
                  options: {
                    type: 'array',
                    items: { type: 'string' },
                  },
                  correctIndex: { type: 'integer' },
                  explanation: { type: 'string' },
                  sourceTitle: { type: 'string' },
                  sourceUrl: { type: 'string' },
                },
                required: ['category', 'question', 'options', 'correctIndex', 'explanation'],
              },
            },
          },
          required: ['questions'],
        },
      },
      store: false,
    });
    parsedRaw = extractJsonObject(formatInteraction.output_text?.trim() || '');
  }

  const validated = generatedPayloadSchema.parse(parsedRaw);

  const questions: QuizQuestion[] = validated.questions.slice(0, count).map((q) => {
    const cleanUrl = isSafeHttpUrl(q.sourceUrl) ? q.sourceUrl : undefined;
    if (cleanUrl && !sourceMap.has(cleanUrl)) {
      sourceMap.set(cleanUrl, {
        url: cleanUrl,
        title: q.sourceTitle?.trim() || new URL(cleanUrl).hostname,
      });
    }
    return {
      id: makeId('q'),
      category: q.category.trim(),
      question: q.question.trim(),
      options: [q.options[0].trim(), q.options[1].trim(), q.options[2].trim(), q.options[3].trim()],
      correctIndex: q.correctIndex,
      explanation: q.explanation.trim(),
      sourceTitle: q.sourceTitle?.trim(),
      sourceUrl: cleanUrl,
    };
  });

  return {
    questions,
    sources: Array.from(sourceMap.values()).slice(0, 12),
    dateLabel: validated.newsDateLabel?.trim() || effectiveDateLabel,
  };
}

// Close registration message on Discord (idempotent helper)
async function disableDiscordRegistrationButton(): Promise<void> {
  if (!state.registrationMessageId || !state.registrationChannelIdUsed) return;
  if (!discordClient || !discordClient.isReady()) return;
  const channel = await getTextChannel(state.registrationChannelIdUsed);
  const msg = await channel.messages.fetch(state.registrationMessageId);
  await msg.edit({
    embeds: [buildRegistrationEmbed(state.players.length, true)],
    components: [buildRegistrationRow(true)],
  });
}

// Simple rate limiter for player code validation
const codeAttemptTracker = new Map<string, { count: number; resetAt: number }>();
function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = codeAttemptTracker.get(ip);
  if (!entry || now > entry.resetAt) {
    codeAttemptTracker.set(ip, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (entry.count >= 20) return false;
  entry.count += 1;
  return true;
}

// Express setup
const app = express();
app.set('trust proxy', true);
app.use(express.json({ limit: '1mb' }));

// --- Admin & Configuration Routes ---

app.get('/api/state', (_req, res) => {
  res.json(buildAdminSnapshot());
});

const connectSchema = z.object({
  discordToken: z.string().min(10).optional(),
  aiApiKey: z.string().optional(),
  clearCustomAiKey: z.boolean().optional(),
  useExistingDiscordToken: z.boolean().optional(),
});

app.post('/api/config/connect', async (req, res) => {
  const parsed = connectSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Paramètres de connexion invalides.' });
    return;
  }

  try {
    if (parsed.data.clearCustomAiKey) {
      runtimeCustomAiKey = '';
      pushActivity('info', 'Clé API IA personnalisée retirée (retour à la configuration serveur).');
    } else if (typeof parsed.data.aiApiKey === 'string' && parsed.data.aiApiKey.trim().length > 0) {
      runtimeCustomAiKey = parsed.data.aiApiKey.trim();
      pushActivity('success', 'Clé API IA personnalisée enregistrée en mémoire serveur.');
    }

    const tokenToUse = parsed.data.discordToken?.trim()
      ? parsed.data.discordToken.trim()
      : parsed.data.useExistingDiscordToken
        ? runtimeDiscordToken
        : '';

    if (tokenToUse) {
      await connectDiscordBot(tokenToUse);
    }

    broadcastAll();
    res.json(buildAdminSnapshot());
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur lors de la connexion.';
    res.status(400).json({ error: message, state: buildAdminSnapshot() });
  }
});

app.post('/api/config/disconnect-bot', async (_req, res) => {
  if (discordClient) {
    try {
      await discordClient.destroy();
    } catch {
      // ignore
    }
    discordClient = null;
  }
  runtimeDiscordToken = '';
  cachedGuilds = [];
  cachedChannels = [];
  cachedRoles = [];
  discordLastError = null;
  pushActivity('info', 'Bot Discord déconnecté.');
  broadcastAll();
  res.json(buildAdminSnapshot());
});

app.post('/api/discord/refresh', async (req, res) => {
  try {
    if (typeof req.body?.guildId === 'string' && req.body.guildId.trim()) {
      state.config.guildId = req.body.guildId.trim();
      saveState();
    }
    await refreshGuildList();
    broadcastAll();
    res.json(buildAdminSnapshot());
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Impossible de rafraîchir les serveurs Discord.';
    res.status(400).json({ error: message });
  }
});

const saveConfigSchema = z.object({
  guildId: z.string().optional(),
  registrationChannelId: z.string().optional(),
  rulesChannelId: z.string().optional(),
  quizLinkChannelId: z.string().optional(),
  podiumChannelId: z.string().optional(),
  participantRoleId: z.string().optional(),
  publicBaseUrl: z.string().optional(),
  questionCount: z.number().int().min(3).max(20).optional(),
  secondsPerQuestion: z.number().int().min(10).max(90).optional(),
  sessionTitle: z.string().min(2).max(120).optional(),
  themeFocus: z.string().min(2).max(300).optional(),
  rulesText: z.string().min(5).max(1500).optional(),
  newsDateLabel: z.string().min(2).max(100).optional(),
  completeSetup: z.boolean().optional(),
});

app.post('/api/config/save', async (req, res) => {
  const parsed = saveConfigSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Vérifiez les champs de configuration saisis.' });
    return;
  }

  const data = parsed.data;
  const previousGuild = state.config.guildId;

  if (data.guildId !== undefined) state.config.guildId = data.guildId.trim();
  if (data.registrationChannelId !== undefined) state.config.registrationChannelId = data.registrationChannelId.trim();
  if (data.rulesChannelId !== undefined) state.config.rulesChannelId = data.rulesChannelId.trim();
  if (data.quizLinkChannelId !== undefined) state.config.quizLinkChannelId = data.quizLinkChannelId.trim();
  if (data.podiumChannelId !== undefined) state.config.podiumChannelId = data.podiumChannelId.trim();
  if (data.participantRoleId !== undefined) state.config.participantRoleId = data.participantRoleId.trim();
  if (data.publicBaseUrl !== undefined) {
    state.config.publicBaseUrl = normalizeBaseUrl(data.publicBaseUrl);
  }
  if (data.questionCount !== undefined) state.config.questionCount = data.questionCount;
  if (data.secondsPerQuestion !== undefined) state.config.secondsPerQuestion = data.secondsPerQuestion;
  if (data.sessionTitle !== undefined) state.config.sessionTitle = data.sessionTitle.trim();
  if (data.themeFocus !== undefined) state.config.themeFocus = data.themeFocus.trim();
  if (data.rulesText !== undefined) state.config.rulesText = data.rulesText.trim();
  if (data.newsDateLabel !== undefined) state.config.newsDateLabel = data.newsDateLabel.trim();

  if (data.completeSetup) {
    state.setupCompleted = true;
    pushActivity('success', 'Configuration initiale sauvegardée. Régie prête.');
  } else {
    pushActivity('info', 'Paramètres de la session mis à jour.');
  }

  if (data.guildId && data.guildId !== previousGuild && discordClient?.isReady()) {
    await refreshGuildResources(state.config.guildId).catch(() => undefined);
  }

  saveState();
  broadcastAll();
  res.json(buildAdminSnapshot());
});

// Generate questions via Gemini AI
app.post('/api/quiz/generate', async (req, res) => {
  try {
    const count =
      typeof req.body?.questionCount === 'number'
        ? Math.min(20, Math.max(3, Math.floor(req.body.questionCount)))
        : state.config.questionCount;
    const themeFocus =
      typeof req.body?.themeFocus === 'string' && req.body.themeFocus.trim()
        ? req.body.themeFocus.trim()
        : state.config.themeFocus;
    const newsDateLabel =
      typeof req.body?.newsDateLabel === 'string' && req.body.newsDateLabel.trim()
        ? req.body.newsDateLabel.trim()
        : state.config.newsDateLabel;

    state.config.questionCount = count;
    state.config.themeFocus = themeFocus;
    state.config.newsDateLabel = newsDateLabel;

    const result = await generateQuizWithGemini(count, themeFocus, newsDateLabel);
    state.questions = result.questions;
    state.sources = result.sources;
    state.config.newsDateLabel = result.dateLabel;
    state.quizGeneratedAt = new Date().toISOString();

    pushActivity(
      'success',
      `${result.questions.length} questions d’actualité générées par l’IA (${result.dateLabel}).`
    );
    broadcastAll();
    res.json(buildAdminSnapshot());
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : 'Erreur lors de la génération des questions par l’IA.';
    pushActivity('error', `Génération IA échouée : ${message}`);
    res.status(400).json({ error: message });
  }
});

const updateQuestionsSchema = z.object({
  questions: z.array(
    z.object({
      id: z.string().min(1),
      category: z.string().min(1).max(60),
      question: z.string().min(4).max(500),
      options: z.tuple([z.string().min(1), z.string().min(1), z.string().min(1), z.string().min(1)]),
      correctIndex: z.number().int().min(0).max(3),
      explanation: z.string().max(700),
      sourceTitle: z.string().optional(),
      sourceUrl: z.string().optional(),
    })
  ),
});

app.put('/api/quiz/questions', (req, res) => {
  const parsed = updateQuestionsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Format des questions invalide.' });
    return;
  }
  state.questions = parsed.data.questions.map((q) => ({
    ...q,
    sourceUrl: isSafeHttpUrl(q.sourceUrl) ? q.sourceUrl : undefined,
  }));
  state.config.questionCount = state.questions.length || state.config.questionCount;
  pushActivity('info', `QCM modifié manuellement (${state.questions.length} questions).`);
  saveState();
  broadcastAll();
  res.json(buildAdminSnapshot());
});

// ÉTAPE 1 — Lancement des inscriptions
app.post('/api/quiz/open-registration', async (_req, res) => {
  try {
    if (!discordClient || !discordClient.isReady()) {
      res.status(400).json({ error: 'Connectez d’abord le bot Discord dans la configuration.' });
      return;
    }
    const channel = await getTextChannel(state.config.registrationChannelId);
    const msg = await channel.send({
      embeds: [buildRegistrationEmbed(state.players.length, false)],
      components: [buildRegistrationRow(false)],
    });

    state.registrationMessageId = msg.id;
    state.registrationChannelIdUsed = channel.id;
    state.phase = 'registration_open';
    pushActivity('success', `Inscriptions lancées dans #${channel.name}.`);
    broadcastAll();
    res.json(buildAdminSnapshot());
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Impossible d’envoyer le message d’inscription sur Discord.';
    pushActivity('error', `Lancement inscriptions échoué : ${message}`);
    res.status(400).json({ error: message });
  }
});

// ÉTAPE 2 — Fermeture des inscriptions
app.post('/api/quiz/close-registration', async (_req, res) => {
  try {
    await disableDiscordRegistrationButton();
    state.phase = 'registration_closed';
    pushActivity(
      'warning',
      `Inscriptions fermées (${state.players.length} joueur${state.players.length > 1 ? 's' : ''} retenu${state.players.length > 1 ? 's' : ''}).`
    );
    broadcastAll();
    res.json(buildAdminSnapshot());
  } catch (err) {
    // Still close registration locally so no one can register via Discord button check
    state.phase = 'registration_closed';
    const message =
      err instanceof Error ? err.message : 'Bouton Discord non modifié mais inscriptions fermées côté serveur.';
    pushActivity('warning', message);
    broadcastAll();
    res.json(buildAdminSnapshot());
  }
});

// ÉTAPE 3 — Lancement du quiz
app.post('/api/quiz/launch', async (req, res) => {
  try {
    if (!discordClient || !discordClient.isReady()) {
      res.status(400).json({ error: 'Le bot Discord doit être connecté pour lancer le quiz.' });
      return;
    }
    if (state.questions.length === 0) {
      res.status(400).json({
        error: 'Générez d’abord le QCM d’actualité par l’IA avant de lancer le quiz.',
      });
      return;
    }
    if (state.players.length === 0) {
      res.status(400).json({
        error: 'Aucun joueur n’est inscrit pour le moment. Lancez d’abord les inscriptions.',
      });
      return;
    }

    const baseUrl = resolveBaseUrl(req);
    const quizUrl = `${baseUrl}/?view=quiz`;

    // 1. Lock the registration button if still open
    await disableDiscordRegistrationButton().catch(() => undefined);

    // 2. Ensure every player has a unique code
    const usedCodes = new Set(state.players.map((p) => p.code).filter(Boolean) as string[]);
    for (const player of state.players) {
      if (!player.code) {
        let code = generateAccessCode();
        while (usedCodes.has(code)) {
          code = generateAccessCode();
        }
        player.code = code;
        usedCodes.add(code);
      }
      player.totalQuestions = state.questions.length;
    }

    // 3. Assign role + send DM with unique code
    const guild =
      discordClient.guilds.cache.get(state.config.guildId) ??
      (state.config.guildId
        ? await discordClient.guilds.fetch(state.config.guildId).catch(() => undefined)
        : undefined);

    let rolesOk = 0;
    let dmsOk = 0;

    for (const player of state.players) {
      // Role assignment
      if (state.config.participantRoleId && guild) {
        try {
          const member = await guild.members.fetch(player.discordUserId);
          await member.roles.add(state.config.participantRoleId);
          player.roleStatus = 'assigned';
          player.roleError = undefined;
          rolesOk += 1;
        } catch (err) {
          player.roleStatus = 'failed';
          player.roleError =
            err instanceof Error
              ? err.message.includes('Missing Permissions')
                ? 'Rôle du bot trop bas dans la hiérarchie ou permission Gérer les rôles manquante.'
                : err.message
              : 'Impossible d’attribuer le rôle.';
        }
      } else {
        player.roleStatus = 'pending';
      }

      // DM with unique access code
      try {
        const user = await discordClient.users.fetch(player.discordUserId);
        const dmEmbed = new EmbedBuilder()
          .setTitle(`Votre code unique — ${state.config.sessionTitle}`)
          .setDescription(
            `Bonjour **${player.displayName}**,\n\nVoici votre code d’accès personnel pour participer au quiz d’actualité du **${state.config.newsDateLabel}** :\n\n## \`${player.code}\`\n\nCliquez sur le bouton ci-dessous puis saisissez ce code. Ne le partagez avec personne (usage unique).`
          )
          .setColor(0x2563eb)
          .addFields(
            { name: 'Questions', value: `${state.questions.length}`, inline: true },
            { name: 'Temps / question', value: `${state.config.secondsPerQuestion} s`, inline: true }
          )
          .setFooter({ text: 'Briefly ANIMATION' })
          .setTimestamp();

        const dmRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder()
            .setLabel('Accéder au quiz')
            .setStyle(ButtonStyle.Link)
            .setURL(quizUrl)
        );

        await user.send({ embeds: [dmEmbed], components: [dmRow] });
        player.dmStatus = 'sent';
        player.dmError = undefined;
        dmsOk += 1;
      } catch {
        player.dmStatus = 'failed';
        player.dmError = 'Messages privés fermés par le membre.';
      }
    }

    // 4. Send rules & procedure into rules channel
    if (state.config.rulesChannelId) {
      const rulesChannel = await getTextChannel(state.config.rulesChannelId);
      const rulesEmbed = new EmbedBuilder()
        .setTitle(`Règles du quiz — ${state.config.sessionTitle}`)
        .setDescription(state.config.rulesText)
        .setColor(0x0f172a)
        .addFields(
          { name: 'Édition', value: state.config.newsDateLabel, inline: true },
          { name: 'Questions', value: `${state.questions.length} QCM`, inline: true },
          { name: 'Cadence', value: `${state.config.secondsPerQuestion} s / question`, inline: true }
        )
        .setFooter({ text: 'Briefly ANIMATION · Bonne chance à tous !' })
        .setTimestamp();
      await rulesChannel.send({ embeds: [rulesEmbed] });
    }

    // 5. Send quiz web interface link into chosen channel
    if (state.config.quizLinkChannelId) {
      const linkChannel = await getTextChannel(state.config.quizLinkChannelId);
      const roleMention = state.config.participantRoleId ? `<@&${state.config.participantRoleId}>` : '';
      const linkEmbed = new EmbedBuilder()
        .setTitle('Le quiz est ouvert !')
        .setDescription(
          `Les codes d’accès uniques ont été envoyés en **message privé** aux participants inscrits.\n\nCliquez sur le bouton ci-dessous pour ouvrir l’interface du quiz et saisir votre code.`
        )
        .setColor(0x2563eb)
        .addFields({ name: 'Lien direct', value: quizUrl })
        .setFooter({ text: 'Briefly ANIMATION' })
        .setTimestamp();

      const linkRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel('Ouvrir l’interface du quiz')
          .setStyle(ButtonStyle.Link)
          .setURL(quizUrl)
      );

      await linkChannel.send({
        content: roleMention ? `${roleMention} — Le quiz commence maintenant !` : 'Le quiz commence maintenant !',
        embeds: [linkEmbed],
        components: [linkRow],
      });
    }

    state.phase = 'quiz_live';
    state.quizLaunchedAt = new Date().toISOString();
    pushActivity(
      'success',
      `Quiz lancé ! ${dmsOk}/${state.players.length} codes envoyés en MP · ${rolesOk}/${state.players.length} rôles attribués.`
    );
    broadcastAll();
    res.json(buildAdminSnapshot());
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur lors du lancement du quiz.';
    pushActivity('error', `Lancement du quiz échoué : ${message}`);
    res.status(400).json({ error: message });
  }
});

// Retry sending DM for a specific player
app.post('/api/quiz/resend-dm', async (req, res) => {
  try {
    const discordUserId = String(req.body?.discordUserId || '').trim();
    const player = state.players.find((p) => p.discordUserId === discordUserId);
    if (!player || !player.code) {
      res.status(404).json({ error: 'Joueur ou code introuvable.' });
      return;
    }
    if (!discordClient || !discordClient.isReady()) {
      res.status(400).json({ error: 'Le bot Discord n’est pas connecté.' });
      return;
    }

    const quizUrl = `${resolveBaseUrl(req)}/?view=quiz`;
    const user = await discordClient.users.fetch(player.discordUserId);
    await user.send({
      embeds: [
        new EmbedBuilder()
          .setTitle(`Rappel — Votre code pour ${state.config.sessionTitle}`)
          .setDescription(`Voici votre code unique : ## \`${player.code}\`\nSaisissez-le sur l’interface du quiz.`)
          .setColor(0x2563eb),
      ],
      components: [
        new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setLabel('Accéder au quiz').setStyle(ButtonStyle.Link).setURL(quizUrl)
        ),
      ],
    });
    player.dmStatus = 'sent';
    player.dmError = undefined;
    pushActivity('success', `Code renvoyé en MP à ${player.displayName}.`);
    broadcastAll();
    res.json(buildAdminSnapshot());
  } catch {
    res.status(400).json({ error: 'Impossible d’envoyer un MP (les messages privés de ce membre sont probablement fermés).' });
  }
});

// Remove player from admin list
app.delete('/api/quiz/players/:discordUserId', (req, res) => {
  const targetId = req.params.discordUserId;
  const idx = state.players.findIndex((p) => p.discordUserId === targetId);
  if (idx === -1) {
    res.status(404).json({ error: 'Joueur introuvable.' });
    return;
  }
  const [removed] = state.players.splice(idx, 1);
  delete state.submissions[targetId];
  pushActivity('info', `${removed.displayName} retiré de la session.`);
  broadcastAll();
  res.json(buildAdminSnapshot());
});

// ÉTAPE 4 — Fin du quiz & publication du lien du podium animé
app.post('/api/quiz/finish', async (req, res) => {
  try {
    state.phase = 'finished';
    state.quizFinishedAt = new Date().toISOString();

    const baseUrl = resolveBaseUrl(req);
    const podiumUrl = `${baseUrl}/?view=podium`;
    const leaderboard = buildLeaderboard().filter((e) => e.hasSubmitted);

    if (discordClient?.isReady() && state.config.podiumChannelId) {
      const podiumChannel = await getTextChannel(state.config.podiumChannelId);
      const topLines =
        leaderboard.length > 0
          ? leaderboard
              .slice(0, 3)
              .map((entry, idx) => {
                const medal = idx === 0 ? '1er' : idx === 1 ? '2e' : '3e';
                return `**${medal}** — ${entry.displayName} (**${entry.score} pts** · ${entry.correctCount}/${entry.totalQuestions})`;
              })
              .join('\n')
          : 'Aucun joueur n’a encore soumis ses réponses.';

      const embed = new EmbedBuilder()
        .setTitle(`Fin du quiz — Podium officiel`)
        .setDescription(
          `Merci à toutes et à tous d’avoir participé à **${state.config.sessionTitle}** !\n\n${topLines}\n\nDécouvrez le classement complet et le **podium animé** en cliquant sur le bouton ci-dessous.`
        )
        .setColor(0xeab308)
        .addFields({ name: 'Lien du podium', value: podiumUrl })
        .setFooter({ text: 'Briefly ANIMATION · Résultats finaux' })
        .setTimestamp();

      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setLabel('Ouvrir le podium animé')
          .setStyle(ButtonStyle.Link)
          .setURL(podiumUrl)
      );

      await podiumChannel.send({ embeds: [embed], components: [row] });
      pushActivity('success', `Session clôturée et lien du podium envoyé dans #${podiumChannel.name}.`);
    } else {
      pushActivity('warning', 'Session clôturée. Connectez Discord et choisissez un salon podium pour publier le lien.');
    }

    broadcastAll();
    res.json({ ...buildAdminSnapshot(), podiumUrl });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur lors de la clôture du quiz.';
    pushActivity('error', `Publication podium échouée : ${message}`);
    res.status(400).json({ error: message });
  }
});

// Reset session for a brand new event (preserves bot connection & config!)
app.post('/api/quiz/reset-session', (_req, res) => {
  state.sessionId = makeId('ses');
  state.phase = 'setup';
  state.registrationMessageId = null;
  state.registrationChannelIdUsed = null;
  state.players = [];
  state.submissions = {};
  state.questions = [];
  state.sources = [];
  state.quizGeneratedAt = null;
  state.quizLaunchedAt = null;
  state.quizFinishedAt = null;
  state.config.newsDateLabel = getYesterdayFrenchLabel();
  pushActivity('info', 'Nouvelle session initialisée. Les salons et le rôle configurés sont conservés.');
  broadcastAll();
  res.json(buildAdminSnapshot());
});

// --- Public Player & Podium Routes ---

app.get('/api/public/info', (_req, res) => {
  res.json({
    sessionTitle: state.config.sessionTitle,
    newsDateLabel: state.config.newsDateLabel,
    secondsPerQuestion: state.config.secondsPerQuestion,
    phase: state.phase,
    totalQuestions: state.questions.length,
    totalPlayers: state.players.length,
  });
});

function buildPlayerPayload(player: QuizPlayerAdmin): PlayerSessionPayload {
  const submission = state.submissions[player.discordUserId];
  const base: PlayerSessionPayload = {
    sessionTitle: state.config.sessionTitle,
    newsDateLabel: state.config.newsDateLabel,
    secondsPerQuestion: state.config.secondsPerQuestion,
    phase: state.phase,
    player: {
      discordUserId: player.discordUserId,
      displayName: player.displayName,
      username: player.username,
      avatarUrl: player.avatarUrl,
      hasSubmitted: player.hasSubmitted,
      score: player.score,
      correctCount: player.correctCount,
      totalQuestions: state.questions.length,
      durationSeconds: player.durationSeconds,
    },
    questions: state.questions.map((q) => ({
      id: q.id,
      category: q.category,
      question: q.question,
      options: q.options,
    })),
  };

  if (player.hasSubmitted && submission) {
    base.review = state.questions.map((q, idx) => ({
      id: q.id,
      category: q.category,
      question: q.question,
      options: q.options,
      selectedIndex: submission.answers[idx] ?? -1,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      sourceTitle: q.sourceTitle,
      sourceUrl: q.sourceUrl,
    }));
    base.sources = state.sources;
  }

  return base;
}

app.post('/api/player/validate-code', (req, res) => {
  const ip = req.ip || 'unknown';
  if (!checkRateLimit(ip)) {
    res.status(429).json({ error: 'Trop de tentatives. Patientez une minute avant de réessayer.' });
    return;
  }

  const code = typeof req.body?.code === 'string' ? req.body.code.trim() : '';
  if (!code || code.length < 4) {
    res.status(400).json({ error: 'Veuillez saisir le code unique reçu en message privé.' });
    return;
  }

  const player = state.players.find((p) => p.code && safeCodeEquals(p.code, code));
  if (!player) {
    res.status(404).json({ error: 'Code introuvable. Vérifiez votre message privé Discord.' });
    return;
  }

  if (state.phase !== 'quiz_live' && state.phase !== 'finished' && !player.hasSubmitted) {
    res.status(403).json({ error: 'Le quiz n’est pas encore ouvert.' });
    return;
  }

  if (!player.hasStarted && !player.hasSubmitted) {
    player.hasStarted = true;
    player.startedAt = new Date().toISOString();
    saveState();
    broadcastAll();
  }

  res.json(buildPlayerPayload(player));
});

const submitSchema = z.object({
  code: z.string().min(4).max(32),
  answers: z.array(z.number().int().min(-1).max(3)),
  durationSeconds: z.number().min(0).max(3600).optional(),
});

app.post('/api/player/submit', (req, res) => {
  const parsed = submitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Réponses invalides.' });
    return;
  }

  const player = state.players.find((p) => p.code && safeCodeEquals(p.code, parsed.data.code));
  if (!player) {
    res.status(404).json({ error: 'Code de participation invalide.' });
    return;
  }
  if (player.hasSubmitted) {
    res.json(buildPlayerPayload(player));
    return;
  }
  if (state.phase === 'finished') {
    res.status(403).json({ error: 'La session de quiz est déjà clôturée.' });
    return;
  }

  const now = Date.now();
  const startedMs = player.startedAt ? new Date(player.startedAt).getTime() : now;
  const serverElapsed = Math.max(1, Math.round((now - startedMs) / 1000));
  const durationSeconds = Math.min(serverElapsed, 3600);

  let correctCount = 0;
  const maxAllowedDuration = Math.max(10, state.questions.length * state.config.secondsPerQuestion);

  const normalizedAnswers = state.questions.map((q, idx) => {
    const chosen = parsed.data.answers[idx] ?? -1;
    if (chosen === q.correctIndex) correctCount += 1;
    return chosen;
  });

  // Score calculation: 1000 pts per right answer + speed bonus up to 250 pts per right answer
  const speedRatio = Math.max(0, 1 - durationSeconds / maxAllowedDuration);
  const score = Math.round(correctCount * (1000 + 250 * speedRatio));

  player.hasSubmitted = true;
  player.submittedAt = new Date().toISOString();
  player.correctCount = correctCount;
  player.totalQuestions = state.questions.length;
  player.durationSeconds = durationSeconds;
  player.score = score;

  state.submissions[player.discordUserId] = {
    answers: normalizedAnswers,
    durationSeconds,
    submittedAt: player.submittedAt,
  };

  pushActivity(
    'info',
    `${player.displayName} a terminé le quiz (${correctCount}/${state.questions.length} · ${score} pts).`
  );
  broadcastAll();
  res.json(buildPlayerPayload(player));
});

app.get('/api/podium', (_req, res) => {
  res.json(buildPodiumPayload());
});

// --- HTTP Server + WebSocket + Vite Middleware ---

async function bootstrap(): Promise<void> {
  const server = http.createServer(app);

  wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (socket: TaggedSocket, req) => {
    const url = new URL(req.url || '/ws', `http://localhost:${PORT}`);
    const channelParam = url.searchParams.get('channel');
    socket.channel =
      channelParam === 'podium' ? 'podium' : channelParam === 'quiz' ? 'quiz' : 'admin';

    if (socket.channel === 'podium') {
      socket.send(JSON.stringify({ type: 'podium:state', payload: buildPodiumPayload() }));
    } else if (socket.channel === 'quiz') {
      socket.send(
        JSON.stringify({
          type: 'quiz:phase',
          payload: {
            phase: state.phase,
            sessionTitle: state.config.sessionTitle,
            newsDateLabel: state.config.newsDateLabel,
            totalQuestions: state.questions.length,
          },
        })
      );
    } else {
      socket.send(JSON.stringify({ type: 'admin:state', payload: buildAdminSnapshot() }));
    }
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Briefly ANIMATION server listening on http://0.0.0.0:${PORT}`);
    // Auto-connect Discord if DISCORD_BOT_TOKEN env var is provided
    if (runtimeDiscordToken) {
      connectDiscordBot(runtimeDiscordToken).catch((err) => {
        console.warn('Auto-connect Discord failed:', err instanceof Error ? err.message : err);
      });
    }
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start Briefly ANIMATION server:', err);
  process.exit(1);
});
