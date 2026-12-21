import { ArrowDown, Bot, BrainCircuit, Radio, Sparkles, Trophy, Users } from 'lucide-react';

const STUDIO_BANNER_SRC = `${import.meta.env.BASE_URL}src/assets/images/briefly_studio_banner_1797872794786.jpg`;

const FEATURES = [
  {
    icon: Bot,
    title: 'Connecté à Discord',
    description: 'Gérez les inscriptions, les salons et les participants de votre communauté.',
  },
  {
    icon: BrainCircuit,
    title: 'Questions par IA',
    description: 'Préparez un quiz d’actualité avec des questions et des sources vérifiables.',
  },
  {
    icon: Trophy,
    title: 'Podium animé',
    description: 'Révélez le classement et célébrez les meilleurs joueurs.',
  },
];

export function StaticSitePreview() {
  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <a href="#accueil" className="font-display text-lg font-bold tracking-tight">
            Briefly ANIMATION
          </a>
          <span className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1.5 text-xs font-medium text-blue-800">
            <Sparkles className="h-3.5 w-3.5" />
            Quiz Discord interactif
          </span>
        </div>
      </header>

      <main id="accueil" className="mx-auto max-w-6xl space-y-10 px-4 py-8 sm:px-6 sm:py-12 lg:px-8">
        <section className="relative min-h-[340px] overflow-hidden rounded-2xl bg-slate-950 sm:min-h-[400px]">
          <img
            src={STUDIO_BANNER_SRC}
            alt=""
            className="absolute inset-0 h-full w-full object-cover opacity-65"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-slate-950/95 via-slate-900/75 to-slate-900/20" />
          <div className="relative flex min-h-[340px] max-w-2xl flex-col justify-center px-6 py-10 sm:min-h-[400px] sm:px-10">
            <span className="mb-3 text-sm font-medium text-blue-200">
              Studio d’animation · Actualité · Communauté
            </span>
            <h1 className="font-display text-3xl font-bold leading-tight tracking-tight text-white sm:text-5xl">
              Préparez votre quiz d’actualité en direct
            </h1>
            <p className="mt-4 max-w-xl text-sm leading-relaxed text-slate-200 sm:text-base">
              Animez votre communauté Discord avec un quiz sur l’actualité, des questions préparées
              par IA et un podium pour révéler les résultats.
            </p>
            <a
              href="#decouvrir"
              className="mt-7 inline-flex w-fit items-center gap-2 rounded-lg bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
            >
              Découvrir Briefly ANIMATION
              <ArrowDown className="h-4 w-4" />
            </a>
          </div>
        </section>

        <section id="decouvrir" className="space-y-5">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-blue-700">Une régie, tout votre événement</p>
            <h2 className="mt-1 font-display text-2xl font-bold tracking-tight sm:text-3xl">
              Du lancement au podium final
            </h2>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {FEATURES.map(({ icon: Icon, title, description }) => (
              <article key={title} className="rounded-xl border border-slate-200 bg-white p-5">
                <span className="inline-flex rounded-lg bg-blue-50 p-2.5 text-blue-700">
                  <Icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 font-display text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
              </article>
            ))}
          </div>
        </section>

        <section
          aria-label="Aperçu de la régie"
          className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Briefly ANIMATION
              </p>
              <h2 className="mt-1 font-display text-lg font-semibold">Votre régie de quiz</h2>
            </div>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
              Aperçu du site
            </span>
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-3 sm:p-6">
            <div className="rounded-xl bg-blue-50 p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-blue-900">
                <Radio className="h-4 w-4" />
                Inscriptions Discord
              </div>
              <p className="mt-3 text-xs leading-relaxed text-blue-800">
                Invitez vos joueurs à rejoindre la prochaine session.
              </p>
            </div>
            <div className="rounded-xl bg-violet-50 p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-violet-900">
                <Users className="h-4 w-4" />
                Jouez ensemble
              </div>
              <p className="mt-3 text-xs leading-relaxed text-violet-800">
                Suivez les participants et le déroulement du quiz.
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 p-4">
              <div className="flex items-center gap-2 text-sm font-medium text-amber-900">
                <Trophy className="h-4 w-4" />
                Découvrez le podium
              </div>
              <p className="mt-3 text-xs leading-relaxed text-amber-800">
                Retrouvez les scores et les meilleurs joueurs.
              </p>
            </div>
          </div>
        </section>

        <aside className="rounded-xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm leading-relaxed text-amber-950">
          <strong>À propos de cette adresse :</strong> GitHub Pages affiche le site, mais ne peut pas
          lancer le serveur Discord et quiz. Les fonctions interactives nécessitent le serveur de
          l’application.
        </aside>
      </main>

      <footer className="mt-12 border-t border-slate-200 bg-white py-5">
        <div className="mx-auto max-w-6xl px-4 text-xs text-slate-500 sm:px-6 lg:px-8">
          Briefly ANIMATION · Studio de quiz Discord interactif
        </div>
      </footer>
    </div>
  );
}
