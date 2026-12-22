'use client';

import { cn } from '@/lib/utils';

interface PriceLevel {
  tingkat: number;
  nama: string;
  warna: string;
}

interface PriceLevelSelectorProps {
  levels: PriceLevel[];
  selected: number;
  onChange: (tingkat: number) => void;
  disabled?: boolean;
}

export function PriceLevelSelector({
  levels,
  selected,
  onChange,
  disabled = false,
}: PriceLevelSelectorProps) {
  // Catatan: shortcut F1-F4 DILEPAS dari komponen ini.
  // F2 sebelumnya dipakai dua kali (fokus pencarian + ganti ke harga Grosir) sehingga
  // kasir bisa mengubah harga tanpa sadar. Ganti tingkatan harga cukup via klik.
  return (
    <div className="rounded-lg border border-gray-200 bg-[#fdfbf7] p-1.5 shadow-sm sm:p-2">
      <div className="mb-1 flex items-center justify-between px-0.5">
        <h3 className="text-[11px] font-medium uppercase tracking-wide text-gray-500 sm:text-xs sm:normal-case sm:tracking-normal sm:text-gray-700">
          Tingkatan Harga
        </h3>
        <span className="hidden text-[11px] text-gray-400 sm:inline">
          Harga jual mengikuti tingkat aktif
        </span>
      </div>

      {/* Mobile: satu baris bisa digeser; Desktop: wrap */}
      <div className="-mx-0.5 flex gap-1.5 overflow-x-auto px-0.5 pb-0.5 sm:flex-wrap sm:overflow-visible [&::-webkit-scrollbar]:hidden">
        {levels.map((level) => {
          const isActive = selected === level.tingkat;

          return (
            <button
              key={level.tingkat}
              type="button"
              onClick={() => !disabled && onChange(level.tingkat)}
              disabled={disabled}
              data-level={level.tingkat}
              data-active={isActive}
              className={cn(
                'relative flex h-10 min-w-fit shrink-0 items-center justify-center gap-1.5 rounded-lg border-2 px-3 transition-all duration-200 sm:h-9 sm:min-w-[84px] sm:flex-col sm:gap-0',
                'focus:outline-none focus:ring-2 focus:ring-offset-1',
                isActive
                  ? 'text-white shadow-sm'
                  : 'border-gray-200 bg-[#fdfbf7] text-gray-700 hover:border-gray-300',
                disabled && 'cursor-not-allowed opacity-50'
              )}
              style={
                isActive ? { backgroundColor: level.warna, borderColor: level.warna } : undefined
              }
              aria-pressed={isActive}
            >
              <span
                className={cn(
                  'text-[10px] font-bold',
                  isActive ? 'text-white/80' : 'text-gray-400'
                )}
              >
                H{level.tingkat}
              </span>
              <span
                className={cn(
                  'whitespace-nowrap text-sm font-semibold',
                  isActive ? 'text-white' : 'text-gray-700'
                )}
              >
                {level.nama}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
