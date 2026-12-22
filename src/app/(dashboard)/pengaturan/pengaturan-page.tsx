'use client';

import { useState, useEffect, useRef } from 'react';
import Image from 'next/image';
import {
  Store,
  Printer,
  CreditCard,
  QrCode,
  Loader2,
  Save,
  Plus,
  Trash2,
  Receipt,
  Upload,
  CheckCircle2,
  Tags,
} from 'lucide-react';
import { useSettings, useUpdateSettings } from '@/hooks/use-api';
import { toast } from 'sonner';
import type { RekeningBank } from '@/lib/api';
import { PengaturanHargaTab } from '@/components/pengaturan/pengaturan-harga-tab';

type Tab = 'toko' | 'struk' | 'pembayaran' | 'harga';

const BANK_OPTIONS = [
  'BCA',
  'BNI',
  'BRI',
  'Mandiri',
  'BSI',
  'CIMB Niaga',
  'Danamon',
  'Permata',
  'OCBC NISP',
  'Lainnya',
];

export function PengaturanPage() {
  const [activeTab, setActiveTab] = useState<Tab>('toko');

  // Form states
  const [namaToko, setNamaToko] = useState('');
  const [alamat, setAlamat] = useState('');
  const [telepon, setTelepon] = useState('');
  const [email, setEmail] = useState('');
  const [footerStruk, setFooterStruk] = useState('');
  const [printerSize, setPrinterSize] = useState<'58mm' | '80mm'>('58mm');
  const [receiptFont, setReceiptFont] = useState<'monospace' | 'sans' | 'serif'>('monospace');
  const [receiptTextScale, setReceiptTextScale] = useState(1);
  const [autoPrintStruk, setAutoPrintStruk] = useState(false);
  const [autoLogoutMenit, setAutoLogoutMenit] = useState(30);
  const [rekeningBank, setRekeningBank] = useState<RekeningBank[]>([]);
  const [qrisImage, setQrisImage] = useState<string | null>(null);

  // Upload QRIS
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingQris, setIsUploadingQris] = useState(false);
  const [confirmDeleteRek, setConfirmDeleteRek] = useState<string | null>(null);

  // New rekening form
  const [showAddRekening, setShowAddRekening] = useState(false);
  const [newBank, setNewBank] = useState('BCA');
  const [newNoRekening, setNewNoRekening] = useState('');
  const [newAtasNama, setNewAtasNama] = useState('');

  // Fetch settings
  const { data: settings, isLoading } = useSettings();
  const updateMutation = useUpdateSettings();

  // Ada perubahan yang belum disimpan?
  const isDirty = Boolean(
    settings &&
      (namaToko !== (settings.namaToko || '') ||
        alamat !== (settings.alamat || '') ||
        telepon !== (settings.telepon || '') ||
        email !== (settings.email || '') ||
        footerStruk !== (settings.footerStruk || '') ||
        printerSize !== (settings.printerSize || '58mm') ||
        receiptFont !== ((settings as { receiptFont?: 'monospace' | 'sans' | 'serif' }).receiptFont || 'monospace') ||
        receiptTextScale !== ((settings as { receiptTextScale?: number }).receiptTextScale || 1) ||
        autoPrintStruk !== Boolean((settings as { autoPrintStruk?: boolean }).autoPrintStruk) ||
        autoLogoutMenit !== (settings.autoLogoutMenit || 30) ||
        (qrisImage || '') !== (settings.qrisImage || '') ||
        JSON.stringify(rekeningBank) !== JSON.stringify(settings.rekeningBank || []))
  );

  const handleUploadQris = async (file: File) => {
    setIsUploadingQris(true);
    try {
      const body = new FormData();
      body.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body });
      const json = await res.json();
      if (!res.ok || !json?.success) {
        throw new Error(json?.error?.message || 'Gagal mengunggah gambar');
      }
      setQrisImage(json.data.url);
      toast.success('Gambar QRIS siap, tekan Simpan Pengaturan');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal mengunggah gambar');
    } finally {
      setIsUploadingQris(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  // Populate form when data loaded
  useEffect(() => {
    if (settings) {
      setNamaToko(settings.namaToko || '');
      setAlamat(settings.alamat || '');
      setTelepon(settings.telepon || '');
      setEmail(settings.email || '');
      setFooterStruk(settings.footerStruk || '');
      setPrinterSize(settings.printerSize || '58mm');
      setReceiptFont((settings as { receiptFont?: 'monospace' | 'sans' | 'serif' }).receiptFont || 'monospace');
      setReceiptTextScale((settings as { receiptTextScale?: number }).receiptTextScale || 1);
      setAutoPrintStruk(Boolean((settings as { autoPrintStruk?: boolean }).autoPrintStruk));
      setAutoLogoutMenit(settings.autoLogoutMenit || 30);
      setRekeningBank(settings.rekeningBank || []);
      setQrisImage(settings.qrisImage || null);
    }
  }, [settings]);

  const handleSave = async () => {
    if (!namaToko.trim()) {
      toast.error('Nama toko harus diisi');
      return;
    }

    try {
      await updateMutation.mutateAsync({
        namaToko,
        alamat,
        telepon,
        email,
        footerStruk,
        printerSize,
        receiptFont,
        receiptTextScale,
        autoPrintStruk,
        autoLogoutMenit,
        rekeningBank,
        qrisImage,
      });
      toast.success('Pengaturan berhasil disimpan');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menyimpan pengaturan');
    }
  };

  const handleAddRekening = () => {
    const noRek = newNoRekening.replace(/[^0-9]/g, '');
    if (!noRek || !newAtasNama.trim()) {
      toast.error('Lengkapi nomor rekening dan atas nama');
      return;
    }
    if (noRek.length < 6) {
      toast.error('Nomor rekening minimal 6 digit');
      return;
    }
    if (rekeningBank.some((r) => r.noRekening === noRek)) {
      toast.error('Nomor rekening sudah terdaftar');
      return;
    }

    const newRekening: RekeningBank = {
      id: `rek-${Date.now()}`,
      bank: newBank,
      noRekening: noRek,
      atasNama: newAtasNama,
    };

    setRekeningBank([...rekeningBank, newRekening]);
    setNewBank('BCA');
    setNewNoRekening('');
    setNewAtasNama('');
    setShowAddRekening(false);
  };

  const handleDeleteRekening = (id: string) => {
    setRekeningBank(rekeningBank.filter((r) => r.id !== id));
  };

  const tabs = [
    { id: 'toko' as Tab, label: 'Profil Toko', icon: Store },
    { id: 'harga' as Tab, label: 'Tingkatan Harga', icon: Tags },
    { id: 'struk' as Tab, label: 'Struk & Printer', icon: Receipt },
    { id: 'pembayaran' as Tab, label: 'Pembayaran', icon: CreditCard },
  ];

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 text-primary animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Pengaturan</h1>
          <p className="text-sm text-gray-500 mt-1">Kelola pengaturan toko dan aplikasi</p>
        </div>
        <div className="flex items-center gap-3">
          {isDirty && !updateMutation.isPending && (
            <span className="hidden items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 sm:inline-flex">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Belum disimpan
            </span>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={updateMutation.isPending}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-primary px-4 text-sm font-medium text-white transition-colors hover:bg-primary/90 disabled:opacity-50"
          >
            {updateMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : isDirty ? (
              <Save className="h-4 w-4" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            Simpan Pengaturan
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="scrollbar-thin -mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:gap-4 sm:px-0">
          {tabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap border-b-2 px-2 pb-3 text-xs font-medium transition-colors sm:px-1 sm:text-sm ${
                activeTab === tab.id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-gray-500 hover:text-gray-700'
              }`}
            >
              <tab.icon className="h-4 w-4" />
              {tab.label}
            </button>
          ))}
        </nav>
      </div>

      {/* Tab Content */}
      <div className="rounded-xl border border-gray-200 bg-[#fdfbf7] pb-4">
        {/* Profil Toko Tab */}
        {activeTab === 'toko' && (
          <div className="p-6 space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Nama Toko */}
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Nama Toko <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={namaToko}
                  onChange={(e) => setNamaToko(e.target.value)}
                  placeholder="Contoh: Toko Sembako Jaya"
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              {/* Alamat */}
              <div className="md:col-span-2">
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Alamat
                </label>
                <textarea
                  value={alamat}
                  onChange={(e) => setAlamat(e.target.value)}
                  placeholder="Alamat lengkap toko"
                  rows={2}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
                />
              </div>

              {/* Telepon */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Telepon / WhatsApp
                </label>
                <input
                  type="tel"
                  value={telepon}
                  onChange={(e) => setTelepon(e.target.value)}
                  placeholder="08xxxxxxxxxx"
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              {/* Email */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Email
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="toko@email.com"
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              {/* Auto Logout */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Auto Logout (menit)
                </label>
                <input
                  type="number"
                  value={autoLogoutMenit}
                  onChange={(e) => setAutoLogoutMenit(parseInt(e.target.value) || 30)}
                  min={5}
                  max={120}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
                <p className="text-xs text-gray-400 mt-1">
                  Logout otomatis jika tidak aktif
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Tingkatan Harga Tab */}
        {activeTab === 'harga' && <PengaturanHargaTab />}

        {/* Struk & Printer Tab */}
        {activeTab === 'struk' && (
          <div className="p-6 space-y-6">
            {/* Printer Size */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Ukuran Printer Thermal
              </label>
              <div className="flex gap-4">
                {(['58mm', '80mm'] as const).map((size) => (
                  <button
                    key={size}
                    type="button"
                    onClick={() => setPrinterSize(size)}
                    className={`flex-1 max-w-[150px] py-3 px-4 rounded-lg border-2 transition-colors ${
                      printerSize === size
                        ? 'border-primary bg-primary/5 text-primary'
                        : 'border-gray-200 text-gray-600 hover:border-gray-300'
                    }`}
                  >
                    <Printer className="h-6 w-6 mx-auto mb-2" />
                    <p className="font-medium">{size}</p>
                  </button>
                ))}
              </div>
            </div>

            {/* Font & skala teks struk (khusus cetak lewat browser/PDF) */}
            <div className="space-y-4 rounded-lg border border-gray-200 p-4">
              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Font Struk (cetak browser/PDF)
                </label>
                <div className="flex gap-2">
                  {([
                    { value: 'monospace', label: 'Mono ( thermal )' },
                    { value: 'sans', label: 'Sans ( modern )' },
                    { value: 'serif', label: 'Serif ( klasik )' },
                  ] as const).map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setReceiptFont(opt.value)}
                      className={`flex-1 rounded-lg border-2 px-3 py-2 text-xs font-medium transition-colors ${
                        receiptFont === opt.value
                          ? 'border-primary bg-primary/5 text-primary'
                          : 'border-gray-200 text-gray-600 hover:border-gray-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  Mono paling tajam untuk printer thermal; Sans lebih halus untuk PDF.
                </p>
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Ukuran Teks Struk: {receiptTextScale.toFixed(2)}x
                </label>
                <input
                  type="range"
                  min="0.75"
                  max="2"
                  step="0.05"
                  value={receiptTextScale}
                  onChange={(e) => setReceiptTextScale(Number(e.target.value))}
                  className="w-full accent-primary"
                />
                <div className="mt-1 flex justify-between text-xs text-gray-500">
                  <span>Kecil (0.75x)</span>
                  <span>Normal (1x)</span>
                  <span>Besar (2x)</span>
                </div>
                <p className="mt-1 text-xs text-gray-500">
                  Naikkan bila hasil cetak thermal terasa terlalu kecil. Pratinjau struk ikut berubah.
                </p>
              </div>
            </div>

            {/* Cetak otomatis setelah transaksi berhasil */}
            <div className="flex items-start justify-between gap-4 rounded-lg border border-gray-200 p-4">
              <div>
                <p className="text-sm font-medium text-gray-700">Cetak Otomatis Resi</p>
                <p className="mt-0.5 text-xs text-gray-500">
                  Saat transaksi berhasil, resi langsung dikirim ke printer (thermal di aplikasi
                  Android, atau dialog cetak browser) tanpa menekan tombol cetak.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={autoPrintStruk}
                aria-label="Cetak otomatis resi"
                onClick={() => setAutoPrintStruk((v) => !v)}
                className={`relative mt-1 inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${
                  autoPrintStruk ? 'bg-primary' : 'bg-gray-300'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full bg-[#fdfbf7] shadow transition-transform ${
                    autoPrintStruk ? 'translate-x-[22px]' : 'translate-x-0.5'
                  }`}
                />
              </button>
            </div>

            {/* Footer Struk */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Pesan di Footer Struk
              </label>
              <textarea
                value={footerStruk}
                onChange={(e) => setFooterStruk(e.target.value)}
                placeholder="Contoh: Terima kasih telah berbelanja. Barang yang sudah dibeli tidak dapat dikembalikan."
                rows={3}
                className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary resize-none"
              />
              <p className="text-xs text-gray-400 mt-1">
                Pesan ini akan muncul di bagian bawah struk
              </p>
            </div>

            {/* Struk Preview */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Preview Struk
              </label>
              <div className="bg-[#ece8df] rounded-lg p-4 max-w-[300px]">
                <div className="bg-[#fdfbf7] p-4 font-mono text-xs shadow">
                  <div className="text-center mb-3">
                    <p className="font-bold text-sm">{namaToko || 'Nama Toko'}</p>
                    {alamat && <p className="text-[10px]">{alamat}</p>}
                    {telepon && <p className="text-[10px]">{telepon}</p>}
                  </div>
                  <div className="border-t border-dashed border-gray-300 my-2" />
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span>Produk Contoh</span>
                      <span>10.000</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Produk Lain x2</span>
                      <span>20.000</span>
                    </div>
                  </div>
                  <div className="border-t border-dashed border-gray-300 my-2" />
                  <div className="flex justify-between font-bold">
                    <span>TOTAL</span>
                    <span>30.000</span>
                  </div>
                  <div className="border-t border-dashed border-gray-300 my-2" />
                  <p className="text-center text-[10px] text-gray-500">
                    {footerStruk || 'Terima kasih'}
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Pembayaran Tab */}
        {activeTab === 'pembayaran' && (
          <div className="p-6 space-y-6">
            {/* Rekening Bank */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <label className="text-sm font-medium text-gray-700">
                  Rekening Bank
                </label>
                <button
                  type="button"
                  onClick={() => setShowAddRekening(true)}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/5 px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/10"
                >
                  <Plus className="h-4 w-4" />
                  Tambah Rekening
                </button>
              </div>

              {rekeningBank.length === 0 ? (
                <div className="bg-[#f5f2ec] rounded-lg p-6 text-center">
                  <CreditCard className="mx-auto mb-2 h-10 w-10 text-gray-400" />
                  <p className="text-sm text-gray-500">Belum ada rekening bank</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {rekeningBank.map((rek) => (
                    <div
                      key={rek.id}
                      className="flex items-center justify-between p-4 bg-[#f5f2ec] rounded-lg"
                    >
                      <div>
                        <p className="font-medium text-gray-900">{rek.bank}</p>
                        <p className="text-sm text-gray-600">{rek.noRekening}</p>
                        <p className="text-xs text-gray-400">a.n. {rek.atasNama}</p>
                      </div>
                      {confirmDeleteRek === rek.id ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              handleDeleteRekening(rek.id);
                              setConfirmDeleteRek(null);
                            }}
                            className="rounded-lg bg-red-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-600"
                          >
                            Hapus
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteRek(null)}
                            className="rounded-lg px-2 py-1.5 text-xs text-gray-500 hover:bg-[#ece8df]"
                          >
                            Batal
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteRek(rek.id)}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-red-500 hover:bg-red-50"
                          aria-label={`Hapus rekening ${rek.bank}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}

              {/* Add Rekening Form */}
              {showAddRekening && (
                <div className="mt-4 p-4 border border-gray-200 rounded-lg bg-[#fdfbf7]">
                  <h4 className="font-medium text-gray-900 mb-3">Tambah Rekening Baru</h4>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Bank</label>
                      <select
                        value={newBank}
                        onChange={(e) => setNewBank(e.target.value)}
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                      >
                        {BANK_OPTIONS.map((bank) => (
                          <option key={bank} value={bank}>
                            {bank}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">No. Rekening</label>
                      <input
                        type="text"
                        value={newNoRekening}
                        inputMode="numeric"
                        onChange={(e) => setNewNoRekening(e.target.value.replace(/[^0-9]/g, ''))}
                        placeholder="1234567890"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-gray-500 mb-1">Atas Nama</label>
                      <input
                        type="text"
                        value={newAtasNama}
                        onChange={(e) => setNewAtasNama(e.target.value)}
                        placeholder="Nama pemilik rekening"
                        className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2 mt-4">
                    <button
                      type="button"
                      onClick={() => setShowAddRekening(false)}
                      className="px-3 py-1.5 text-sm text-gray-600 hover:bg-[#ece8df] rounded-lg"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      onClick={handleAddRekening}
                      className="px-3 py-1.5 text-sm bg-primary text-white rounded-lg hover:bg-primary/90"
                    >
                      Tambah
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* QRIS */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">Gambar QRIS</label>
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                <div className="relative flex h-44 w-full shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-gray-300 bg-[#f5f2ec] sm:h-40 sm:w-40">
                  {qrisImage ? (
                    <Image src={qrisImage} alt="QRIS" fill className="object-contain p-2" unoptimized />
                  ) : (
                    <div className="text-center">
                      <QrCode className="mx-auto h-10 w-10 text-gray-400" />
                      <p className="mt-1 text-[11px] text-gray-400">Belum ada gambar</p>
                    </div>
                  )}
                </div>
                <div className="flex-1">
                  <p className="text-sm text-gray-600">
                    Foto atau screenshot QRIS toko. Gambar ini muncul di layar kasir saat
                    pelanggan memilih bayar QRIS.
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleUploadQris(file);
                    }}
                  />
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingQris}
                      className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-primary/40 bg-primary/5 px-4 text-sm font-medium text-primary transition-colors hover:bg-primary/10 disabled:opacity-50"
                    >
                      {isUploadingQris ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Upload className="h-4 w-4" />
                      )}
                      {qrisImage ? 'Ganti gambar' : 'Pilih gambar QRIS'}
                    </button>
                    {qrisImage && (
                      <button
                        type="button"
                        onClick={() => setQrisImage(null)}
                        className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-gray-200 px-4 text-sm font-medium text-gray-600 transition-colors hover:bg-[#f5f2ec]"
                      >
                        <Trash2 className="h-4 w-4" />
                        Hapus
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-xs text-gray-400">
                    Format PNG, JPG, atau WEBP. Maksimal 2 MB. Jangan lupa tekan Simpan Pengaturan.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Save Button Bottom (Mobile) */}
      <div className="sm:hidden">
        <button
          type="button"
          onClick={handleSave}
          disabled={updateMutation.isPending}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors text-sm font-medium disabled:opacity-50"
        >
          {updateMutation.isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Simpan Pengaturan
        </button>
      </div>
    </div>
  );
}
