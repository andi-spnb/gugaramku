import { NextRequest, NextResponse } from 'next/server';
import type { Prisma } from '@prisma/client';
import prisma from '@/lib/db/prisma';
import { withTransactionRetry } from '@/lib/db/retry';
import { requireAuth } from '@/lib/api-auth';
import { parseBody } from '@/lib/validation/parse';
import { createTransactionSchema } from '@/lib/validation/schemas';
import { getH2Price } from '@/lib/constants/price-levels';
import type { ApiResponse, TransaksiWithDetails } from '@/types';
import { MetodeBayar, StatusTransaksi, StatusSync, Role, KategoriPelanggan } from '@/types';
import { logActivity } from '@/lib/audit-log';
import { tolakBilaBerhenti } from '@/lib/langganan/data';

// Force dynamic rendering for API routes
export const dynamic = 'force-dynamic';

// Include lengkap untuk membaca transaksi beserta relasinya (dipakai create & idempotency check)
const transaksiFullInclude: Prisma.TransaksiInclude = {
  cabang: true,
  kasir: {
    select: {
      id: true,
      nama: true,
      email: true,
      role: true,
      cabangId: true,
      isActive: true,
      lastLogin: true,
      createdAt: true,
      updatedAt: true,
    },
  },
  pelanggan: true,
  detailTransaksi: true,
};

function validationError(
  message: string,
  details?: Array<{ field: string; message: string }>
): NextResponse {
  const response: ApiResponse<null> = {
    success: false,
    error: {
      code: 'VALIDATION_ERROR',
      message,
      details,
    },
  };
  return NextResponse.json(response, { status: 400 });
}

// POST /api/transactions - Create new transaction
export async function POST(request: NextRequest) {
  try {
    // Autentikasi: identitas kasir & cabang diambil dari session, bukan body
    const authResult = await requireAuth();
    if (!authResult.ok) return authResult.response;
    const sessionUser = authResult.user;

    const cabangId = sessionUser.cabangId;
    const kasirId = sessionUser.id;

    if (!cabangId) {
      return validationError(
        'Akun ini belum ditempatkan pada cabang mana pun, jadi transaksi tidak bisa disimpan. ' +
          'Minta Owner mengisi cabang akun Anda di menu Karyawan.'
      );
    }

    const rawBody: unknown = await request.json();

    // Validasi shape input via Zod
    const parsed = parseBody(createTransactionSchema, rawBody);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    const ditolak = await tolakBilaBerhenti(body.clientRef);
    if (ditolak) return ditolak;

    // Ambil harga resmi dari database untuk item non-quick-sale
    const satuanIds = body.items
      .filter((i) => !i.isQuickSale && i.produkSatuanId)
      .map((i) => i.produkSatuanId as string);

    const satuanRecords = satuanIds.length
      ? await prisma.produkSatuan.findMany({
          where: { id: { in: satuanIds } },
          include: { produk: true },
        })
      : [];
    const satuanMap = new Map(satuanRecords.map((s) => [s.id, s]));

    const tingkat = Number(body.tingkatHarga) || 1;

    // Total qty satuan dasar per produk dalam transaksi ini (untuk evaluasi
    // H1 grosir: 1 pack = 6 pcs dihitung 6, bukan 1).
    const qtyDasarPerProduk = new Map<string, number>();
    for (const item of body.items) {
      if (item.isQuickSale || !item.produkSatuanId) continue;
      const satuan = satuanMap.get(item.produkSatuanId);
      if (!satuan) continue;
      const konversi = Number(satuan.konversi) || 1;
      const prev = qtyDasarPerProduk.get(satuan.produkId) ?? 0;
      qtyDasarPerProduk.set(satuan.produkId, prev + Number(item.jumlah) * konversi);
    }

    // Tingkat 5+: harga tersimpan di kolom JSON `hargaTingkat` ({"5": 25000}).
    // Fallback berantai: tingkat diminta -> tingkat lebih rendah -> harga4..harga1.
    const hargaUntukTingkat = (satuan: (typeof satuanRecords)[number], t: number): number => {
      if (t >= 5) {
        let map: Record<string, number> = {};
        try { map = satuan.hargaTingkat ? JSON.parse(satuan.hargaTingkat) : {}; } catch { map = {}; }
        for (let k = t; k >= 5; k--) {
          const v = map[String(k)];
          if (v !== undefined && v !== null && Number(v) > 0) return Number(v);
        }
        // fallback ke harga1-4
        for (let k = 4; k >= 1; k--) {
          const v = Number(satuan[`harga${k}` as 'harga1' | 'harga2' | 'harga3' | 'harga4']);
          if (v > 0) return v;
        }
        return 0;
      }
      const field = (t === 2 ? 'harga2' : t === 3 ? 'harga3' : t === 4 ? 'harga4' : 'harga1') as
        'harga1' | 'harga2' | 'harga3' | 'harga4';
      return Number(satuan[field]) || 0;
    };

    // Susun detail dengan harga dari database
    interface PreparedItem {
      produkId: string | null;
      produkSatuanId: string | null;
      namaBarang: string;
      barcode: string | null;
      jumlah: number;
      satuan: string;
      konversi: number;
      hargaModal: number;
      hargaJual: number;
      diskon: number;
      subtotal: number;
      laba: number;
      isQuickSale: boolean;
      tingkatHarga: number;
      qtyInBaseUnit: number;
    }

    let subtotal = 0;
    const detailItems: PreparedItem[] = [];

    for (const item of body.items) {
      if (item.isQuickSale) {
        // Quick sale: harga & modal dari client tetap dipakai (barang tak terdaftar)
        const hargaJual = Number(item.hargaJual);
        const hargaModal = Number(item.hargaModal) || 0;
        if (!Number.isFinite(hargaJual) || hargaJual < 0) {
          return validationError(`Harga quick sale untuk "${item.namaBarang}" tidak valid`);
        }
        if (!Number.isFinite(item.diskon) || item.diskon < 0 || item.diskon > hargaJual * item.jumlah) {
          return validationError(`Diskon untuk "${item.namaBarang}" tidak valid`);
        }
        const itemSubtotal = hargaJual * item.jumlah - item.diskon;
        subtotal += itemSubtotal;
        detailItems.push({
          produkId: null,
          produkSatuanId: null,
          namaBarang: item.namaBarang,
          barcode: item.barcode || null,
          jumlah: item.jumlah,
          satuan: item.satuan,
          konversi: item.konversi,
          hargaModal,
          hargaJual,
          diskon: item.diskon,
          subtotal: itemSubtotal,
          laba: (hargaJual - hargaModal) * item.jumlah - item.diskon,
          isQuickSale: true,
          tingkatHarga: tingkat,
          qtyInBaseUnit: 0,
        });
        continue;
      }

      const satuan = satuanMap.get(item.produkSatuanId as string);
      if (!satuan) {
        return validationError(`Satuan untuk "${item.namaBarang}" tidak ditemukan`);
      }

      // Harga resmi dari DB sesuai tingkat harga ASLI item (bukan tingkat global),
      // agar transaksi hasil resume hold tetap memakai level harga saat item ditambahkan.
      const itemTingkat = Number(item.tingkatHarga ?? tingkat) || 1;
      // H2: evaluasi tingkatan normal/grosir berdasarkan TOTAL qty dasar produk
      // ini dalam transaksi (lintas satuan, hasil konversi). Tingkat lain biasa.
      const totalQtyDasar = qtyDasarPerProduk.get(satuan.produkId) ?? 0;
      const hargaJual =
        itemTingkat === 2
          ? getH2Price(
              {
                harga2: Number(satuan.harga2) || 0,
                hargaGrosir: Number(satuan.hargaGrosir) || 0,
                minQtyGrosir: Number(satuan.minQtyGrosir) || 0,
              },
              totalQtyDasar
            )
          : hargaUntukTingkat(satuan, itemTingkat);
      // Modal per satuan: pakai modal khusus satuan bila terisi (> 0);
      // fallback rumus lama (modal produk x konversi) untuk data lama.
      const konversiSatuan = Number(satuan.konversi) || 1;
      const hargaModal =
        Number(satuan.hargaModal) > 0
          ? Number(satuan.hargaModal)
          : Number(satuan.produk.hargaModal) * konversiSatuan;
      const konversi = konversiSatuan;

      if (item.diskon > hargaJual * item.jumlah) {
        return validationError(`Diskon untuk "${item.namaBarang}" melebihi subtotal item`);
      }

      const itemSubtotal = hargaJual * item.jumlah - item.diskon;
      subtotal += itemSubtotal;
      detailItems.push({
        produkId: satuan.produkId,
        produkSatuanId: satuan.id,
        namaBarang: satuan.produk.nama,
        barcode: satuan.produk.barcode || null,
        jumlah: item.jumlah,
        satuan: satuan.namaSatuan,
        konversi,
        hargaModal,
        hargaJual,
        diskon: item.diskon,
        subtotal: itemSubtotal,
        laba: (hargaJual - hargaModal) * item.jumlah - item.diskon,
        isQuickSale: false,
        tingkatHarga: itemTingkat,
        qtyInBaseUnit: item.jumlah * konversi,
      });
    }

    const total = subtotal - body.diskonTotal;
    if (total < 0) {
      return validationError('Diskon total melebihi subtotal');
    }

    // Metode pembayaran & jumlah bayar sudah divalidasi schema (Zod)
    const metodeBayar = body.metodeBayar;
    if (metodeBayar === 'SPLIT') {
      return validationError('Metode pembayaran SPLIT belum didukung');
    }
    const jumlahBayar = body.jumlahBayar;

    // Semua metode non-HUTANG wajib lunas (TUNAI, QRIS, TRANSFER).
    // Tanpa ini, QRIS/TRANSFER Rp0 untuk barang ratusan ribu tercatat "lunas".
    if (metodeBayar !== 'HUTANG' && jumlahBayar < total) {
      return validationError('Jumlah bayar kurang dari total');
    }

    const kembalian = metodeBayar === 'TUNAI' ? jumlahBayar - total : 0;

    // HUTANG wajib pelanggan
    if (metodeBayar === 'HUTANG' && !body.pelangganId) {
      return validationError('Pembayaran HUTANG wajib memilih pelanggan');
    }

    // Buat transaksi atomik (dengan retry P2002 untuk nomor bentrok antar kasir)
    const result = await withTransactionRetry(async (tx) => {
      // IDEMPOTENSI (retry offline): payload dengan clientRef yang sama hanya
      // diproses sekali. Retry setelah timeout/network error tidak membuat
      // transaksi ganda dan tidak memotong stok dua kali.
      const clientRef = body.clientRef || null;
      if (clientRef) {
        const existing = await tx.transaksi.findUnique({
          where: { clientRef },
          include: transaksiFullInclude,
        });
        if (existing) return existing;
      }

      // Cek limit hutang pelanggan (di dalam transaction)
      if (metodeBayar === 'HUTANG' && body.pelangganId) {
        const pelanggan = await tx.pelanggan.findUnique({
          where: { id: body.pelangganId },
        });
        if (!pelanggan || !pelanggan.isActive) {
          throw new Error('PELANGGAN_TIDAK_VALID');
        }
        const hutangAktif = await tx.hutang.aggregate({
          where: { pelangganId: body.pelangganId, status: 'BELUM_LUNAS' },
          _sum: { sisa: true },
        });
        const totalHutang = Number(hutangAktif._sum.sisa || 0) + total;
        if (Number(pelanggan.maxHutang) > 0 && totalHutang > Number(pelanggan.maxHutang)) {
          throw new Error('LIMIT_HUTANG_TERLAMPAUI');
        }
      }

      // Cek & kurangi stok secara atomik (tahan race condition antar kasir)
      for (const item of detailItems) {
        if (item.isQuickSale || !item.produkId) continue;

        // Stok tidak terbatas: owner belum pernah input stok awal -> stok
        // tidak dilakukan, jualan tetap boleh sampai owner input stok pertama.
        const stokRow = await tx.stok.findUnique({
          where: { produkId_cabangId: { produkId: item.produkId, cabangId } },
          select: { stokTidakTerbatas: true },
        });
        if (stokRow?.stokTidakTerbatas) continue;

        const updated = await tx.stok.updateMany({
          where: {
            produkId: item.produkId,
            cabangId,
            jumlah: { gte: item.qtyInBaseUnit },
          },
          data: {
            jumlah: { decrement: item.qtyInBaseUnit },
          },
        });

        if (updated.count === 0) {
          throw new Error(`STOK_TIDAK_CUKUP:${item.namaBarang}`);
        }
      }

      // Generate nomor di dalam transaction
      // PENTING: dateStr & rentang hari HARUS memakai basis waktu yang sama (lokal),
      // jika tidak nomor bisa bertabrakan (mis. dini hari WIB = tanggal UTC kemarin).
      const today = new Date();
      const yyyy = today.getFullYear();
      const mm = String(today.getMonth() + 1).padStart(2, '0');
      const dd = String(today.getDate()).padStart(2, '0');
      const dateStr = `${yyyy}${mm}${dd}`;
      const startOfDay = new Date(yyyy, today.getMonth(), today.getDate());
      const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

      // Ambil nomor terakhir hari ini (bukan count) agar tidak tabrakan
      // bila ada transaksi yang dihapus / nomor tidak berurutan.
      const lastToday = await tx.transaksi.findFirst({
        where: { cabangId, nomor: { startsWith: `TRX-${dateStr}-` } },
        orderBy: { nomor: 'desc' },
        select: { nomor: true },
      });
      const lastSeq = lastToday ? parseInt(lastToday.nomor.split('-').pop() || '0', 10) : 0;
      const nomor = `TRX-${dateStr}-${String((Number.isNaN(lastSeq) ? 0 : lastSeq) + 1).padStart(4, '0')}`;

      // Create main transaction
      const transaksi = await tx.transaksi.create({
        data: {
          nomor,
          cabangId,
          kasirId,
          pelangganId: body.pelangganId || null,
          clientRef,
          tanggal: new Date(),
          tingkatHarga: tingkat,
          subtotal,
          diskon: body.diskonTotal,
          total,
          metodeBayar,
          jumlahBayar,
          kembalian,
          catatan: body.catatan || null,
          status: 'SELESAI' as StatusTransaksi,
          statusSync: 'SYNCED',
          detailTransaksi: {
            create: detailItems.map(({ qtyInBaseUnit: _q, ...rest }) => rest),
          },
        },
        include: transaksiFullInclude,
      });

      // Catat mutasi stok (jumlahSebelum/Sesudah dibaca ulang di dalam tx)
      for (const item of detailItems) {
        if (item.isQuickSale || !item.produkId) continue;

        const currentStock = await tx.stok.findFirst({
          where: { produkId: item.produkId, cabangId },
        });

        // Stok tidak terbatas: tidak ada pergerakan stok yang dicatat
        // (stok memang belum dilakukan oleh owner).
        if (currentStock?.stokTidakTerbatas) continue;

        if (currentStock) {
          await tx.stokMutasi.create({
            data: {
              produkId: item.produkId,
              cabangId,
              jumlah: -item.qtyInBaseUnit,
              jumlahSebelum: Number(currentStock.jumlah) + item.qtyInBaseUnit,
              jumlahSesudah: Number(currentStock.jumlah),
              tipe: 'KELUAR',
              referensiTipe: 'TRANSAKSI',
              referensiId: transaksi.id,
              keterangan: `Penjualan ${nomor}`,
              userId: kasirId,
            },
          });
        }
      }

      // Kas masuk untuk pembayaran tunai
      if (metodeBayar === 'TUNAI') {
        const kas = await tx.kas.findUnique({
          where: { cabangId },
        });

        if (kas) {
          // Increment atomik: dua penjualan bersamaan tidak saling menimpa saldo
          // (read-then-write lama bisa menghilangkan satu penjualan dari saldo)
          const updatedKas = await tx.kas.update({
            where: { cabangId },
            data: { saldo: { increment: total } },
          });
          const saldoSesudah = Number(updatedKas.saldo);
          const saldoSebelum = saldoSesudah - total;

          await tx.kasMutasi.create({
            data: {
              cabangId,
              jenis: 'MASUK',
              kategori: 'PENJUALAN',
              nominal: total,
              saldoSebelum,
              saldoSesudah,
              keterangan: `Penjualan ${nomor}`,
              referensiTipe: 'TRANSAKSI',
              referensiId: transaksi.id,
              userId: kasirId,
            },
          });
        }
      }

      // Catat hutang
      if (metodeBayar === 'HUTANG' && body.pelangganId) {
        await tx.hutang.create({
          data: {
            transaksiId: transaksi.id,
            pelangganId: body.pelangganId,
            jumlah: total,
            sisa: total,
            status: 'BELUM_LUNAS',
          },
        });
      }

      return transaksi;
    });

    await logActivity({
      userId: authResult.user.id,
      aksi: 'TRANSAKSI_CREATE',
      tabel: 'transaksi',
      recordId: result.id,
      dataBaru: { nomor: result.nomor, metodeBayar: result.metodeBayar, total: Number(result.total) },
      request,
    });

    // Transform response
    const transformedResult: TransaksiWithDetails = {
      id: result.id,
      nomor: result.nomor,
      cabangId: result.cabangId,
      kasirId: result.kasirId,
      pelangganId: result.pelangganId,
      tanggal: result.tanggal,
      tingkatHarga: result.tingkatHarga,
      subtotal: Number(result.subtotal),
      diskon: Number(result.diskon),
      total: Number(result.total),
      metodeBayar: result.metodeBayar as MetodeBayar,
      jumlahBayar: Number(result.jumlahBayar),
      kembalian: Number(result.kembalian),
      catatan: result.catatan,
      status: result.status as StatusTransaksi,
      statusSync: result.statusSync as StatusSync,
      deviceId: result.deviceId,
      createdAt: result.createdAt,
      updatedAt: result.updatedAt,
      cabang: result.cabang ? {
        id: result.cabang.id,
        kode: result.cabang.kode,
        nama: result.cabang.nama,
        alamat: result.cabang.alamat,
        telepon: result.cabang.telepon,
        isActive: result.cabang.isActive,
        createdAt: result.cabang.createdAt,
        updatedAt: result.cabang.updatedAt,
      } : undefined,
      kasir: {
        id: result.kasir.id,
        nama: result.kasir.nama,
        email: result.kasir.email,
        role: result.kasir.role as Role,
        cabangId: result.kasir.cabangId,
        isActive: result.kasir.isActive,
        lastLogin: result.kasir.lastLogin,
        createdAt: result.kasir.createdAt,
        updatedAt: result.kasir.updatedAt,
      },
      pelanggan: result.pelanggan ? {
        id: result.pelanggan.id,
        nama: result.pelanggan.nama,
        telepon: result.pelanggan.telepon,
        alamat: result.pelanggan.alamat,
        kategori: result.pelanggan.kategori as KategoriPelanggan,
        maxHutang: Number(result.pelanggan.maxHutang),
        totalBelanja: Number(result.pelanggan.totalBelanja),
        catatan: result.pelanggan.catatan,
        isActive: result.pelanggan.isActive,
        createdAt: result.pelanggan.createdAt,
        updatedAt: result.pelanggan.updatedAt,
      } : null,
      detailTransaksi: result.detailTransaksi.map((d) => ({
        id: d.id,
        transaksiId: d.transaksiId,
        produkId: d.produkId,
        produkSatuanId: d.produkSatuanId,
        namaBarang: d.namaBarang,
        barcode: d.barcode,
        jumlah: Number(d.jumlah),
        satuan: d.satuan,
        konversi: Number(d.konversi),
        hargaModal: Number(d.hargaModal),
        hargaJual: Number(d.hargaJual),
        tingkatHarga: d.tingkatHarga,
        diskon: Number(d.diskon),
        subtotal: Number(d.subtotal),
        laba: Number(d.laba),
        isQuickSale: d.isQuickSale,
        createdAt: d.createdAt,
      })),
    };

    const response: ApiResponse<TransaksiWithDetails> = {
      success: true,
      data: transformedResult,
      message: 'Transaksi berhasil disimpan',
    };

    return NextResponse.json(response, { status: 201 });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message.startsWith('STOK_TIDAK_CUKUP:')) {
        const nama = error.message.split(':')[1];
        const response: ApiResponse<null> = {
          success: false,
          error: { code: 'STOCK_INSUFFICIENT', message: `Stok tidak cukup untuk "${nama}"` },
        };
        return NextResponse.json(response, { status: 400 });
      }
      if (error.message === 'LIMIT_HUTANG_TERLAMPAUI') {
        const response: ApiResponse<null> = {
          success: false,
          error: { code: 'DEBT_LIMIT_EXCEEDED', message: 'Limit hutang pelanggan terlampaui' },
        };
        return NextResponse.json(response, { status: 400 });
      }
      if (error.message === 'PELANGGAN_TIDAK_VALID') {
        const response: ApiResponse<null> = {
          success: false,
          error: { code: 'NOT_FOUND', message: 'Pelanggan tidak ditemukan atau tidak aktif' },
        };
        return NextResponse.json(response, { status: 400 });
      }
    }

    console.error('Error creating transaction:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal menyimpan transaksi',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}

// GET /api/transactions - List transactions (for history)
export async function GET(request: NextRequest) {
  const authResult = await requireAuth();
  if (!authResult.ok) return authResult.response;

  try {
    const { searchParams } = new URL(request.url);

    const kasirIdParam = searchParams.get('kasirId');
    const search = (searchParams.get('search') || '').trim();
    const tanggalMulai = searchParams.get('tanggalMulai');
    const tanggalAkhir = searchParams.get('tanggalAkhir');
    const status = searchParams.get('status');
    const page = Math.max(parseInt(searchParams.get('page') || '1') || 1, 1);
    const limit = Math.min(Math.max(parseInt(searchParams.get('limit') || '20') || 20, 1), 100);

    // Build where clause
    const where: Record<string, unknown> = {};

    // Scope ke cabang user untuk keamanan (tanpa fallback ke param klien).
    // Akun tanpa cabang tidak dianggap error: kembalikan daftar kosong + pesan
    // agar halaman riwayat menampilkan penjelasan, bukan "gagal memuat".
    if (!authResult.user.cabangId) {
      return NextResponse.json({
        success: true,
        data: [],
        summary: {
          totalTransaksi: 0,
          totalPenjualan: 0,
          perKasir: [],
          scope: 'SENDIRI',
          currentUserId: authResult.user.id,
        },
        meta: { page: 1, limit: 20, total: 0, totalPages: 0 },
        message:
          'Akun ini belum ditempatkan pada cabang mana pun. Minta Owner mengisi cabang akun Anda di menu Karyawan.',
      });
    }
    where.cabangId = authResult.user.cabangId;

    // KASIR hanya melihat transaksinya sendiri (tidak pernah digabung antar kasir).
    // OWNER & ADMIN_CABANG boleh melihat semua transaksi cabang, dengan filter kasir opsional.
    const canSeeAll = authResult.user.role === 'OWNER' || authResult.user.role === 'ADMIN_CABANG';
    if (!canSeeAll) {
      where.kasirId = authResult.user.id;
    } else if (kasirIdParam) {
      where.kasirId = kasirIdParam;
    }

    if (status) where.status = status;

    if (search) {
      where.nomor = { contains: search, mode: 'insensitive' };
    }

    const startDate = tanggalMulai ? new Date(tanggalMulai) : null;
    const endDate = tanggalAkhir ? new Date(tanggalAkhir) : null;
    if ((startDate && !Number.isNaN(startDate.getTime())) || (endDate && !Number.isNaN(endDate.getTime()))) {
      const tanggal: Record<string, Date> = {};
      if (startDate && !Number.isNaN(startDate.getTime())) tanggal.gte = startDate;
      if (endDate && !Number.isNaN(endDate.getTime())) {
        // Inklusif sampai akhir hari
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        tanggal.lte = end;
      }
      where.tanggal = tanggal;
    }

    const total = await prisma.transaksi.count({ where });

    const transactions = await prisma.transaksi.findMany({
      where,
      include: {
        cabang: true,
        kasir: {
          select: {
            id: true,
            nama: true,
            email: true,
            role: true,
            cabangId: true,
            isActive: true,
            lastLogin: true,
            createdAt: true,
            updatedAt: true,
          },
        },
        pelanggan: true,
        detailTransaksi: true,
      },
      orderBy: { tanggal: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
    });

    // Ringkasan dihitung server dari SELURUH hasil filter (bukan hanya halaman ini).
    const aggregate = await prisma.transaksi.aggregate({
      where,
      _count: { _all: true },
      _sum: { total: true },
    });

    // Rincian per kasir agar transaksi tiap akun tidak tercampur secara visual.
    const perKasirRaw = await prisma.transaksi.groupBy({
      by: ['kasirId'],
      where,
      _count: { _all: true },
      _sum: { total: true },
      orderBy: { _count: { kasirId: 'desc' } },
    });
    const kasirIds = perKasirRaw.map((g) => g.kasirId);
    const kasirUsers = kasirIds.length
      ? await prisma.user.findMany({
          where: { id: { in: kasirIds } },
          select: { id: true, nama: true, email: true, role: true },
        })
      : [];
    const kasirMap = new Map(kasirUsers.map((u) => [u.id, u]));

    const summary = {
      totalTransaksi: aggregate._count._all,
      totalPenjualan: Number(aggregate._sum.total ?? 0),
      perKasir: perKasirRaw.map((g) => ({
        kasirId: g.kasirId,
        nama: kasirMap.get(g.kasirId)?.nama ?? 'Tidak diketahui',
        email: kasirMap.get(g.kasirId)?.email ?? null,
        role: kasirMap.get(g.kasirId)?.role ?? null,
        jumlahTransaksi: g._count._all,
        total: Number(g._sum.total ?? 0),
      })),
      scope: canSeeAll ? 'SEMUA' : 'SENDIRI',
      currentUserId: authResult.user.id,
    };

    const response = {
      success: true,
      data: transactions,
      summary,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error fetching transactions:', error);

    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal mengambil data transaksi',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}
