import { NextRequest, NextResponse } from 'next/server';
import prisma from '@/lib/db/prisma';
import type { ApiResponse, ProdukWithDetails } from '@/types';
import { requireAuth } from '@/lib/api-auth';
import { parseBody } from '@/lib/validation/parse';
import { updateProductSchema } from '@/lib/validation/schemas';

export const dynamic = 'force-dynamic';

// GET /api/products/[id] - Get single product
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
    const authResult = await requireAuth();
    if (!authResult.ok) return authResult.response;
  try {
    const product = await prisma.produk.findUnique({
      where: { id: id },
      include: {
        kategori: true,
        produkSatuan: {
          orderBy: { urutan: 'asc' },
        },
        stok: true,
      },
    });

    if (!product) {
      const response: ApiResponse<null> = {
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Produk tidak ditemukan',
        },
      };
      return NextResponse.json(response, { status: 404 });
    }

    const transformedProduct: ProdukWithDetails = {
      id: product.id,
      barcode: product.barcode,
      nama: product.nama,
      kategoriId: product.kategoriId,
      kategori: product.kategori ? {
        id: product.kategori.id,
        nama: product.kategori.nama,
        deskripsi: product.kategori.deskripsi,
        urutan: product.kategori.urutan,
        isActive: product.kategori.isActive,
        createdAt: product.kategori.createdAt,
        updatedAt: product.kategori.updatedAt,
      } : null,
      hargaModal: Number(product.hargaModal),
      satuanDasar: product.satuanDasar,
      gambar: product.gambar,
      isActive: product.isActive,
      createdAt: product.createdAt,
      updatedAt: product.updatedAt,
      produkSatuan: product.produkSatuan.map((s) => ({
        id: s.id,
        produkId: s.produkId,
        namaSatuan: s.namaSatuan,
        konversi: Number(s.konversi),
        hargaModal: Number(s.hargaModal),
        harga1: Number(s.harga1),
        hargaGrosir: Number(s.hargaGrosir) || 0,
        minQtyGrosir: Number(s.minQtyGrosir) || 0,
        harga2: Number(s.harga2),
        harga3: Number(s.harga3),
        harga4: Number(s.harga4),
        hargaTingkat: s.hargaTingkat || null,
        isDefault: s.isDefault,
        urutan: s.urutan,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })),
      stok: product.stok.map((st) => ({
        id: st.id,
        produkId: st.produkId,
        cabangId: st.cabangId,
        jumlah: Number(st.jumlah),
        stokMinimum: Number(st.stokMinimum),
        stokTidakTerbatas: st.stokTidakTerbatas,
        updatedAt: st.updatedAt,
      })),
    };

    const response: ApiResponse<ProdukWithDetails> = {
      success: true,
      data: transformedProduct,
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error fetching product:', error);
    
    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal mengambil data produk',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}

// PUT /api/products/[id] - Update product
export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
    const authResult = await requireAuth(['OWNER', 'ADMIN_CABANG']);
    if (!authResult.ok) return authResult.response;
  try {
    const body = await request.json();

    const parsed = parseBody(updateProductSchema, body);
    if (!parsed.ok) return parsed.response;

    const { nama, satuan, barcode, kategoriId, satuanDasar, hargaModal } = parsed.data;
    // Field di luar schema (schema strict) — dibaca dari body mentah
    const { gambar, isActive } = body as { gambar?: string | null; isActive?: boolean };

    // Check if product exists
    const existing = await prisma.produk.findUnique({
      where: { id: id },
    });

    if (!existing) {
      const response: ApiResponse<null> = {
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Produk tidak ditemukan',
        },
      };
      return NextResponse.json(response, { status: 404 });
    }

    // Check barcode uniqueness
    if (body.barcode && body.barcode !== existing.barcode) {
      const barcodeExists = await prisma.produk.findFirst({
        where: { 
          barcode: body.barcode,
          id: { not: id },
        },
      });
      
      if (barcodeExists) {
        const response: ApiResponse<null> = {
          success: false,
          error: {
            code: 'DUPLICATE_BARCODE',
            message: 'Barcode sudah digunakan produk lain',
          },
        };
        return NextResponse.json(response, { status: 400 });
      }
    }

    // Update product with satuan in transaction
    const result = await prisma.$transaction(async (tx) => {
      // Update product
      const produk = await tx.produk.update({
        where: { id: id },
        data: {
          barcode: barcode || null,
          nama,
          kategoriId: kategoriId || null,
          hargaModal: hargaModal || 0,
          satuanDasar,
          gambar: gambar || null,
          isActive: isActive ?? true,
        },
      });

      // Delete existing satuan
      await tx.produkSatuan.deleteMany({
        where: { produkId: id },
      });

      // Create new satuan
      for (let i = 0; i < satuan!.length; i++) {
        const s = body.satuan[i];
        await tx.produkSatuan.create({
          data: {
            produkId: produk.id,
            namaSatuan: s.namaSatuan,
            konversi: s.konversi,
            // Modal per satuan: biaya beli khusus satuan tsb. Fallback rumus
            // lama (modal produk x konversi) bila klien tidak mengirim.
            hargaModal:
              s.hargaModal !== undefined && s.hargaModal !== null
                ? s.hargaModal
                : (hargaModal || 0) * Number(s.konversi),
            harga1: s.harga1,
            hargaGrosir: s.hargaGrosir || 0,
            minQtyGrosir: s.minQtyGrosir || 0,
            harga2: s.harga2,
            harga3: s.harga3,
            harga4: s.harga4,
            hargaTingkat: s.hargaTingkat || null,
            isDefault: s.isDefault || false,
            urutan: i + 1,
          },
        });
      }

      return tx.produk.findUnique({
        where: { id: produk.id },
        include: {
          kategori: true,
          produkSatuan: { orderBy: { urutan: 'asc' } },
          stok: true,
        },
      });
    });

    if (!result) {
      throw new Error('Failed to update product');
    }

    const transformedProduct: ProdukWithDetails = {
      id: result.id,
      barcode: result.barcode,
      nama: result.nama,
      kategoriId: result.kategoriId,
      kategori: result.kategori ? {
        id: result.kategori.id,
        nama: result.kategori.nama,
        deskripsi: result.kategori.deskripsi,
        urutan: result.kategori.urutan,
        isActive: result.kategori.isActive,
        createdAt: result.kategori.createdAt,
        updatedAt: result.kategori.updatedAt,
      } : null,
      hargaModal: Number(result.hargaModal),
      satuanDasar: result.satuanDasar,
      gambar: result.gambar,
      isActive: result.isActive,
      createdAt: result.createdAt,
      updatedAt: result.updatedAt,
      produkSatuan: result.produkSatuan.map((s) => ({
        id: s.id,
        produkId: s.produkId,
        namaSatuan: s.namaSatuan,
        konversi: Number(s.konversi),
        hargaModal: Number(s.hargaModal),
        harga1: Number(s.harga1),
        hargaGrosir: Number(s.hargaGrosir) || 0,
        minQtyGrosir: Number(s.minQtyGrosir) || 0,
        harga2: Number(s.harga2),
        harga3: Number(s.harga3),
        harga4: Number(s.harga4),
        hargaTingkat: s.hargaTingkat || null,
        isDefault: s.isDefault,
        urutan: s.urutan,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })),
      stok: result.stok.map((st) => ({
        id: st.id,
        produkId: st.produkId,
        cabangId: st.cabangId,
        jumlah: Number(st.jumlah),
        stokMinimum: Number(st.stokMinimum),
        stokTidakTerbatas: st.stokTidakTerbatas,
        updatedAt: st.updatedAt,
      })),
    };

    const response: ApiResponse<ProdukWithDetails> = {
      success: true,
      data: transformedProduct,
      message: 'Produk berhasil diperbarui',
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error updating product:', error);
    
    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal memperbarui produk',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}

// DELETE /api/products/[id] - Delete product
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
    const authResult = await requireAuth(['OWNER', 'ADMIN_CABANG']);
    if (!authResult.ok) return authResult.response;
  try {
    // Check if product exists
    const existing = await prisma.produk.findUnique({
      where: { id: id },
      include: {
        detailTransaksi: { take: 1 },
      },
    });

    if (!existing) {
      const response: ApiResponse<null> = {
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'Produk tidak ditemukan',
        },
      };
      return NextResponse.json(response, { status: 404 });
    }

    // Check if product has transactions
    if (existing.detailTransaksi.length > 0) {
      // Soft delete - just mark as inactive
      await prisma.produk.update({
        where: { id: id },
        data: { isActive: false },
      });

      const response: ApiResponse<null> = {
        success: true,
        message: 'Produk dinonaktifkan (memiliki riwayat transaksi)',
      };
      return NextResponse.json(response);
    }

    // Hard delete - remove product and related data
    await prisma.$transaction(async (tx) => {
      await tx.stokMutasi.deleteMany({ where: { produkId: id } });
      await tx.stok.deleteMany({ where: { produkId: id } });
      await tx.produkSatuan.deleteMany({ where: { produkId: id } });
      await tx.produk.delete({ where: { id: id } });
    });

    const response: ApiResponse<null> = {
      success: true,
      message: 'Produk berhasil dihapus',
    };

    return NextResponse.json(response);
  } catch (error) {
    console.error('Error deleting product:', error);
    
    const response: ApiResponse<null> = {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Gagal menghapus produk',
      },
    };

    return NextResponse.json(response, { status: 500 });
  }
}
