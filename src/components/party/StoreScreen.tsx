import { Check, Lock, RotateCcw, Sparkles } from 'lucide-react';
import { StoreProduct, ThemePack } from '../../game/types';

interface StoreScreenProps {
  packs: ThemePack[];
  products: StoreProduct[];
  unlockedPackIds: string[];
  statusMessage: string | null;
  onUnlockProduct: (product: StoreProduct) => void;
  onRestorePurchases: () => void;
  onBackToSetup: () => void;
}

export function StoreScreen({
  packs,
  products,
  unlockedPackIds,
  statusMessage,
  onUnlockProduct,
  onRestorePurchases,
  onBackToSetup,
}: StoreScreenProps) {
  const unlockedSet = new Set(unlockedPackIds);
  const allUnlocked = packs.every((p) => unlockedSet.has(p.id));

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-6 sm:px-6 sm:py-8">
      <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-white">
            Tema Paketleri Mağazası
          </h1>
          <p className="mt-1 text-sm text-emerald-100/80">
            Yeni kart desteleri açarak oyun gecelerine farklı temalar ekle. Tüm paketler açıldığında
            tur arası beklemeler kaldırılır.
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onRestorePurchases}
            className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-4 py-2 text-sm font-semibold text-white hover:bg-white/12 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            Satın Alımları Geri Yükle
          </button>
          <button
            type="button"
            onClick={onBackToSetup}
            className="inline-flex min-h-[42px] items-center rounded-xl bg-white/12 px-4 py-2 text-sm font-semibold text-white hover:bg-white/20 transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-400"
          >
            Kuruluma Dön
          </button>
        </div>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="mb-6 rounded-xl border border-emerald-400/35 bg-emerald-400/10 px-4 py-3 text-sm font-medium text-emerald-200"
        >
          {statusMessage}
        </div>
      )}

      {allUnlocked && (
        <div className="mb-6 flex items-center gap-3 rounded-xl border border-amber-400/35 bg-amber-400/10 px-4 py-3 text-sm font-medium text-amber-200">
          <Sparkles className="h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
          <span>Tüm tema paketleri açık. Kurulum ekranından tüm desteleri seçebilirsin.</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {products.map((product) => {
          const isUnlocked = product.unlocksPackIds.every((id) => unlockedSet.has(id));
          return (
            <section
              key={product.productId}
              className={`flex flex-col justify-between rounded-2xl border p-5 sm:p-6 ${
                product.isBundle
                  ? 'border-amber-400/45 bg-[#13382a]'
                  : 'border-white/12 bg-[#102d22]'
              }`}
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display text-xl font-bold text-white">{product.title}</h2>
                  {isUnlocked ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300 shrink-0">
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Açık
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-300 shrink-0 tabular-nums">
                      <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                      {product.formattedPrice}
                    </span>
                  )}
                </div>
                <p className="mt-2 text-sm leading-relaxed text-emerald-100/80">
                  {product.description}
                </p>
              </div>

              <div className="mt-6 pt-4 border-t border-white/10">
                <button
                  type="button"
                  disabled={isUnlocked}
                  onClick={() => onUnlockProduct(product)}
                  className={`min-h-[46px] w-full rounded-xl px-5 py-2.5 text-sm font-bold transition-colors whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
                    isUnlocked
                      ? 'bg-emerald-400/15 text-emerald-200 cursor-default'
                      : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                  }`}
                >
                  {isUnlocked ? 'Kütüphanede Açık' : `Paketi Aç (${product.formattedPrice})`}
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </main>
  );
}
