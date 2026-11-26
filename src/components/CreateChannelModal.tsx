import React, { useState } from 'react';
import { X } from 'lucide-react';
import { sanitizeChannelSlug } from '../shared/chatLogic';

interface CreateChannelModalProps {
  open: boolean;
  onClose: () => void;
  onCreate: (name: string, topic?: string) => void;
}

export const CreateChannelModal: React.FC<CreateChannelModalProps> = ({
  open,
  onClose,
  onCreate,
}) => {
  const [name, setName] = useState('');
  const [topic, setTopic] = useState('');
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const previewSlug = sanitizeChannelSlug(name);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (previewSlug.length < 2) {
      setError('Kanal adı en az 2 geçerli harf veya rakam içermelidir.');
      return;
    }
    onCreate(previewSlug, topic.trim() || undefined);
    setName('');
    setTopic('');
    setError(null);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="channel-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <h3 id="channel-modal-title" className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
            Yeni Kanal Oluştur
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Kanal penceresini kapat"
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {error && (
          <div className="mb-4 px-3 py-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="channel-name-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Kanal Adı
            </label>
            <input
              id="channel-name-input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Örn. hafta-sonu, kitap-kulubu"
              maxLength={24}
              required
              autoFocus
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
            {previewSlug && (
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 font-mono">
                #{previewSlug}
              </p>
            )}
          </div>

          <div>
            <label htmlFor="channel-topic-input" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Konu Açıklaması (İsteğe bağlı)
            </label>
            <input
              id="channel-topic-input"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="Bu kanalda neler konuşulacak?"
              maxLength={80}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Vazgeç
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium cursor-pointer"
            >
              Kanalı Aç
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
