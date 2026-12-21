import { useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Unplug,
} from 'lucide-react';
import type { AdminStateSnapshot } from '../types';

const STUDIO_BANNER_SRC = `${import.meta.env.BASE_URL}src/assets/images/briefly_studio_banner_1797872794786.jpg`;

interface SetupPanelProps {
  state: AdminStateSnapshot;
  onStateChange: (next: AdminStateSnapshot) => void;
  onComplete: () => void;
}

export function SetupPanel({ state, onStateChange, onComplete }: SetupPanelProps) {
  const [discordToken, setDiscordToken] = useState('');
  const [showDiscordToken, setShowDiscordToken] = useState(false);
  const [aiApiKey, setAiApiKey] = useState('');
  const [showAiKey, setShowAiKey] = useState(false);

  const [guildId, setGuildId] = useState(state.config.guildId);
  const [registrationChannelId, setRegistrationChannelId] = useState(
    state.config.registrationChannelId
  );
  const [rulesChannelId, setRulesChannelId] = useState(state.config.rulesChannelId);
  const [quizLinkChannelId, setQuizLinkChannelId] = useState(state.config.quizLinkChannelId);
  const [podiumChannelId, setPodiumChannelId] = useState(state.config.podiumChannelId);
  const [participantRoleId, setParticipantRoleId] = useState(state.config.participantRoleId);
  const [publicBaseUrl, setPublicBaseUrl] = useState(
    state.config.publicBaseUrl || window.location.origin
  );

  const [sessionTitle, setSessionTitle] = useState(state.config.sessionTitle);
  const [newsDateLabel, setNewsDateLabel] = useState(state.config.newsDateLabel);
  const [themeFocus, setThemeFocus] = useState(state.config.themeFocus);
  const [questionCount, setQuestionCount] = useState(state.config.questionCount);
  const [secondsPerQuestion, setSecondsPerQuestion] = useState(state.config.secondsPerQuestion);
  const [rulesText, setRulesText] = useState(state.config.rulesText);

  const [connecting, setConnecting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(
    null
  );

  // Sync server config when guild/channels update remotely
  useEffect(() => {
    setGuildId(state.config.guildId);
    setRegistrationChannelId(state.config.registrationChannelId);
    setRulesChannelId(state.config.rulesChannelId);
    setQuizLinkChannelId(state.config.quizLinkChannelId);
    setPodiumChannelId(state.config.podiumChannelId);
    setParticipantRoleId(state.config.participantRoleId);
    if (state.config.publicBaseUrl) {
      setPublicBaseUrl(state.config.publicBaseUrl);
    }
    setSessionTitle(state.config.sessionTitle);
    setNewsDateLabel(state.config.newsDateLabel);
    setThemeFocus(state.config.themeFocus);
    setQuestionCount(state.config.questionCount);
    setSecondsPerQuestion(state.config.secondsPerQuestion);
    setRulesText(state.config.rulesText);
  }, [
    state.config.guildId,
    state.config.registrationChannelId,
    state.config.rulesChannelId,
    state.config.quizLinkChannelId,
    state.config.podiumChannelId,
    state.config.participantRoleId,
    state.config.publicBaseUrl,
    state.config.sessionTitle,
    state.config.newsDateLabel,
    state.config.themeFocus,
    state.config.questionCount,
    state.config.secondsPerQuestion,
    state.config.rulesText,
  ]);

  const handleConnect = async (useExisting = false) => {
    setFeedback(null);
    setConnecting(true);
    try {
      const res = await fetch('/api/config/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          discordToken: discordToken.trim() || undefined,
          aiApiKey: aiApiKey.trim() || undefined,
          useExistingDiscordToken: useExisting,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.state) onStateChange(data.state);
        throw new Error(data.error || 'Connexion impossible.');
      }
      onStateChange(data);
      setDiscordToken('');
      setAiApiKey('');
      setFeedback({
        kind: 'success',
        text: data.bot.connected
          ? `Bot connecté (${data.bot.botTag}). Choisissez maintenant le serveur, les salons et le rôle.`
          : 'Clé API IA mise à jour côté serveur.',
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erreur lors de la connexion.',
      });
    } finally {
      setConnecting(false);
    }
  };

  const handleClearCustomAiKey = async () => {
    setFeedback(null);
    const res = await fetch('/api/config/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clearCustomAiKey: true }),
    });
    const data = await res.json();
    if (res.ok) {
      onStateChange(data);
      setFeedback({ kind: 'success', text: 'Clé IA personnalisée retirée.' });
    }
  };

  const handleDisconnectBot = async () => {
    const res = await fetch('/api/config/disconnect-bot', { method: 'POST' });
    if (res.ok) {
      onStateChange(await res.json());
      setFeedback({ kind: 'success', text: 'Bot Discord déconnecté.' });
    }
  };

  const handleGuildChange = async (newGuildId: string) => {
    setGuildId(newGuildId);
    setRegistrationChannelId('');
    setRulesChannelId('');
    setQuizLinkChannelId('');
    setPodiumChannelId('');
    setParticipantRoleId('');
    if (!newGuildId) return;
    setRefreshing(true);
    try {
      const res = await fetch('/api/discord/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId: newGuildId }),
      });
      const data = await res.json();
      if (res.ok) {
        onStateChange(data);
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleRefreshDiscord = async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/discord/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guildId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Rafraîchissement impossible.');
      onStateChange(data);
      setFeedback({ kind: 'success', text: 'Liste des salons et rôles Discord actualisée.' });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erreur Discord.',
      });
    } finally {
      setRefreshing(false);
    }
  };

  const handleSaveAndProceed = async () => {
    setFeedback(null);
    setSaving(true);
    try {
      const res = await fetch('/api/config/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          guildId,
          registrationChannelId,
          rulesChannelId,
          quizLinkChannelId,
          podiumChannelId,
          participantRoleId,
          publicBaseUrl: publicBaseUrl.trim() || window.location.origin,
          questionCount: Number(questionCount),
          secondsPerQuestion: Number(secondsPerQuestion),
          sessionTitle: sessionTitle.trim(),
          newsDateLabel: newsDateLabel.trim(),
          themeFocus: themeFocus.trim(),
          rulesText: rulesText.trim(),
          completeSetup: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Impossible de sauvegarder la configuration.');
      onStateChange(data);
      onComplete();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Erreur de sauvegarde.',
      });
    } finally {
      setSaving(false);
    }
  };

  const groupedChannels = state.channels;
  const aiStatusLabel =
    state.bot.aiKeySource === 'custom'
      ? 'Clé IA personnalisée active'
      : state.bot.aiKeySource === 'env'
        ? 'Clé Gemini serveur active'
        : 'Aucune clé IA configurée';

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-8 animate-fade-up">
      {/* Studio Editorial Header Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-900">
        <img
          src={STUDIO_BANNER_SRC}
          alt="Plateau télévisé d’actualité Briefly ANIMATION"
          referrerPolicy="no-referrer"
          className="h-56 w-full object-cover object-center sm:h-64 opacity-80"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-slate-950/90 via-slate-900/75 to-slate-900/25"
        />
        <div className="absolute inset-0 flex flex-col justify-center px-6 sm:px-10 max-w-2xl">
          <p className="text-xs font-medium text-blue-200 mb-2">
            Configuration initiale · Régie Discord & IA
          </p>
          <h1
            className="text-2xl sm:text-4xl font-bold tracking-tight text-white"
            style={{ textWrap: 'balance' }}
          >
            Préparez votre quiz d’actualité en direct
          </h1>
          <p className="mt-3 text-sm sm:text-base text-slate-200 leading-relaxed max-w-xl">
            Connectez votre bot Discord, sélectionnez les salons de chaque étape et le rôle
            participant, puis pilotez tout l’événement depuis la régie.
          </p>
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

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
        {/* Column 1: Discord Bot + AI API Key */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                01. Connexion du bot et clé IA
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Les identifiants restent en mémoire serveur et ne sont jamais renvoyés au navigateur.
              </p>
            </div>
            <div className="text-right shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 text-xs font-medium ${
                  state.bot.connected ? 'text-emerald-700' : 'text-slate-500'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${
                    state.bot.connected ? 'bg-emerald-600' : 'bg-slate-300'
                  }`}
                />
                {state.bot.connected ? 'Bot connecté' : 'Hors ligne'}
              </span>
            </div>
          </div>

          {/* Discord Bot Token */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="discord-token"
                className="text-sm font-medium text-slate-900"
              >
                Token du bot Discord
              </label>
              {state.bot.connected && state.bot.botTag && (
                <span className="text-xs font-mono text-emerald-700">{state.bot.botTag}</span>
              )}
            </div>
            <div className="relative">
              <input
                id="discord-token"
                type={showDiscordToken ? 'text' : 'password'}
                value={discordToken}
                onChange={(e) => setDiscordToken(e.target.value)}
                placeholder={
                  state.bot.connected
                    ? 'Bot connecté — saisissez un nouveau token pour changer'
                    : 'Collez ici le token depuis le Discord Developer Portal'
                }
                autoComplete="off"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              <button
                type="button"
                aria-label={showDiscordToken ? 'Masquer le token' : 'Afficher le token'}
                onClick={() => setShowDiscordToken((v) => !v)}
                className="cursor-pointer absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-500 hover:text-slate-900"
              >
                {showDiscordToken ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {state.bot.lastError && !state.bot.connected && (
              <p className="text-xs text-red-700">{state.bot.lastError}</p>
            )}
          </div>

          {/* Optional AI API Key */}
          <div className="space-y-2 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="ai-key" className="text-sm font-medium text-slate-900">
                Clé API IA (Gemini)
              </label>
              <span
                className={`text-xs font-medium ${
                  state.bot.aiKeySource === 'none' ? 'text-amber-700' : 'text-emerald-700'
                }`}
              >
                {aiStatusLabel}
              </span>
            </div>
            <div className="relative">
              <input
                id="ai-key"
                type={showAiKey ? 'text' : 'password'}
                value={aiApiKey}
                onChange={(e) => setAiApiKey(e.target.value)}
                placeholder={
                  state.bot.hasServerGeminiKey && !state.bot.usingCustomAiKey
                    ? 'Optionnel : laissez vide pour utiliser la clé serveur active'
                    : 'Collez votre clé API Gemini pour générer les QCM d’actualité'
                }
                autoComplete="off"
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 pr-11 text-sm font-mono text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
              />
              <button
                type="button"
                aria-label={showAiKey ? 'Masquer la clé API' : 'Afficher la clé API'}
                onClick={() => setShowAiKey((v) => !v)}
                className="cursor-pointer absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-1.5 text-slate-500 hover:text-slate-900"
              >
                {showAiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {state.bot.usingCustomAiKey && (
              <button
                type="button"
                onClick={handleClearCustomAiKey}
                className="cursor-pointer text-xs font-medium text-slate-600 underline hover:text-slate-900"
              >
                Utiliser la clé serveur par défaut à la place
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              disabled={connecting || (!discordToken.trim() && !aiApiKey.trim() && !state.bot.hasServerDiscordToken)}
              onClick={() => handleConnect(!discordToken.trim() && state.bot.hasServerDiscordToken)}
              className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              {connecting
                ? 'Connexion en cours...'
                : discordToken.trim()
                  ? 'Connecter le bot'
                  : aiApiKey.trim()
                    ? 'Enregistrer la clé IA'
                    : 'Reconnecter le bot'}
            </button>

            {state.bot.connected && (
              <button
                type="button"
                onClick={handleDisconnectBot}
                className="cursor-pointer inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Unplug className="h-4 w-4" />
                Déconnecter
              </button>
            )}
          </div>

          {/* Required permissions checklist */}
          <div className="border-t border-slate-100 pt-5 space-y-2 text-xs text-slate-600 leading-relaxed">
            <p className="font-semibold text-slate-900">
              Prérequis Discord pour un fonctionnement complet
            </p>
            <p>
              Invitez le bot avec les permissions <span className="font-medium text-slate-800">Envoyer des messages</span>,{' '}
              <span className="font-medium text-slate-800">Intégrer des liens</span>,{' '}
              <span className="font-medium text-slate-800">Gérer les rôles</span> et{' '}
              <span className="font-medium text-slate-800">Lire l’historique des messages</span>.
            </p>
            <p>
              Placez le rôle du bot <span className="font-medium text-slate-800">au-dessus</span> du rôle
              attribué aux joueurs dans la hiérarchie de votre serveur. Aucune intention privilégiée
              supplémentaire n’est requise.
            </p>
          </div>
        </section>

        {/* Column 2: Discord Server, Channels & Role Selection */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                02. Serveur, salons et rôle
              </h2>
              <p className="mt-1 text-sm text-slate-600">
                Associez chaque étape du quiz au salon Discord correspondant.
              </p>
            </div>
            {state.bot.connected && (
              <button
                type="button"
                disabled={refreshing}
                onClick={handleRefreshDiscord}
                className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                Actualiser
              </button>
            )}
          </div>

          {!state.bot.connected ? (
            <div className="rounded-lg bg-slate-50 px-4 py-5 text-sm text-slate-600">
              Connectez votre bot Discord dans la colonne de gauche pour charger automatiquement la
              liste de vos serveurs, salons textuels et rôles.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="guild-select" className="text-sm font-medium text-slate-900">
                  Serveur Discord
                </label>
                <select
                  id="guild-select"
                  value={guildId}
                  onChange={(e) => handleGuildChange(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  <option value="">Sélectionnez un serveur...</option>
                  {state.guilds.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.memberCount} membres)
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor="ch-reg" className="text-sm font-medium text-slate-900">
                    Salon des inscriptions (Étapes 1 & 2)
                  </label>
                  <select
                    id="ch-reg"
                    value={registrationChannelId}
                    onChange={(e) => setRegistrationChannelId(e.target.value)}
                    disabled={groupedChannels.length === 0}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="">Choisir un salon...</option>
                    {groupedChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name} {c.parentName ? `(${c.parentName})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ch-rules" className="text-sm font-medium text-slate-900">
                    Salon des règles (Étape 3)
                  </label>
                  <select
                    id="ch-rules"
                    value={rulesChannelId}
                    onChange={(e) => setRulesChannelId(e.target.value)}
                    disabled={groupedChannels.length === 0}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="">Choisir un salon...</option>
                    {groupedChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name} {c.parentName ? `(${c.parentName})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ch-link" className="text-sm font-medium text-slate-900">
                    Salon du lien du quiz (Étape 3)
                  </label>
                  <select
                    id="ch-link"
                    value={quizLinkChannelId}
                    onChange={(e) => setQuizLinkChannelId(e.target.value)}
                    disabled={groupedChannels.length === 0}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="">Choisir un salon...</option>
                    {groupedChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name} {c.parentName ? `(${c.parentName})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="ch-podium" className="text-sm font-medium text-slate-900">
                    Salon du podium (Étape 4)
                  </label>
                  <select
                    id="ch-podium"
                    value={podiumChannelId}
                    onChange={(e) => setPodiumChannelId(e.target.value)}
                    disabled={groupedChannels.length === 0}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  >
                    <option value="">Choisir un salon...</option>
                    {groupedChannels.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.name} {c.parentName ? `(${c.parentName})` : ''}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="role-select" className="text-sm font-medium text-slate-900">
                  Rôle attribué aux joueurs inscrits (Étape 3)
                </label>
                <select
                  id="role-select"
                  value={participantRoleId}
                  onChange={(e) => setParticipantRoleId(e.target.value)}
                  disabled={state.roles.length === 0}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 disabled:bg-slate-50 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                >
                  <option value="">Aucun rôle (optionnel)</option>
                  {state.roles.map((r) => (
                    <option key={r.id} value={r.id} disabled={r.managed}>
                      @{r.name} {r.managed ? '(géré par une intégration)' : ''}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          <div className="space-y-1.5 border-t border-slate-100 pt-4">
            <label htmlFor="public-url" className="text-sm font-medium text-slate-900">
              URL publique du site (utilisée dans les liens Discord)
            </label>
            <input
              id="public-url"
              type="url"
              value={publicBaseUrl}
              onChange={(e) => setPublicBaseUrl(e.target.value)}
              placeholder="https://votre-domaine.app"
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
        </section>
      </div>

      {/* Section 3: Session Format & Rules */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
        <div className="border-b border-slate-100 pb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            03. Paramètres de la session et règles
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            Ces informations personnalisent les messages Discord et le prompt de génération IA.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1.5 md:col-span-2">
            <label htmlFor="session-title" className="text-sm font-medium text-slate-900">
              Titre du quiz
            </label>
            <input
              id="session-title"
              type="text"
              value={sessionTitle}
              onChange={(e) => setSessionTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="q-count" className="text-sm font-medium text-slate-900">
              Nombre de questions
            </label>
            <input
              id="q-count"
              type="number"
              min={3}
              max={20}
              value={questionCount}
              onChange={(e) => setQuestionCount(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="q-seconds" className="text-sm font-medium text-slate-900">
              Secondes par question
            </label>
            <input
              id="q-seconds"
              type="number"
              min={10}
              max={90}
              value={secondsPerQuestion}
              onChange={(e) => setSecondsPerQuestion(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-mono tabular-nums text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label htmlFor="news-date" className="text-sm font-medium text-slate-900">
              Date de l’actualité ciblée (par défaut : la veille)
            </label>
            <input
              id="news-date"
              type="text"
              value={newsDateLabel}
              onChange={(e) => setNewsDateLabel(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>

          <div className="space-y-1.5 md:col-span-2">
            <label htmlFor="theme-focus" className="text-sm font-medium text-slate-900">
              Thématiques prioritaires
            </label>
            <input
              id="theme-focus"
              type="text"
              value={themeFocus}
              onChange={(e) => setThemeFocus(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="rules-text" className="text-sm font-medium text-slate-900">
            Règles envoyées dans le salon dédié au lancement
          </label>
          <textarea
            id="rules-text"
            rows={4}
            value={rulesText}
            onChange={(e) => setRulesText(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm text-slate-900 leading-relaxed focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-100 pt-5">
          <p className="text-xs text-slate-500">
            Vous pourrez modifier ces réglages à tout moment depuis l’onglet Configuration.
          </p>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveAndProceed}
            className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
          >
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Enregistrer et ouvrir la Régie Admin
          </button>
        </div>
      </section>
    </main>
  );
}
