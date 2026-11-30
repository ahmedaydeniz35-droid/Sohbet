import { Volume2, VolumeX } from 'lucide-react';
import { AppScreen } from '../../game/types';

interface GameHeaderProps {
  currentScreen: AppScreen;
  isMuted: boolean;
  onNavigate: (screen: AppScreen) => void;
  onToggleMute: () => void;
}

export function GameHeader({
  currentScreen,
  isMuted,
  onNavigate,
  onToggleMute,
}: GameHeaderProps) {
  return (
    <header className="w-full border-b border-white/10 bg-[#081b14]/90">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-3 sm:gap-4 sm:px-6 sm:py-3.5">
        <button
          type="button"
          onClick={() => onNavigate('SETUP')}
          className="flex items-center gap-2 text-left focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-400 whitespace-nowrap shrink-0 sm:gap-3"
        >
          <svg
            width="30"
            height="30"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
            className="shrink-0 sm:h-[34px] sm:w-[34px]"
          >
            <rect
              x="4"
              y="6"
              width="20"
              height="26"
              rx="4"
              transform="rotate(-8 4 6)"
              fill="#144534"
              stroke="#34D399"
              strokeWidth="1.5"
            />
            <rect
              x="11"
              y="4"
              width="20"
              height="26"
              rx="4"
              fill="#FCFBF7"
              stroke="#FBBF24"
              strokeWidth="1.5"
            />
            <path
              d="M21 11.5L23.5 16.5L21 21.5L18.5 16.5L21 11.5Z"
              fill="#E11D48"
            />
          </svg>
          <span className="font-display text-base font-bold tracking-tight text-white sm:text-lg">
            Parti Masası
          </span>
        </button>

        <nav
          aria-label="Oyun Menüsü"
          className="flex items-center gap-0.5 sm:gap-5"
        >
          <button
            type="button"
            onClick={() => onNavigate('SETUP')}
            aria-current={currentScreen === 'SETUP' ? 'page' : undefined}
            className={`min-h-[40px] px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 sm:px-2.5 sm:text-sm ${
              currentScreen === 'SETUP'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-emerald-100/75 hover:text-white'
            }`}
          >
            Kurulum
          </button>
          <button
            type="button"
            onClick={() => onNavigate('STORE')}
            aria-current={currentScreen === 'STORE' ? 'page' : undefined}
            className={`min-h-[40px] px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 sm:px-2.5 sm:text-sm ${
              currentScreen === 'STORE'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-emerald-100/75 hover:text-white'
            }`}
          >
            Paketler
          </button>
          <button
            type="button"
            onClick={() => onNavigate('SUMMARY')}
            aria-current={currentScreen === 'SUMMARY' ? 'page' : undefined}
            className={`min-h-[40px] px-2 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 border-b-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 sm:px-2.5 sm:text-sm ${
              currentScreen === 'SUMMARY'
                ? 'border-amber-400 text-amber-300'
                : 'border-transparent text-emerald-100/75 hover:text-white'
            }`}
          >
            Geçmiş
          </button>
        </nav>

        <div className="flex items-center shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Sesi aç' : 'Sesi kapat'}
            title={isMuted ? 'Sesi Aç (M)' : 'Sesi Kapat (M)'}
            className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-2.5 py-2 text-xs font-medium text-emerald-50 hover:bg-white/10 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400 sm:px-3"
          >
            {isMuted ? (
              <VolumeX className="h-4 w-4 text-rose-300" aria-hidden="true" />
            ) : (
              <Volume2 className="h-4 w-4 text-emerald-300" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isMuted ? 'Sessiz' : 'Ses Açık'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
