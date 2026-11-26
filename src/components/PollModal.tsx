import React, { useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';

interface PollModalProps {
  open: boolean;
  onClose: () => void;
  onCreatePoll: (question: string, options: string[]) => void;
}

export const PollModal: React.FC<PollModalProps> = ({ open, onClose, onCreatePoll }) => {
  const [question, setQuestion] = useState('');
  const [options, setOptions] = useState(['', '']);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  function handleAddOption() {
    if (options.length >= 5) return;
    setOptions([...options, '']);
  }

  function handleRemoveOption(index: number) {
    if (options.length <= 2) return;
    setOptions(options.filter((_, idx) => idx !== index));
  }

  function handleOptionChange(index: number, value: string) {
    setOptions(options.map((opt, idx) => (idx === index ? value : opt)));
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cleanQ = question.trim();
    const cleanOpts = options.map((o) => o.trim()).filter(Boolean);

    if (cleanQ.length < 2) {
      setError('Lütfen en az 2 karakterlik bir anket sorusu yazın.');
      return;
    }
    if (cleanOpts.length < 2) {
      setError('En az 2 seçenek doldurmalısınız.');
      return;
    }

    onCreatePoll(cleanQ, cleanOpts);
    setQuestion('');
    setOptions(['', '']);
    setError(null);
    onClose();
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="poll-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/50"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-lg">
        <div className="flex items-center justify-between mb-4">
          <h3 id="poll-modal-title" className="font-display text-base font-bold text-slate-900 dark:text-slate-50">
            Grup Anketi Oluştur
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Anket penceresini kapat"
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
            <label htmlFor="poll-question" className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Soru
            </label>
            <input
              id="poll-question"
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Örn. Cumartesi saat kaçta buluşalım?"
              maxLength={140}
              required
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            />
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Seçenekler (2–5 adet)
            </span>
            {options.map((opt, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => handleOptionChange(idx, e.target.value)}
                  placeholder={`${idx + 1}. seçenek`}
                  aria-label={`${idx + 1}. anket seçeneği`}
                  maxLength={80}
                  required={idx < 2}
                  className="flex-1 px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
                {options.length > 2 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveOption(idx)}
                    aria-label={`${idx + 1}. seçeneği kaldır`}
                    className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            ))}

            {options.length < 5 && (
              <button
                type="button"
                onClick={handleAddOption}
                className="text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1 pt-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Seçenek Ekle</span>
              </button>
            )}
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
              Anketi Paylaş
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
