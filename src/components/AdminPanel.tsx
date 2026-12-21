import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Flag,
  Loader2,
  Lock,
  MailCheck,
  Play,
  Plus,
  RotateCcw,
  Send,
  Sparkles,
  Trash2,
  Users,
} from 'lucide-react';
import type { AdminStateSnapshot, QuizPhase, QuizQuestion } from '../types';
import type { AppView } from './TopBar';

interface AdminPanelProps {
  state: AdminStateSnapshot;
  wsConnected: boolean;
  onStateChange: (next: AdminStateSnapshot) => void;
  onNavigate: (view: AppView) => void;
}

const PHASE_LABELS: Record<QuizPhase, string> = {
  setup: 'Prêt à démarrer',
  registration_open: 'Inscriptions ouvertes',
  registration_closed: 'Inscriptions fermées',
  quiz_live: 'Quiz en cours',
  finished: 'Session clôturée',
};

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

export function AdminPanel({
  state,
  wsConnected,
  onStateChange,
  onNavigate,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<'players' | 'questions' | 'activity'>('players');
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [playerSearch, setPlayerSearch] = useState('');
  const [confirmReset, setConfirmReset] = useState(false);

  const publicOrigin = state.config.publicBaseUrl || window.location.origin;
  const quizShareUrl = `${publicOrigin}/?view=quiz`;
  const podiumShareUrl = `${publicOrigin}/?view=podium`;

  const channelNameById = (id: string) => {
    const ch = state.channels.find((c) => c.id === id);
    return ch ? `#${ch.name}` : 'Non défini';
  };
  const roleNameById = (id: string) => {
    if (!id) return 'Aucun';
    const r = state.roles.find((role) => role.id === id);
    return r ? `@${r.name}` : 'Non défini';
  };

  const copyText = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const runAction = async (
    actionKey: string,
    url: string,
    options: RequestInit = {},
    successMsg?: string
  ) => {
    setFeedback(null);
    setBusyAction(actionKey);
    try {
      const res = await fetch(url, {
        headers: { 'Content-Type': 'application/json' },
        ...options,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Action impossible.');
      }
      onStateChange(data);
      if (successMsg) setFeedback({ kind: 'success', text: successMsg });
      return data;
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Une erreur est survenue.',
      });
      return null;
    } finally {
      setBusyAction(null);
    }
  };

  const handleOpenRegistration = () =>
    runAction(
      'open',
      '/api/quiz/open-registration',
      { method: 'POST' },
      'Message d’inscription envoyé sur Discord avec le bouton interactif.'
    );

  const handleCloseRegistration = () =>
    runAction(
      'close',
      '/api/quiz/close-registration',
      { method: 'POST' },
      'Le bouton Discord est désormais verrouillé. Les inscriptions sont fermées.'
    );

  const handleLaunchQuiz = () =>
    runAction(
      'launch',
      '/api/quiz/launch',
      { method: 'POST' },
      'Quiz lancé : rôles attribués, règles et lien publiés, codes uniques envoyés en MP.'
    );

  const handleFinishQuiz = async () => {
    const res = await runAction(
      'finish',
      '/api/quiz/finish',
      { method: 'POST' },
      'Quiz clôturé et lien vers le podium animé envoyé dans le salon Discord.'
    );
    if (res) setActiveTab('players');
  };

  const handleGenerateQuestions = async () => {
    const res = await runAction(
      'generate',
      '/api/quiz/generate',
      {
        method: 'POST',
        body: JSON.stringify({
          questionCount: state.config.questionCount,
          themeFocus: state.config.themeFocus,
          newsDateLabel: state.config.newsDateLabel,
        }),
      },
      'QCM généré à partir de l’actualité de la veille.'
    );
    if (res) setActiveTab('questions');
  };

  const handleResendDm = (discordUserId: string) =>
    runAction(
      `dm_${discordUserId}`,
      '/api/quiz/resend-dm',
      { method: 'POST', body: JSON.stringify({ discordUserId }) },
      'Code renvoyé en message privé Discord.'
    );

  const handleRemovePlayer = (discordUserId: string) =>
    runAction(`rm_${discordUserId}`, `/api/quiz/players/${discordUserId}`, { method: 'DELETE' });

  const handleResetSession = async () => {
    await runAction(
      'reset',
      '/api/quiz/reset-session',
      { method: 'POST' },
      'Nouvelle session créée. Vos salons et le rôle sont conservés.'
    );
    setConfirmReset(false);
  };

  const handleUpdateQuestionField = (
    idx: number,
    updater: (q: QuizQuestion) => QuizQuestion
  ) => {
    const next = state.questions.map((q, i) => (i === idx ? updater(q) : q));
    onStateChange({ ...state, questions: next });
  };

  const handleSaveQuestions = (questions = state.questions) =>
    runAction(
      'saveQuestions',
      '/api/quiz/questions',
      { method: 'PUT', body: JSON.stringify({ questions }) },
      'Modifications du QCM enregistrées.'
    );

  const handleAddQuestion = () => {
    const newQ: QuizQuestion = {
      id: `q_manual_${Date.now()}`,
      category: 'Actualité',
      question: 'Nouvelle question sur l’actualité de la veille',
      options: ['Proposition A', 'Proposition B', 'Proposition C', 'Proposition D'],
      correctIndex: 0,
      explanation: 'Ajoutez une courte explication pour la correction.',
    };
    const next = [...state.questions, newQ];
    onStateChange({ ...state, questions: next });
    setActiveTab('questions');
  };

  const handleDeleteQuestion = (idx: number) => {
    const next = state.questions.filter((_, i) => i !== idx);
    handleSaveQuestions(next);
  };

  const dmSentCount = state.players.filter((p) => p.dmStatus === 'sent').length;
  const submittedCount = state.players.filter((p) => p.hasSubmitted).length;

  const filteredPlayers = state.players.filter((p) => {
    const q = playerSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      p.displayName.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q) ||
      (p.code?.toLowerCase().includes(q) ?? false)
    );
  });

  const sortedPlayers = [...filteredPlayers].sort((a, b) => {
    if (a.hasSubmitted !== b.hasSubmitted) return a.hasSubmitted ? -1 : 1;
    if (b.score !== a.score) return b.score - a.score;
    return a.registeredAt.localeCompare(b.registeredAt);
  });

  const step1Done =
    state.phase === 'registration_open' ||
    state.phase === 'registration_closed' ||
    state.phase === 'quiz_live' ||
    state.phase === 'finished';
  const step2Done =
    state.phase === 'registration_closed' ||
    state.phase === 'quiz_live' ||
    state.phase === 'finished';
  const step3Done = state.phase === 'quiz_live' || state.phase === 'finished';
  const step4Done = state.phase === 'finished';

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-8 animate-fade-up">
      {/* Header Row */}
      <section className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-slate-200 pb-6">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-medium text-slate-800">{PHASE_LABELS[state.phase]}</span>
            <span aria-hidden="true">·</span>
            <span>{state.config.newsDateLabel}</span>
            <span aria-hidden="true">·</span>
            <span className={state.bot.connected ? 'text-emerald-700 font-medium' : 'text-amber-700 font-medium'}>
              {state.bot.connected
                ? `Bot ${state.bot.botTag ?? 'connecté'}`
                : 'Bot Discord non connecté'}
            </span>
            {wsConnected && (
              <>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1.5 text-slate-600">
                  <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                  Direct
                </span>
              </>
            )}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
            {state.config.sessionTitle}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('setup')}
            className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap"
          >
            Modifier la configuration
          </button>

          {!confirmReset ? (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Nouvelle session
            </button>
          ) : (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={busyAction === 'reset'}
                onClick={handleResetSession}
                className="cursor-pointer rounded-lg bg-red-600 px-3 py-2 text-xs font-semibold text-white hover:bg-red-700 whitespace-nowrap"
              >
                Confirmer
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="cursor-pointer rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                Annuler
              </button>
            </div>
          )}
        </div>
      </section>

      {feedback && (
        <div
          role="status"
          className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm ${
            feedback.kind === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-900'
          }`}
        >
          {feedback.kind === 'success' ? (
            <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
          ) : (
            <AlertCircle className="h-5 w-5 shrink-0 text-red-600 mt-0.5" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {/* 4-Step Live Control Workflow */}
      <section aria-label="Déroulement du quiz" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Étape 1 */}
        <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Étape 1</span>
              <span className={step1Done ? 'text-emerald-700 font-medium' : ''}>
                {step1Done ? 'Effectuée' : channelNameById(state.config.registrationChannelId)}
              </span>
            </div>
            <h2 className="text-base font-semibold text-slate-900">Inscriptions</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Publie l’annonce avec bouton interactif dans{' '}
              <span className="font-mono text-slate-800">
                {channelNameById(state.config.registrationChannelId)}
              </span>
              .
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction !== null || !state.bot.connected || state.phase === 'quiz_live' || state.phase === 'finished'}
            onClick={handleOpenRegistration}
            className="cursor-pointer inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap"
          >
            {busyAction === 'open' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Users className="h-3.5 w-3.5" />
            )}
            Lancer les inscriptions
          </button>
        </article>

        {/* Étape 2 */}
        <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Étape 2</span>
              <span className={step2Done ? 'text-emerald-700 font-medium' : ''}>
                {step2Done ? 'Effectuée' : 'En attente'}
              </span>
            </div>
            <h2 className="text-base font-semibold text-slate-900">Clôture des inscriptions</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Désactive le bouton Discord afin qu’aucun nouveau membre ne puisse s’inscrire.
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction !== null || state.phase !== 'registration_open'}
            onClick={handleCloseRegistration}
            className="cursor-pointer inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            {busyAction === 'close' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Lock className="h-3.5 w-3.5" />
            )}
            Fermer les inscriptions
          </button>
        </article>

        {/* Étape 3 */}
        <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Étape 3</span>
              <span className={step3Done ? 'text-emerald-700 font-medium' : ''}>
                {step3Done ? 'Quiz ouvert' : roleNameById(state.config.participantRoleId)}
              </span>
            </div>
            <h2 className="text-base font-semibold text-slate-900">Lancement du quiz</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Attribue le rôle, publie les règles et le lien, et envoie un code unique en MP.
            </p>
          </div>
          <button
            type="button"
            disabled={
              busyAction !== null ||
              !state.bot.connected ||
              state.questions.length === 0 ||
              state.players.length === 0 ||
              state.phase === 'finished'
            }
            onClick={handleLaunchQuiz}
            className="cursor-pointer inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            {busyAction === 'launch' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Play className="h-3.5 w-3.5" />
            )}
            Lancer le quiz
          </button>
        </article>

        {/* Étape 4 */}
        <article className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 space-y-4">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs text-slate-500">
              <span>Étape 4</span>
              <span className={step4Done ? 'text-emerald-700 font-medium' : ''}>
                {step4Done ? 'Podium publié' : channelNameById(state.config.podiumChannelId)}
              </span>
            </div>
            <h2 className="text-base font-semibold text-slate-900">Fin du quiz & Podium</h2>
            <p className="text-xs text-slate-600 leading-relaxed">
              Clôture la session et publie le lien du podium animé dans{' '}
              <span className="font-mono text-slate-800">
                {channelNameById(state.config.podiumChannelId)}
              </span>
              .
            </p>
          </div>
          <button
            type="button"
            disabled={busyAction !== null || state.phase === 'setup'}
            onClick={handleFinishQuiz}
            className="cursor-pointer inline-flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-3.5 py-2.5 text-xs font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap"
          >
            {busyAction === 'finish' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Flag className="h-3.5 w-3.5" />
            )}
            Fin du quiz
          </button>
        </article>
      </section>

      {/* Metrics + Quick Share Links Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4 border-y border-slate-200 py-5">
        <div>
          <p className="text-xs text-slate-500">Joueurs inscrits</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {state.players.length}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Codes envoyés en MP</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {dmSentCount}/{state.players.length}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Participations soumises</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {submittedCount}/{state.players.length}
          </p>
        </div>
        <div>
          <p className="text-xs text-slate-500">Questions QCM prêtes</p>
          <p className="mt-1 font-mono text-2xl font-semibold tabular-nums text-slate-900">
            {state.questions.length}
          </p>
        </div>
      </section>

      {/* Direct Links Bar */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white px-5 py-3.5">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-500">Page Quiz :</span>
            <button
              type="button"
              onClick={() => onNavigate('quiz')}
              className="cursor-pointer font-mono text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              /?view=quiz <ExternalLink className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => copyText('quizUrl', quizShareUrl)}
              className="cursor-pointer text-slate-500 hover:text-slate-900"
              aria-label="Copier le lien du quiz"
            >
              {copiedKey === 'quizUrl' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-500">Page Podium :</span>
            <button
              type="button"
              onClick={() => onNavigate('podium')}
              className="cursor-pointer font-mono text-blue-700 hover:underline inline-flex items-center gap-1"
            >
              /?view=podium <ExternalLink className="h-3 w-3" />
            </button>
            <button
              type="button"
              onClick={() => copyText('podiumUrl', podiumShareUrl)}
              className="cursor-pointer text-slate-500 hover:text-slate-900"
              aria-label="Copier le lien du podium"
            >
              {copiedKey === 'podiumUrl' ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        <button
          type="button"
          disabled={busyAction === 'generate'}
          onClick={handleGenerateQuestions}
          className="cursor-pointer inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0"
        >
          {busyAction === 'generate' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Sparkles className="h-3.5 w-3.5" />
          )}
          {state.questions.length > 0
            ? 'Régénérer le QCM (IA)'
            : 'Générer le QCM de la veille (IA)'}
        </button>
      </section>

      {/* Segmented Workspace Tabs */}
      <section className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div
            role="tablist"
            aria-label="Sections de la régie"
            className="inline-flex items-center gap-1 rounded-lg bg-slate-200/70 p-1"
          >
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'players'}
              onClick={() => setActiveTab('players')}
              className={`cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'players'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Joueurs ({state.players.length})
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'questions'}
              onClick={() => setActiveTab('questions')}
              className={`cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'questions'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Questions IA ({state.questions.length})
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={activeTab === 'activity'}
              onClick={() => setActiveTab('activity')}
              className={`cursor-pointer rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                activeTab === 'activity'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Journal ({state.activity.length})
            </button>
          </div>

          {activeTab === 'players' && state.players.length > 0 && (
            <input
              type="search"
              value={playerSearch}
              onChange={(e) => setPlayerSearch(e.target.value)}
              placeholder="Rechercher un joueur ou code..."
              className="w-full sm:w-64 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          )}
        </div>

        {/* TAB 1: PLAYERS */}
        {activeTab === 'players' && (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
            {state.players.length === 0 ? (
              <div className="px-6 py-14 text-center space-y-3">
                <p className="text-base font-semibold text-slate-900">
                  Aucun joueur inscrit pour le moment
                </p>
                <p className="mx-auto max-w-md text-sm text-slate-600">
                  Cliquez sur « Lancer les inscriptions » pour envoyer le message interactif dans
                  votre salon Discord. Les membres apparaîtront ici en direct dès qu’ils cliquent
                  sur le bouton.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                    <tr>
                      <th className="px-4 py-3">Joueur</th>
                      <th className="px-4 py-3">Code unique</th>
                      <th className="px-4 py-3">MP Discord</th>
                      <th className="px-4 py-3">Rôle</th>
                      <th className="px-4 py-3 text-right">Score</th>
                      <th className="px-4 py-3 text-right">Temps</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sortedPlayers.map((p) => (
                      <tr key={p.discordUserId} className="hover:bg-slate-50/70 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {p.avatarUrl ? (
                              <img
                                src={p.avatarUrl}
                                alt={p.displayName}
                                referrerPolicy="no-referrer"
                                className="h-8 w-8 rounded-full object-cover bg-slate-200 shrink-0"
                              />
                            ) : (
                              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700 shrink-0">
                                {p.displayName.slice(0, 1).toUpperCase()}
                              </div>
                            )}
                            <div className="min-w-0">
                              <p className="font-medium text-slate-900 truncate">{p.displayName}</p>
                              <p className="text-xs text-slate-500 truncate">@{p.username}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs tabular-nums">
                          {p.code ? (
                            <div className="inline-flex items-center gap-1.5">
                              <span className="font-semibold text-slate-900">{p.code}</span>
                              <button
                                type="button"
                                onClick={() => copyText(`code_${p.discordUserId}`, p.code!)}
                                className="cursor-pointer text-slate-400 hover:text-slate-900"
                                aria-label="Copier le code"
                              >
                                {copiedKey === `code_${p.discordUserId}` ? (
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                ) : (
                                  <Copy className="h-3.5 w-3.5" />
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-slate-400">Au lancement</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {p.dmStatus === 'sent' ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                              <MailCheck className="h-3.5 w-3.5" />
                              Envoyé
                            </span>
                          ) : p.dmStatus === 'failed' ? (
                            <span
                              className="text-red-700 font-medium"
                              title={p.dmError || 'MP fermés'}
                            >
                              Échec (MP fermés)
                            </span>
                          ) : (
                            <span className="text-slate-500">En attente</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {p.roleStatus === 'assigned' ? (
                            <span className="text-emerald-700 font-medium">Attribué</span>
                          ) : p.roleStatus === 'failed' ? (
                            <span
                              className="text-red-700 font-medium"
                              title={p.roleError || 'Permission insuffisante'}
                            >
                              Échec
                            </span>
                          ) : (
                            <span className="text-slate-500">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                          {p.hasSubmitted ? (
                            <span className="font-semibold text-slate-900">
                              {p.score} pts · {p.correctCount}/{p.totalQuestions}
                            </span>
                          ) : p.hasStarted ? (
                            <span className="text-blue-700 font-sans">En cours</span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-600">
                          {p.hasSubmitted ? formatDuration(p.durationSeconds) : '—'}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            {p.code && (
                              <button
                                type="button"
                                disabled={busyAction === `dm_${p.discordUserId}`}
                                onClick={() => handleResendDm(p.discordUserId)}
                                title="Renvoyer le code en MP"
                                className="cursor-pointer rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                              >
                                <Send className="h-3.5 w-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busyAction === `rm_${p.discordUserId}`}
                              onClick={() => handleRemovePlayer(p.discordUserId)}
                              title="Retirer ce joueur"
                              className="cursor-pointer rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: AI QUESTIONS */}
        {activeTab === 'questions' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-slate-600">
                Vérifiez ou ajustez les questions générées avant de cliquer sur « Lancer le quiz ».
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddQuestion}
                  className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Ajouter
                </button>
                {state.questions.length > 0 && (
                  <button
                    type="button"
                    disabled={busyAction === 'saveQuestions'}
                    onClick={() => handleSaveQuestions()}
                    className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                  >
                    {busyAction === 'saveQuestions' && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    Enregistrer les modifications
                  </button>
                )}
              </div>
            </div>

            {state.questions.length === 0 ? (
              <div className="rounded-xl border border-slate-200 bg-white px-6 py-14 text-center space-y-4">
                <p className="text-base font-semibold text-slate-900">
                  Aucune question n’a encore été générée
                </p>
                <p className="mx-auto max-w-md text-sm text-slate-600">
                  L’IA recherche les faits d’actualité réels de la veille ({state.config.newsDateLabel})
                  pour rédiger un QCM complet avec explications et sources vérifiées.
                </p>
                <button
                  type="button"
                  disabled={busyAction === 'generate'}
                  onClick={handleGenerateQuestions}
                  className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {busyAction === 'generate' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  Générer {state.config.questionCount} questions d’actualité
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {state.questions.map((q, idx) => (
                  <article
                    key={q.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 space-y-4"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                        <span className="font-mono font-semibold text-slate-900">
                          Question {idx + 1}
                        </span>
                        <span aria-hidden="true">·</span>
                        <input
                          type="text"
                          value={q.category}
                          onChange={(e) =>
                            handleUpdateQuestionField(idx, (prev) => ({
                              ...prev,
                              category: e.target.value,
                            }))
                          }
                          aria-label="Catégorie"
                          className="w-32 rounded border border-slate-200 px-2 py-0.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteQuestion(idx)}
                        className="cursor-pointer rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                        aria-label="Supprimer cette question"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <textarea
                      rows={2}
                      value={q.question}
                      onChange={(e) =>
                        handleUpdateQuestionField(idx, (prev) => ({
                          ...prev,
                          question: e.target.value,
                        }))
                      }
                      aria-label={`Intitulé de la question ${idx + 1}`}
                      className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
                    />

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {q.options.map((opt, optIdx) => {
                        const isCorrect = q.correctIndex === optIdx;
                        return (
                          <div key={optIdx} className="flex items-center gap-2">
                            <input
                              type="radio"
                              name={`correct_${q.id}`}
                              checked={isCorrect}
                              onChange={() =>
                                handleUpdateQuestionField(idx, (prev) => ({
                                  ...prev,
                                  correctIndex: optIdx,
                                }))
                              }
                              aria-label={`Marquer le choix ${optIdx + 1} comme bonne réponse`}
                              className="h-4 w-4 accent-emerald-600 shrink-0 cursor-pointer"
                            />
                            <input
                              type="text"
                              value={opt}
                              onChange={(e) =>
                                handleUpdateQuestionField(idx, (prev) => {
                                  const nextOpts = [...prev.options] as [
                                    string,
                                    string,
                                    string,
                                    string,
                                  ];
                                  nextOpts[optIdx] = e.target.value;
                                  return { ...prev, options: nextOpts };
                                })
                              }
                              className={`w-full rounded-lg border px-3 py-1.5 text-sm focus:outline-none ${
                                isCorrect
                                  ? 'border-emerald-300 bg-emerald-50/60 text-emerald-950 font-medium'
                                  : 'border-slate-200 bg-white text-slate-800 focus:border-blue-600'
                              }`}
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 pt-1">
                      <input
                        type="text"
                        value={q.explanation}
                        onChange={(e) =>
                          handleUpdateQuestionField(idx, (prev) => ({
                            ...prev,
                            explanation: e.target.value,
                          }))
                        }
                        placeholder="Explication affichée après validation"
                        className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 focus:border-blue-600 focus:bg-white focus:outline-none"
                      />
                      {q.sourceUrl && (
                        <a
                          href={q.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline whitespace-nowrap shrink-0"
                        >
                          {q.sourceTitle || 'Source'} <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </article>
                ))}

                {state.sources.length > 0 && (
                  <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-2.5">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Sources consultées par l’IA
                    </h3>
                    <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
                      {state.sources.map((src) => (
                        <a
                          key={src.url}
                          href={src.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-blue-700 hover:underline"
                        >
                          {src.title} <ExternalLink className="h-3 w-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: ACTIVITY LOG */}
        {activeTab === 'activity' && (
          <div className="rounded-xl border border-slate-200 bg-white divide-y divide-slate-100">
            {state.activity.length === 0 ? (
              <div className="px-6 py-12 text-center text-sm text-slate-500">
                Les actions Discord et IA apparaîtront ici en direct.
              </div>
            ) : (
              state.activity.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-start justify-between gap-4 px-5 py-3 text-sm"
                >
                  <span
                    className={
                      entry.kind === 'error'
                        ? 'text-red-700 font-medium'
                        : entry.kind === 'warning'
                          ? 'text-amber-800'
                          : entry.kind === 'success'
                            ? 'text-slate-900 font-medium'
                            : 'text-slate-700'
                    }
                  >
                    {entry.message}
                  </span>
                  <span className="font-mono text-xs tabular-nums text-slate-400 shrink-0">
                    {formatTime(entry.timestamp)}
                  </span>
                </div>
              ))
            )}
          </div>
        )}
      </section>
    </main>
  );
}
