'use client';

import { useState, useEffect, useRef } from 'react';
import { X, Percent, DollarSign } from 'lucide-react';
import { cn, formatRupiah, parseRupiah } from '@/lib/utils';

type DiscountType = 'nominal' | 'percent';

export interface TotalDiscountData {
  type: DiscountType;
  value: number;
  calculatedDiscount: number;
}

interface TotalDiscountDialogProps {
  open: boolean;
  onClose: () => void;
  onConfirm: (data: TotalDiscountData) => void;
  subtotal: number;
  currentDiscount: number;
}

export function TotalDiscountDialog({
  open,
  onClose,
  onConfirm,
  subtotal,
  currentDiscount,
}: TotalDiscountDialogProps) {
  const [discountType, setDiscountType] = useState<DiscountType>('nominal');
  const [discountValue, setDiscountValue] = useState('');
  const [error, setError] = useState('');
  
  const inputRef = useRef<HTMLInputElement>(null);

  // Focus input when dialog opens
  useEffect(() => {
    if (open) {
      setDiscountType('nominal');
      setError('');
      
      if (currentDiscount > 0) {
        setDiscountValue(currentDiscount.toString());
        setDiscountType('nominal');
      } else {
        setDiscountValue('');
      }
      
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, currentDiscount]);

  // Calculate discount based on type
  const calculateDiscount = (): number => {
    const value = discountType === 'nominal' 
      ? parseRupiah(discountValue) 
      : parseFloat(discountValue) || 0;
    
    if (value <= 0) return 0;
    
    if (discountType === 'nominal') {
      return Math.min(value, subtotal);
    } else {
      const percentValue = Math.min(value, 100);
      return Math.round((percentValue / 100) * subtotal);
    }
  };

  const calculatedDiscount = calculateDiscount();
  const totalAfterDiscount = subtotal - calculatedDiscount;

  const validate = (): boolean => {
    const value = discountType === 'nominal' 
      ? parseRupiah(discountValue) 
      : parseFloat(discountValue) || 0;

    if (discountValue && value < 0) {
      setError('Diskon tidak boleh negatif');
      return false;
    }

    if (discountType === 'percent' && value > 100) {
      setError('Persentase maksimal 100%');
      return false;
    }

    if (discountType === 'nominal' && value > subtotal) {
      setError('Diskon tidak boleh melebihi subtotal');
      return false;
    }

    setError('');
    return true;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validate()) return;

    const value = discountType === 'nominal' 
      ? parseRupiah(discountValue) 
      : parseFloat(discountValue) || 0;

    onConfirm({
      type: discountType,
      value,
      calculatedDiscount,
    });
  };

  const handleRemoveDiscount = () => {
    onConfirm({
      type: 'nominal',
      value: 0,
      calculatedDiscount: 0,
    });
  };

  // Quick percentage buttons
  const quickPercentages = [5, 10, 15, 20];

  const handleQuickPercentage = (percent: number) => {
    setDiscountType('percent');
    setDiscountValue(percent.toString());
    setError('');
  };

  // Handle keyboard shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!open) return;
      
      if (e.key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
      {/* Backdrop */}
      <div 
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      
      {/* Dialog */}
      <div className="relative bg-[#fdfbf7] rounded-xl shadow-xl w-full max-w-sm overflow-hidden animate-fade-in">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-gray-200">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Diskon Total</h2>
            <p className="text-sm text-gray-500">Diskon untuk seluruh transaksi</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-gray-400 hover:text-gray-600 hover:bg-[#ece8df] rounded-lg transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Content */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Subtotal Info */}
          <div className="p-3 bg-[#f5f2ec] rounded-lg">
            <div className="flex justify-between text-sm">
              <span className="text-gray-600">Subtotal</span>
              <span className="font-semibold text-gray-900 tabular-nums">{formatRupiah(subtotal)}</span>
            </div>
          </div>

          {/* Quick Percentage Buttons */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Diskon Cepat
            </label>
            <div className="grid grid-cols-4 gap-2">
              {quickPercentages.map((percent) => (
                <button
                  key={percent}
                  type="button"
                  onClick={() => handleQuickPercentage(percent)}
                  className={cn(
                    'py-2 px-3 text-sm font-medium rounded-lg border transition-colors',
                    discountType === 'percent' && discountValue === percent.toString()
                      ? 'bg-primary text-white border-primary'
                      : 'bg-[#fdfbf7] text-gray-700 border-gray-200 hover:border-primary hover:text-primary'
                  )}
                >
                  {percent}%
                </button>
              ))}
            </div>
          </div>

          {/* Discount Type Toggle */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Atau Input Manual
            </label>
            <div className="flex rounded-lg bg-[#ece8df] p-1">
              <button
                type="button"
                onClick={() => {
                  setDiscountType('nominal');
                  setDiscountValue('');
                  setError('');
                }}
                className={cn(
                  'flex-1 flex items-center justify-center gap-2 py-2 px-3 text-sm font-medium rounded-md transition-colors',
                  discountType === 'nominal'
                    ? 'bg-[#fdfbf7] text-gray-900 shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                )}
              >
                <DollarSign className="h-4 w-4" />
                Nominal
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscountType('percent');
                  setDiscountValue('');
                  setError('');
                }}
                className={cn(
                  'flex-1 flex items-center justify-center gap-2 py-2 px-3 text-sm font-medium rounded-md transition-colors',
                  discountType === 'percent'
                    ? 'bg-[#fdfbf7] text-gray-900 shadow-sm'
                    : 'text-gray-600 hover:text-gray-900'
                )}
              >
                <Percent className="h-4 w-4" />
                Persen
              </button>
            </div>
          </div>

          {/* Discount Value Input */}
          <div>
            <label htmlFor="total-discount-value" className="block text-sm font-medium text-gray-700 mb-1.5">
              {discountType === 'nominal' ? 'Nominal Diskon' : 'Persentase Diskon'}
            </label>
            <div className="relative">
              {discountType === 'nominal' ? (
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-gray-500">Rp</span>
              ) : (
                <Percent className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
              )}
              <input
                ref={inputRef}
                id="total-discount-value"
                type="text"
                value={discountType === 'nominal' && discountValue 
                  ? formatRupiah(parseRupiah(discountValue), { showSymbol: false }) 
                  : discountValue
                }
                onChange={(e) => {
                  if (discountType === 'nominal') {
                    const value = e.target.value.replace(/\D/g, '');
                    setDiscountValue(value);
                  } else {
                    const value = e.target.value.replace(/[^\d.]/g, '');
                    setDiscountValue(value);
                  }
                  setError('');
                }}
                placeholder={discountType === 'nominal' ? '0' : '0'}
                className={cn(
                  'w-full py-2.5 border rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary tabular-nums',
                  discountType === 'nominal' ? 'pl-9 pr-3' : 'pl-3 pr-9',
                  error ? 'border-red-500' : 'border-gray-300'
                )}
              />
            </div>
            {error && (
              <p className="mt-1 text-sm text-red-600">{error}</p>
            )}
          </div>

          {/* Preview */}
          {calculatedDiscount > 0 && (
            <div className="p-3 bg-green-50 border border-green-200 rounded-lg">
              <div className="flex justify-between text-sm">
                <span className="text-green-700">Diskon</span>
                <span className="font-medium text-green-700 tabular-nums">
                  -{formatRupiah(calculatedDiscount)}
                </span>
              </div>
              <div className="flex justify-between text-sm mt-1 pt-1 border-t border-green-200">
                <span className="text-green-800 font-medium">Total setelah diskon</span>
                <span className="font-bold text-green-800 tabular-nums">
                  {formatRupiah(totalAfterDiscount)}
                </span>
              </div>
            </div>
          )}
        </form>

        {/* Footer */}
        <div className="px-6 py-4 bg-[#f5f2ec] border-t border-gray-200 flex gap-3">
          {currentDiscount > 0 && (
            <button
              type="button"
              onClick={handleRemoveDiscount}
              className="px-4 py-2.5 text-sm font-medium text-red-600 bg-[#fdfbf7] border border-red-200 rounded-lg hover:bg-red-50 transition-colors"
            >
              Hapus
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className={cn(
              'px-4 py-2.5 text-sm font-medium text-gray-700 bg-[#fdfbf7] border border-gray-300 rounded-lg hover:bg-[#f5f2ec] transition-colors',
              currentDiscount > 0 ? '' : 'flex-1'
            )}
          >
            Batal
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-primary rounded-lg hover:bg-primary/90 transition-colors"
          >
            Terapkan Diskon
          </button>
        </div>
      </div>
    </div>
  );
}
