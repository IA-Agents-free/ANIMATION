import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { AdminStateSnapshot } from './types';
import { useLiveChannel } from './hooks/useLiveChannel';
import { TopBar, type AppView } from './components/TopBar';
import { SetupPanel } from './components/SetupPanel';
import { AdminPanel } from './components/AdminPanel';
import { QuizPlayerView } from './components/QuizPlayerView';
import { PodiumView } from './components/PodiumView';

function parseViewFromUrl(): AppView | null {
  const params = new URLSearchParams(window.location.search);
  const view = params.get('view');
  if (view === 'setup' || view === 'admin' || view === 'quiz' || view === 'podium') {
    return view;
  }
  return null;
}

export default function App() {
  const [view, setView] = useState<AppView>(() => parseViewFromUrl() ?? 'setup');
  const [adminState, setAdminState] = useState<AdminStateSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [initialResolved, setInitialResolved] = useState(() => parseViewFromUrl() !== null);
  const isGitHubPages = window.location.hostname.endsWith('.github.io');

  const navigate = useCallback((nextView: AppView) => {
    setView(nextView);
    const url = new URL(window.location.href);
    url.searchParams.set('view', nextView);
    window.history.pushState({}, '', url.toString());
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseViewFromUrl();
      if (parsed) setView(parsed);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Only load admin state and open admin WebSocket on setup/admin views
  const isAdminSide = view === 'setup' || view === 'admin';

  useEffect(() => {
    if (!isAdminSide) return;
    let active = true;
    fetch('/api/state')
      .then((res) => {
        if (!res.ok) throw new Error('Impossible de joindre le serveur.');
        return res.json();
      })
      .then((data: AdminStateSnapshot) => {
        if (!active) return;
        setAdminState(data);
        if (!initialResolved) {
          // On initial opening of the site without ?view=, show setup panel first until configured
          setView(data.bot.setupCompleted ? 'admin' : 'setup');
          setInitialResolved(true);
        }
      })
      .catch((err) => {
        if (!active) return;
        setLoadError(err instanceof Error ? err.message : 'Erreur de chargement.');
      });
    return () => {
      active = false;
    };
  }, [initialResolved, isAdminSide]);

  const handleWsAdminState = useCallback((payload: AdminStateSnapshot) => {
    setAdminState(payload);
  }, []);

  const { connected: wsConnected } = useLiveChannel<AdminStateSnapshot>({
    channel: 'admin',
    messageType: 'admin:state',
    enabled: isAdminSide,
    onMessage: handleWsAdminState,
  });

  if (view === 'quiz') {
    return <QuizPlayerView onOpenPodium={() => navigate('podium')} />;
  }

  if (view === 'podium') {
    return (
      <PodiumView
        onBackToAdmin={() => navigate('admin')}
        onOpenQuiz={() => navigate('quiz')}
      />
    );
  }

  if (loadError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9] px-4">
        <div className="max-w-xl rounded-xl border border-amber-200 bg-white p-6 text-center space-y-4 sm:p-8">
          <h1 className="text-xl font-semibold text-slate-900">
            {isGitHubPages ? 'Serveur de quiz non disponible ici' : 'Erreur de connexion'}
          </h1>
          {isGitHubPages ? (
            <p className="text-sm leading-relaxed text-slate-600">
              Cette adresse GitHub Pages peut afficher le site, mais elle n’héberge pas le serveur
              nécessaire au quiz, à Discord et à la configuration. Ouvre le projet dans Google AI
              Studio et utilise <strong>Deploy app</strong> pour publier l’application complète.
              C’est l’adresse fournie après ce déploiement qu’il faudra utiliser.
            </p>
          ) : (
            <p className="text-sm text-slate-600">{loadError}</p>
          )}
          {!isGitHubPages && (
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="cursor-pointer rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
            >
              Réessayer
            </button>
          )}
        </div>
      </div>
    );
  }

  if (!adminState) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F6F7F9]">
        <div className="flex items-center gap-2.5 text-sm font-medium text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
          Chargement de Briefly ANIMATION...
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F6F7F9] flex flex-col">
      <TopBar
        currentView={view}
        onNavigate={navigate}
        botConnected={adminState.bot.connected}
      />
      <div className="flex-1">
        {view === 'setup' ? (
          <SetupPanel
            state={adminState}
            onStateChange={setAdminState}
            onComplete={() => navigate('admin')}
          />
        ) : (
          <AdminPanel
            state={adminState}
            wsConnected={wsConnected}
            onStateChange={setAdminState}
            onNavigate={navigate}
          />
        )}
      </div>
      <footer className="border-t border-slate-200 bg-white py-5 mt-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 sm:px-6 lg:px-8 text-xs text-slate-500">
          <span>Briefly ANIMATION · Studio de quiz Discord interactif</span>
          <span>Questions générées à partir de l’actualité de la veille</span>
        </div>
      </footer>
    </div>
  );
}
