import { AvatarColor } from '../shared/types';

export const AVATAR_STYLE: Record<
  AvatarColor,
  { bg: string; text: string; ring: string; label: string }
> = {
  indigo: {
    bg: 'bg-indigo-600',
    text: 'text-white',
    ring: 'ring-indigo-600',
    label: 'Çivit',
  },
  emerald: {
    bg: 'bg-emerald-600',
    text: 'text-white',
    ring: 'ring-emerald-600',
    label: 'Zümrüt',
  },
  amber: {
    bg: 'bg-amber-600',
    text: 'text-white',
    ring: 'ring-amber-600',
    label: 'Kehribar',
  },
  rose: {
    bg: 'bg-rose-600',
    text: 'text-white',
    ring: 'ring-rose-600',
    label: 'Gül',
  },
  sky: {
    bg: 'bg-sky-600',
    text: 'text-white',
    ring: 'ring-sky-600',
    label: 'Gök',
  },
  violet: {
    bg: 'bg-violet-600',
    text: 'text-white',
    ring: 'ring-violet-600',
    label: 'Mor',
  },
};

export function formatTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleTimeString('tr-TR', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const todayStr = now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  if (date.toDateString() === todayStr) return 'Bugün';
  if (date.toDateString() === yesterday.toDateString()) return 'Dün';

  return date.toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}
