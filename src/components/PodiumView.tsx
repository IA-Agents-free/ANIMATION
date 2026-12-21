import { useCallback, useEffect, useRef, useState } from 'react';
import confetti from 'canvas-confetti';
import { Award, ExternalLink, Medal, RotateCw, Trophy } from 'lucide-react';
import type { LeaderboardEntry, PodiumPayload } from '../types';
import { useLiveChannel } from '../hooks/useLiveChannel';

const PODIUM_STAGE_SRC = `${import.meta.env.BASE_URL}src/assets/images/briefly_podium_stage_1797872796526.jpg`;

interface PodiumViewProps {
  onBackToAdmin: () => void;
  onOpenQuiz: () => void;
}

function formatDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '—';
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

function PlayerAvatar({
  entry,
  sizeClass,
  ringClass,
}: {
  entry: LeaderboardEntry;
  sizeClass: string;
  ringClass: string;
}) {
  if (entry.avatarUrl) {
    return (
      <img
        src={entry.avatarUrl}
        alt={entry.displayName}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover ring-2 ${ringClass} bg-slate-800`}
      />
    );
  }
  return (
    <div
      className={`${sizeClass} flex items-center justify-center rounded-full ring-2 ${ringClass} bg-slate-800 font-display font-bold text-white`}
    >
      {entry.displayName.slice(0, 1).toUpperCase()}
    </div>
  );
}

export function PodiumView({ onBackToAdmin, onOpenQuiz }: PodiumViewProps) {
  const [podium, setPodium] = useState<PodiumPayload | null>(null);
  const [animKey, setAnimKey] = useState(0);
  const confettiFiredRef = useRef(false);

  const fireConfetti = useCallback(() => {
    const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const colors = ['#EAB308', '#FDE047', '#E2E8F0', '#3B82F6'];
    confetti({
      particleCount: 70,
      spread: 68,
      origin: { y: 0.55, x: 0.5 },
      colors,
    });
    window.setTimeout(() => {
      confetti({
        particleCount: 40,
        angle: 60,
        spread: 50,
        origin: { x: 0.15, y: 0.6 },
        colors,
      });
      confetti({
        particleCount: 40,
        angle: 120,
        spread: 50,
        origin: { x: 0.85, y: 0.6 },
        colors,
      });
    }, 320);
  }, []);

  useEffect(() => {
    fetch('/api/podium')
      .then((r) => r.json())
      .then((d: PodiumPayload) => setPodium(d))
      .catch(() => undefined);
  }, []);

  const handleWsUpdate = useCallback((payload: PodiumPayload) => {
    setPodium(payload);
  }, []);

  const { connected } = useLiveChannel<PodiumPayload>({
    channel: 'podium',
    messageType: 'podium:state',
    onMessage: handleWsUpdate,
  });

  const ranked = (podium?.leaderboard ?? []).filter((e) => e.hasSubmitted);
  const first = ranked[0] ?? null;
  const second = ranked[1] ?? null;
  const third = ranked[2] ?? null;

  useEffect(() => {
    if (ranked.length > 0 && !confettiFiredRef.current) {
      confettiFiredRef.current = true;
      const timer = window.setTimeout(fireConfetti, 850);
      return () => window.clearTimeout(timer);
    }
  }, [ranked.length, fireConfetti]);

  const handleReplay = () => {
    setAnimKey((k) => k + 1);
    window.setTimeout(fireConfetti, 800);
  };

  return (
    <div className="min-h-screen bg-[#070B14] text-slate-100">
      {/* Stage Hero Section */}
      <section className="relative overflow-hidden border-b border-white/10">
        <img
          src={PODIUM_STAGE_SRC}
          alt="Scène officielle du podium Briefly ANIMATION"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-60"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-b from-[#070B14]/70 via-[#070B14]/65 to-[#070B14]"
        />

        <div className="relative mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 pt-6 pb-12 sm:pb-16">
          {/* Clean Top Bar inside stage */}
          <header className="flex items-center justify-between gap-4 pb-10">
            <button
              type="button"
              onClick={onBackToAdmin}
              className="cursor-pointer font-display text-lg font-bold tracking-tight text-white hover:text-blue-200 transition-colors whitespace-nowrap"
            >
              Briefly ANIMATION
            </button>

            <div className="flex items-center gap-3">
              {ranked.length > 0 && (
                <button
                  type="button"
                  onClick={handleReplay}
                  className="cursor-pointer inline-flex items-center gap-1.5 rounded-lg border border-white/20 bg-white/5 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/10 whitespace-nowrap"
                >
                  <RotateCw className="h-3.5 w-3.5" />
                  Rejouer l’animation
                </button>
              )}
              <button
                type="button"
                onClick={onOpenQuiz}
                className="cursor-pointer rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-blue-500 whitespace-nowrap"
              >
                Interface Quiz
              </button>
            </div>
          </header>

          {/* Title */}
          <div className="text-center max-w-2xl mx-auto space-y-2.5">
            <p className="text-xs font-medium text-amber-300 tracking-wide">
              {podium?.phase === 'finished' ? 'Classement officiel final' : 'Classement en direct'}
              {podium?.newsDateLabel ? ` · ${podium.newsDateLabel}` : ''}
              {connected ? ' · Direct' : ''}
            </p>
            <h1
              className="text-3xl sm:text-5xl font-bold tracking-tight text-white"
              style={{ textWrap: 'balance' }}
            >
              {podium?.sessionTitle || 'Podium Briefly ANIMATION'}
            </h1>
            {podium && (
              <p className="text-sm text-slate-300 tabular-nums">
                {podium.submittedCount} résultat{podium.submittedCount > 1 ? 's' : ''} validé
                {podium.submittedCount > 1 ? 's' : ''} sur {podium.totalPlayers} joueur
                {podium.totalPlayers > 1 ? 's' : ''}
              </p>
            )}
          </div>

          {/* Animated 3-Step Podium */}
          {ranked.length === 0 ? (
            <div className="mt-14 mx-auto max-w-md rounded-2xl border border-white/10 bg-white/5 backdrop-blur-sm px-6 py-12 text-center space-y-3">
              <Trophy className="mx-auto h-10 w-10 text-amber-400/80" />
              <p className="text-base font-semibold text-white">
                Le podium attend les premiers résultats
              </p>
              <p className="text-sm text-slate-300">
                Dès qu’un joueur termine le QCM, le classement s’anime automatiquement sur cette
                scène.
              </p>
            </div>
          ) : (
            <div
              key={animKey}
              className="mt-14 mx-auto max-w-3xl grid grid-cols-3 gap-3 sm:gap-6 items-end pt-10"
            >
              {/* 2nd Place */}
              <div className="flex flex-col items-center">
                {second ? (
                  <>
                    <div className="mb-3 flex flex-col items-center text-center animate-fade-up">
                      <PlayerAvatar
                        entry={second}
                        sizeClass="h-14 w-14 sm:h-16 sm:w-16"
                        ringClass="ring-slate-300"
                      />
                      <p className="mt-2.5 max-w-[140px] truncate text-sm sm:text-base font-semibold text-white">
                        {second.displayName}
                      </p>
                      <p className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-slate-200">
                        {second.score} pts
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {second.correctCount}/{second.totalQuestions} · {formatDuration(second.durationSeconds)}
                      </p>
                    </div>
                    <div className="animate-podium-second flex h-32 sm:h-40 w-full flex-col items-center justify-start rounded-t-xl border-t border-x border-slate-300/40 bg-gradient-to-b from-slate-300/25 to-slate-800/40 pt-5">
                      <Medal className="h-6 w-6 text-slate-200" />
                      <span className="mt-1 font-display text-3xl sm:text-4xl font-bold tabular-nums text-white">
                        2
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="h-28 w-full rounded-t-xl border border-dashed border-white/10" />
                )}
              </div>

              {/* 1st Place */}
              <div className="flex flex-col items-center">
                {first && (
                  <>
                    <div className="mb-3 flex flex-col items-center text-center animate-fade-up">
                      <Trophy className="mb-2 h-8 w-8 text-amber-400 animate-trophy-float" />
                      <PlayerAvatar
                        entry={first}
                        sizeClass="h-18 w-18 sm:h-22 sm:w-22"
                        ringClass="ring-amber-400"
                      />
                      <p className="mt-3 max-w-[170px] truncate text-base sm:text-lg font-bold text-white">
                        {first.displayName}
                      </p>
                      <p className="font-mono text-sm sm:text-base font-bold tabular-nums text-amber-300">
                        {first.score} pts
                      </p>
                      <p className="text-xs text-slate-300 tabular-nums">
                        {first.correctCount}/{first.totalQuestions} · {formatDuration(first.durationSeconds)}
                      </p>
                    </div>
                    <div className="animate-podium-first flex h-44 sm:h-56 w-full flex-col items-center justify-start rounded-t-xl border-t border-x border-amber-400/60 bg-gradient-to-b from-amber-400/30 via-amber-500/15 to-slate-900/50 pt-6">
                      <span className="text-xs font-semibold tracking-wider text-amber-200">
                        Vainqueur
                      </span>
                      <span className="mt-1 font-display text-4xl sm:text-5xl font-bold tabular-nums text-white">
                        1
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* 3rd Place */}
              <div className="flex flex-col items-center">
                {third ? (
                  <>
                    <div className="mb-3 flex flex-col items-center text-center animate-fade-up">
                      <PlayerAvatar
                        entry={third}
                        sizeClass="h-14 w-14 sm:h-16 sm:w-16"
                        ringClass="ring-amber-600"
                      />
                      <p className="mt-2.5 max-w-[140px] truncate text-sm sm:text-base font-semibold text-white">
                        {third.displayName}
                      </p>
                      <p className="font-mono text-xs sm:text-sm font-semibold tabular-nums text-amber-200">
                        {third.score} pts
                      </p>
                      <p className="text-[11px] text-slate-400 tabular-nums">
                        {third.correctCount}/{third.totalQuestions} · {formatDuration(third.durationSeconds)}
                      </p>
                    </div>
                    <div className="animate-podium-third flex h-24 sm:h-32 w-full flex-col items-center justify-start rounded-t-xl border-t border-x border-amber-600/45 bg-gradient-to-b from-amber-700/25 to-slate-900/50 pt-4">
                      <Award className="h-5 w-5 text-amber-400" />
                      <span className="mt-1 font-display text-2xl sm:text-3xl font-bold tabular-nums text-white">
                        3
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="h-20 w-full rounded-t-xl border border-dashed border-white/10" />
                )}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Complete Leaderboard Table */}
      <main className="mx-auto max-w-4xl px-4 py-12 sm:px-6 space-y-10">
        {ranked.length > 0 && (
          <section className="space-y-4">
            <h2 className="text-lg font-semibold text-white">Classement complet</h2>
            <div className="overflow-hidden rounded-xl border border-white/10 bg-slate-900/70">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-white/10 bg-white/5 text-xs font-medium text-slate-400">
                    <tr>
                      <th className="px-4 py-3 w-16">Rang</th>
                      <th className="px-4 py-3">Joueur</th>
                      <th className="px-4 py-3 text-right">Bonnes réponses</th>
                      <th className="px-4 py-3 text-right">Temps</th>
                      <th className="px-4 py-3 text-right">Score</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5">
                    {ranked.map((entry) => (
                      <tr key={entry.discordUserId} className="hover:bg-white/[0.03] transition-colors">
                        <td className="px-4 py-3 font-mono font-semibold tabular-nums text-slate-300">
                          #{entry.rank}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <PlayerAvatar
                              entry={entry}
                              sizeClass="h-8 w-8"
                              ringClass={
                                entry.rank === 1
                                  ? 'ring-amber-400'
                                  : entry.rank === 2
                                    ? 'ring-slate-300'
                                    : entry.rank === 3
                                      ? 'ring-amber-600'
                                      : 'ring-white/15'
                              }
                            />
                            <div className="min-w-0">
                              <p className="font-medium text-white truncate">{entry.displayName}</p>
                              <p className="text-xs text-slate-400 truncate">@{entry.username}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-300">
                          {entry.correctCount}/{entry.totalQuestions}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-400">
                          {formatDuration(entry.durationSeconds)}
                        </td>
                        <td className="px-4 py-3 text-right font-mono text-sm font-bold tabular-nums text-amber-300">
                          {entry.score}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        )}

        {podium && podium.sources.length > 0 && (
          <section className="border-t border-white/10 pt-6 space-y-3">
            <h3 className="text-sm font-semibold text-slate-200">
              Sources d’actualité de cette édition
            </h3>
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs">
              {podium.sources.map((src) => (
                <a
                  key={src.url}
                  href={src.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-blue-300 hover:text-blue-200 hover:underline"
                >
                  {src.title} <ExternalLink className="h-3 w-3" />
                </a>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
