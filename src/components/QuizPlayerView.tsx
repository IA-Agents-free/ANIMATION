import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  KeyRound,
  Loader2,
  Trophy,
  XCircle,
} from 'lucide-react';
import type { PlayerSessionPayload, QuizPhase } from '../types';
import { useLiveChannel } from '../hooks/useLiveChannel';

const STUDIO_BANNER_SRC = `${import.meta.env.BASE_URL}src/assets/images/briefly_studio_banner_1797872794786.jpg`;

interface QuizPlayerViewProps {
  onOpenPodium: () => void;
}

interface PublicInfo {
  sessionTitle: string;
  newsDateLabel: string;
  secondsPerQuestion: number;
  phase: QuizPhase;
  totalQuestions: number;
  totalPlayers: number;
}

const CHOICE_LETTERS = ['A', 'B', 'C', 'D'];

function formatDuration(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return m > 0 ? `${m}m ${String(s).padStart(2, '0')}s` : `${s}s`;
}

export function QuizPlayerView({ onOpenPodium }: QuizPlayerViewProps) {
  const [info, setInfo] = useState<PublicInfo | null>(null);
  const [codeInput, setCodeInput] = useState('');
  const [activeCode, setActiveCode] = useState('');
  const [session, setSession] = useState<PlayerSessionPayload | null>(null);

  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<number[]>([]);
  const [timeLeft, setTimeLeft] = useState(20);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch('/api/public/info')
      .then((r) => r.json())
      .then((d: PublicInfo) => setInfo(d))
      .catch(() => undefined);
  }, []);

  const handlePhaseUpdate = useCallback(
    (payload: { phase: QuizPhase; sessionTitle: string; newsDateLabel: string; totalQuestions: number }) => {
      setInfo((prev) => (prev ? { ...prev, ...payload } : null));
      setSession((prev) => (prev ? { ...prev, phase: payload.phase } : prev));
    },
    []
  );

  useLiveChannel({
    channel: 'quiz',
    messageType: 'quiz:phase',
    onMessage: handlePhaseUpdate,
  });

  const handleValidateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const cleaned = codeInput.trim().toUpperCase();
    if (!cleaned) {
      setError('Veuillez saisir votre code unique reçu en message privé.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch('/api/player/validate-code', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: cleaned }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'Code invalide.');
      }
      setActiveCode(cleaned);
      setSession(data);
      setCurrentIndex(0);
      setAnswers(new Array(data.questions.length).fill(-1));
      setTimeLeft(data.secondsPerQuestion || 20);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de validation du code.');
    } finally {
      setLoading(false);
    }
  };

  const submitQuiz = useCallback(
    async (finalAnswers: number[]) => {
      if (!session || submitting || session.player.hasSubmitted) return;
      setSubmitting(true);
      setError(null);
      try {
        const res = await fetch('/api/player/submit', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            code: activeCode,
            answers: finalAnswers,
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Envoi impossible.');
        setSession(data);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur lors de la validation.');
      } finally {
        setSubmitting(false);
      }
    },
    [activeCode, session, submitting]
  );

  // Per-question countdown timer during active quiz
  useEffect(() => {
    if (!session || session.player.hasSubmitted || session.phase === 'finished') return;
    if (session.questions.length === 0) return;

    const timer = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          if (currentIndex + 1 < session.questions.length) {
            setCurrentIndex((i) => i + 1);
            return session.secondsPerQuestion || 20;
          } else {
            void submitQuiz(answers);
            return 0;
          }
        }
        return prev - 1;
      });
    }, 1000);

    return () => window.clearInterval(timer);
  }, [answers, currentIndex, session, submitQuiz]);

  const handleSelectOption = useCallback(
    (optionIndex: number) => {
      if (!session || session.player.hasSubmitted) return;
      setAnswers((prev) => {
        const next = [...prev];
        next[currentIndex] = optionIndex;
        return next;
      });
    },
    [currentIndex, session]
  );

  const handleNext = useCallback(() => {
    if (!session) return;
    if (currentIndex + 1 < session.questions.length) {
      setCurrentIndex((i) => i + 1);
      setTimeLeft(session.secondsPerQuestion || 20);
    } else {
      void submitQuiz(answers);
    }
  }, [answers, currentIndex, session, submitQuiz]);

  // Keyboard shortcuts 1-4 and Enter
  useEffect(() => {
    if (!session || session.player.hasSubmitted || session.phase === 'finished') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '1' && e.key <= '4') {
        handleSelectOption(Number(e.key) - 1);
      } else if (e.key === 'Enter' && (answers[currentIndex] ?? -1) >= 0) {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [answers, currentIndex, handleNext, handleSelectOption, session]);

  // View 1: Access Code Gate
  if (!session) {
    return (
      <div className="min-h-screen bg-[#F6F7F9] flex flex-col">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              Briefly ANIMATION
            </span>
            <button
              type="button"
              onClick={onOpenPodium}
              className="cursor-pointer inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-slate-900"
            >
              <Trophy className="h-4 w-4" />
              Podium
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-12">
          <div className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white animate-fade-up">
            <div className="relative h-36 bg-slate-900">
              <img
                src={STUDIO_BANNER_SRC}
                alt="Briefly ANIMATION"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover opacity-65"
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-900/50 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 px-6 pb-5">
                <p className="text-xs font-medium text-blue-200">
                  {info?.newsDateLabel || 'Quiz d’actualité de la veille'}
                </p>
                <h1 className="mt-0.5 text-xl font-bold text-white">
                  {info?.sessionTitle || 'Accès au Quiz'}
                </h1>
              </div>
            </div>

            <form onSubmit={handleValidateCode} className="p-6 sm:p-8 space-y-5">
              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900">
                  Entrez votre code d’accès unique
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Ce code personnel vous a été envoyé en message privé (MP) sur Discord lors du
                  lancement du quiz.
                </p>
              </div>

              {error && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-2">
                <label htmlFor="player-code" className="text-xs font-medium text-slate-700">
                  Code reçu en MP
                </label>
                <div className="relative">
                  <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="player-code"
                    type="text"
                    autoFocus
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
                    placeholder="EX : ABCD-EFGH"
                    className="w-full rounded-lg border border-slate-300 bg-white py-3 pl-10 pr-4 font-mono text-base font-semibold tracking-widest text-slate-900 placeholder:font-sans placeholder:tracking-normal placeholder:font-normal placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="cursor-pointer inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                {loading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                Valider mon code et commencer
              </button>

              {info && info.phase !== 'quiz_live' && (
                <p className="text-center text-xs text-slate-500">
                  {info.phase === 'finished'
                    ? 'La session est clôturée. Consultez le podium animé pour découvrir les résultats.'
                    : 'Le quiz n’a pas encore été lancé par l’animateur.'}
                </p>
              )}
            </form>
          </div>
        </main>
      </div>
    );
  }

  // View 2: Results & Detailed Correction
  if (session.player.hasSubmitted || session.phase === 'finished') {
    const pct =
      session.player.totalQuestions > 0
        ? Math.round((session.player.correctCount / session.player.totalQuestions) * 100)
        : 0;

    return (
      <div className="min-h-screen bg-[#F6F7F9]">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-4 sm:px-6">
            <span className="font-display text-lg font-bold tracking-tight text-slate-900">
              Briefly ANIMATION
            </span>
            <button
              type="button"
              onClick={onOpenPodium}
              className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Trophy className="h-3.5 w-3.5" />
              Voir le podium
            </button>
          </div>
        </header>

        <main className="mx-auto max-w-3xl px-4 py-10 space-y-8 animate-fade-up">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 text-center space-y-5">
            <p className="text-xs font-medium text-emerald-700">
              {session.player.hasSubmitted
                ? 'Participation enregistrée'
                : 'Session clôturée par l’animateur'}
            </p>
            <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
              Bravo {session.player.displayName} !
            </h1>

            <div className="grid grid-cols-3 gap-4 border-y border-slate-100 py-5">
              <div>
                <p className="text-xs text-slate-500">Score</p>
                <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-blue-600">
                  {session.player.score}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Bonnes réponses</p>
                <p className="mt-1 font-mono text-2xl sm:text-3xl font-bold tabular-nums text-slate-900">
                  {session.player.correctCount}/{session.player.totalQuestions}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Temps · Précision</p>
                <p className="mt-1 font-mono text-xl sm:text-2xl font-bold tabular-nums text-slate-900">
                  {formatDuration(session.player.durationSeconds)}
                </p>
                <p className="text-xs text-slate-500 tabular-nums">{pct}%</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onOpenPodium}
              className="cursor-pointer inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-3 text-sm font-semibold text-white hover:bg-blue-700"
            >
              <Trophy className="h-4 w-4" />
              Ouvrir le podium animé
            </button>
          </section>

          {session.review && session.review.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-lg font-semibold text-slate-900">
                Correction détaillée de l’actualité
              </h2>
              {session.review.map((item, idx) => {
                const isRight = item.selectedIndex === item.correctIndex;
                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-slate-200 bg-white p-5 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <p className="text-xs text-slate-500">
                        Question {idx + 1} · {item.category}
                      </p>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold ${
                          isRight ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {isRight ? (
                          <>
                            <CheckCircle2 className="h-3.5 w-3.5" /> Juste
                          </>
                        ) : (
                          <>
                            <XCircle className="h-3.5 w-3.5" /> Incorrect
                          </>
                        )}
                      </span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-900">{item.question}</h3>
                    <div className="space-y-1.5 text-sm">
                      <p className="text-emerald-800 font-medium">
                        Bonne réponse : {item.options[item.correctIndex]}
                      </p>
                      {!isRight && item.selectedIndex >= 0 && (
                        <p className="text-red-700">
                          Votre réponse : {item.options[item.selectedIndex]}
                        </p>
                      )}
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">{item.explanation}</p>
                    {item.sourceUrl && (
                      <a
                        href={item.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline"
                      >
                        {item.sourceTitle || 'Lire la source'} <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </article>
                );
              })}
            </section>
          )}
        </main>
      </div>
    );
  }

  // View 3: Active Timed QCM
  const currentQuestion = session.questions[currentIndex];
  const progressPct = ((currentIndex + 1) / session.questions.length) * 100;
  const selectedOption = answers[currentIndex] ?? -1;
  const isLast = currentIndex + 1 === session.questions.length;
  const urgent = timeLeft <= 5;

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-4 sm:px-6">
          <div className="min-w-0">
            <p className="font-display text-base font-bold text-slate-900 truncate">
              Briefly ANIMATION
            </p>
            <p className="text-xs text-slate-500 truncate">{session.player.displayName}</p>
          </div>
          <div
            className={`inline-flex items-center gap-1.5 font-mono text-base font-semibold tabular-nums ${
              urgent ? 'text-red-600' : 'text-slate-900'
            }`}
          >
            <Clock className="h-4 w-4" />
            {timeLeft}s
          </div>
        </div>
        <div className="h-1 w-full bg-slate-100">
          <div
            className="h-full bg-blue-600 transition-transform duration-300 origin-left"
            style={{ transform: `scaleX(${progressPct / 100})` }}
          />
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 sm:p-8 space-y-6 animate-fade-up">
          <div className="flex items-center justify-between text-xs text-slate-500">
            <span>
              Question{' '}
              <span className="font-mono font-semibold text-slate-900 tabular-nums">
                {currentIndex + 1}/{session.questions.length}
              </span>
            </span>
            <span className="font-medium text-slate-700">{currentQuestion.category}</span>
          </div>

          <h1
            className="text-xl sm:text-2xl font-bold leading-snug text-slate-900"
            style={{ textWrap: 'balance' }}
          >
            {currentQuestion.question}
          </h1>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-800">
              {error}
            </div>
          )}

          <div className="space-y-3">
            {currentQuestion.options.map((opt, idx) => {
              const selected = selectedOption === idx;
              return (
                <button
                  key={idx}
                  type="button"
                  onClick={() => handleSelectOption(idx)}
                  className={`cursor-pointer flex w-full items-center gap-4 rounded-xl border px-4 py-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 ${
                    selected
                      ? 'border-blue-600 bg-blue-50 text-slate-900'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-slate-400 hover:bg-slate-50'
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-semibold ${
                      selected
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 text-slate-700'
                    }`}
                  >
                    {CHOICE_LETTERS[idx]}
                  </span>
                  <span className="text-sm sm:text-base font-medium leading-snug">{opt}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-4 border-t border-slate-100 pt-5">
            <span className="hidden sm:inline text-xs text-slate-400">
              Raccourcis clavier : 1–4 pour choisir · Entrée pour valider
            </span>
            <button
              type="button"
              disabled={selectedOption < 0 || submitting}
              onClick={handleNext}
              className="cursor-pointer ml-auto inline-flex items-center gap-2 rounded-lg bg-blue-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {submitting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <ArrowRight className="h-4 w-4" />
              )}
              {isLast ? 'Valider mes réponses' : 'Question suivante'}
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
