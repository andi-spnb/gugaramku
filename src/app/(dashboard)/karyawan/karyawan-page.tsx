'use client';

import { useState } from 'react';
import {
  Users,
  Plus,
  Search,
  Loader2,
  MoreVertical,
  ChevronRight,
  Shield,
  ShieldCheck,
  User,
  X,
  Eye,
  EyeOff,
  KeyRound,
  Trash2,
  Edit,
  CheckCircle,
  XCircle,
  Building2,
} from 'lucide-react';
import {
  useUsers,
  useCreateUser,
  useUpdateUser,
  useDeleteUser,
  useResetUserPassword,
  useBranches,
} from '@/hooks/use-api';
import { useCurrentUser } from '@/hooks/use-auth';
import { toast } from 'sonner';
import type { User as UserType } from '@/lib/api';
import { TableSkeleton } from '@/components/ui/skeleton';
import { Pagination } from '@/components/ui/pagination';

const ROLE_OPTIONS = [
  { value: 'OWNER', label: 'Owner', icon: ShieldCheck, color: 'text-purple-600 bg-purple-100' },
  { value: 'ADMIN_CABANG', label: 'Admin Cabang', icon: Shield, color: 'text-blue-600 bg-blue-100' },
  { value: 'KASIR', label: 'Kasir', icon: User, color: 'text-gray-600 bg-[#ece8df]' },
] as const;

type DialogMode = 'create' | 'edit' | 'reset-password' | null;

export function KaryawanPage() {
  const { user: currentUser } = useCurrentUser();

  // Filter state
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'' | 'true' | 'false'>('');
  const [page, setPage] = useState(1);
  const LIMIT = 50;

  // Dialog state
  const [dialogMode, setDialogMode] = useState<DialogMode>(null);
  const [selectedUser, setSelectedUser] = useState<UserType | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  // Karyawan yang sedang dibuka detailnya (klik baris/kartu)
  const [detailUser, setDetailUser] = useState<UserType | null>(null);

  // Form state
  const [formNama, setFormNama] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formPin, setFormPin] = useState('');
  const [formRole, setFormRole] = useState<'OWNER' | 'ADMIN_CABANG' | 'KASIR'>('KASIR');
  const [formCabangId, setFormCabangId] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Fetch data
  const { data, isLoading, isError } = useUsers({
    search: search || undefined,
    role: roleFilter || undefined,
    isActive: statusFilter !== '' ? statusFilter === 'true' : undefined,
    page,
    limit: LIMIT,
  });

  // Daftar cabang untuk penempatan akun (wajib untuk KASIR & ADMIN_CABANG)
  const { data: branchesData } = useBranches({ isActive: true, limit: 100 });
  const branches = branchesData?.branches ?? [];

  // Mutations
  const createMutation = useCreateUser();
  const updateMutation = useUpdateUser();
  const deleteMutation = useDeleteUser();
  const resetPasswordMutation = useResetUserPassword();

  const isPending = createMutation.isPending || updateMutation.isPending || deleteMutation.isPending || resetPasswordMutation.isPending;

  // Role yang wajib punya cabang: transaksi & stok disimpan per cabang.
  const roleNeedsCabang = formRole === 'KASIR' || formRole === 'ADMIN_CABANG';

  const handleOpenCreate = () => {
    setDialogMode('create');
    setSelectedUser(null);
    setFormNama('');
    setFormEmail('');
    setFormPassword('');
    setFormPin('');
    setFormRole('KASIR');
    // Default ke cabang akun owner yang sedang login (jika ada)
    setFormCabangId(currentUser?.cabangId || '');
    setShowPassword(false);
  };

  const handleOpenEdit = (user: UserType) => {
    setDialogMode('edit');
    setSelectedUser(user);
    setFormNama(user.nama);
    setFormEmail(user.email);
    setFormPin('');
    setFormRole(user.role);
    setFormCabangId(user.cabang?.id || '');
    setMenuOpenId(null);
  };

  const handleOpenResetPassword = (user: UserType) => {
    setDialogMode('reset-password');
    setSelectedUser(user);
    setNewPassword('');
    setShowPassword(false);
    setMenuOpenId(null);
  };

  const handleCloseDialog = () => {
    if (!isPending) {
      setDialogMode(null);
      setSelectedUser(null);
    }
  };

  const handleSubmitCreate = async () => {
    if (!formNama.trim()) {
      toast.error('Nama harus diisi');
      return;
    }
    if (!formEmail.trim()) {
      toast.error('Email harus diisi');
      return;
    }
    if (!formPassword || formPassword.length < 6) {
      toast.error('Password minimal 6 karakter');
      return;
    }
    if (roleNeedsCabang && !formCabangId) {
      toast.error('Pilih cabang untuk akun ini. Akun kasir tanpa cabang tidak bisa membuat transaksi.');
      return;
    }

    try {
      await createMutation.mutateAsync({
        nama: formNama,
        email: formEmail,
        password: formPassword,
        pin: formPin || undefined,
        role: formRole,
        cabangId: formCabangId || undefined,
      });
      toast.success('Karyawan berhasil ditambahkan');
      handleCloseDialog();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menambah karyawan');
    }
  };

  const handleSubmitEdit = async () => {
    if (!selectedUser) return;
    if (!formNama.trim()) {
      toast.error('Nama harus diisi');
      return;
    }
    if (roleNeedsCabang && !formCabangId) {
      toast.error('Pilih cabang untuk akun ini. Akun kasir tanpa cabang tidak bisa membuat transaksi.');
      return;
    }

    try {
      await updateMutation.mutateAsync({
        id: selectedUser.id,
        nama: formNama,
        email: formEmail,
        pin: formPin || undefined,
        role: formRole,
        cabangId: formCabangId || null,
      });
      toast.success('Karyawan berhasil diperbarui');
      handleCloseDialog();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal memperbarui karyawan');
    }
  };

  const handleToggleActive = async (user: UserType) => {
    try {
      await updateMutation.mutateAsync({
        id: user.id,
        isActive: !user.isActive,
      });
      toast.success(user.isActive ? 'Karyawan dinonaktifkan' : 'Karyawan diaktifkan');
      setMenuOpenId(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal mengubah status');
    }
  };

  const handleDelete = async (user: UserType) => {
    if (user.role === 'OWNER') {
      toast.error('Tidak dapat menghapus akun Owner');
      return;
    }

    try {
      await deleteMutation.mutateAsync(user.id);
      toast.success('Karyawan berhasil dihapus');
      setMenuOpenId(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal menghapus karyawan');
    }
  };

  const handleResetPassword = async () => {
    if (!selectedUser) return;
    if (!newPassword || newPassword.length < 6) {
      toast.error('Password minimal 6 karakter');
      return;
    }

    try {
      await resetPasswordMutation.mutateAsync({
        id: selectedUser.id,
        newPassword,
      });
      toast.success('Password berhasil direset');
      handleCloseDialog();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Gagal mereset password');
    }
  };

  const getRoleInfo = (role: string) => {
    return ROLE_OPTIONS.find((r) => r.value === role) || ROLE_OPTIONS[2];
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900">Karyawan</h1>
          <p className="text-sm text-gray-500 mt-1">Kelola karyawan dan akses sistem</p>
        </div>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-2 px-4 py-2.5 bg-primary text-white rounded-lg hover:bg-primary/90 transition-colors text-sm font-medium"
        >
          <Plus className="h-4 w-4" />
          Tambah Karyawan
        </button>
      </div>

      {/* Filters */}
      <div className="bg-[#fdfbf7] rounded-lg border border-gray-200 p-4">
        <div className="flex flex-col sm:flex-row gap-4">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-gray-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari nama atau email..."
              className="w-full pl-10 pr-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
            />
          </div>

          {/* Role Filter */}
          <select
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            className="px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary appearance-none bg-[#fdfbf7] min-w-[150px]"
          >
            <option value="">Semua Role</option>
            {ROLE_OPTIONS.map((role) => (
              <option key={role.value} value={role.value}>
                {role.label}
              </option>
            ))}
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="px-4 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary appearance-none bg-[#fdfbf7] min-w-[150px]"
          >
            <option value="">Semua Status</option>
            <option value="true">Aktif</option>
            <option value="false">Nonaktif</option>
          </select>
        </div>
      </div>

      {/* User List */}
      {isLoading ? (
        <TableSkeleton rows={5} />
      ) : isError ? (
        <div className="bg-[#fdfbf7] rounded-lg border border-gray-200 p-8 text-center">
          <Users className="h-12 w-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">Gagal memuat data karyawan</p>
        </div>
      ) : !data?.users.length ? (
        <div className="bg-[#fdfbf7] rounded-lg border border-gray-200 p-8 text-center">
          <Users className="h-12 w-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500">Belum ada data karyawan</p>
          <button
            type="button"
            onClick={handleOpenCreate}
            className="mt-4 inline-flex items-center gap-2 px-4 py-2 text-sm text-primary hover:bg-primary/10 rounded-lg transition-colors"
          >
            <Plus className="h-4 w-4" />
            Tambah Karyawan
          </button>
        </div>
      ) : (
        <>
          {/* Mobile: kartu, seluruh kartu bisa ditekan */}
          <div className="space-y-2 md:hidden">
            {data.users.map((user) => {
              const roleInfo = getRoleInfo(user.role);
              const RoleIcon = roleInfo.icon;
              return (
                <button
                  key={user.id}
                  type="button"
                  onClick={() => setDetailUser(user)}
                  className="flex w-full min-h-[44px] items-center gap-3 rounded-xl border border-gray-200 bg-[#fdfbf7] p-3 text-left shadow-sm active:bg-[#f5f2ec]"
                >
                  <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-primary/10">
                    <span className="font-semibold text-primary">{user.nama.charAt(0).toUpperCase()}</span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-gray-900">{user.nama}</p>
                    <p className="truncate text-xs text-gray-500">{user.email}</p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-medium ${roleInfo.color}`}>
                        <RoleIcon className="h-3 w-3" />
                        {roleInfo.label}
                      </span>
                      <span className={`text-[10px] font-medium ${user.isActive ? 'text-green-600' : 'text-gray-400'}`}>
                        {user.isActive ? 'Aktif' : 'Nonaktif'}
                      </span>
                      <span className="truncate text-[10px] text-gray-500">
                        {user.cabang?.nama ?? 'Tanpa cabang'}
                      </span>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-300" />
                </button>
              );
            })}
          </div>

          {/* Desktop: tabel */}
        <div className="hidden overflow-hidden rounded-lg border border-gray-200 bg-[#fdfbf7] md:block">
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead className="bg-[#f5f2ec] border-b border-gray-200">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Karyawan
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Role
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Cabang
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Status
                </th>
                <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Login Terakhir
                </th>
                <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
                  Aksi
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.users.map((user) => {
                const roleInfo = getRoleInfo(user.role);
                const RoleIcon = roleInfo.icon;

                return (
                  <tr
                    key={user.id}
                    onClick={() => setDetailUser(user)}
                    className="cursor-pointer hover:bg-[#f5f2ec]"
                    title="Tekan untuk melihat detail karyawan"
                  >
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-primary/10 rounded-full flex items-center justify-center">
                          <span className="text-primary font-semibold">
                            {user.nama.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="font-medium text-gray-900">{user.nama}</p>
                          <p className="text-sm text-gray-500">{user.email}</p>
                        </div>
                        <ChevronRight className="h-4 w-4 flex-shrink-0 text-gray-300" />
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium ${roleInfo.color}`}>
                        <RoleIcon className="h-3.5 w-3.5" />
                        {roleInfo.label}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      {user.cabang ? (
                        <span className="text-sm text-gray-900">{user.cabang.nama}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-xs text-amber-600 bg-amber-50 px-2 py-1 rounded-full">
                          <XCircle className="h-3.5 w-3.5" />
                          Tanpa cabang
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4">
                      {user.isActive ? (
                        <span className="inline-flex items-center gap-1 text-green-600 text-sm">
                          <CheckCircle className="h-4 w-4" />
                          Aktif
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-gray-400 text-sm">
                          <XCircle className="h-4 w-4" />
                          Nonaktif
                        </span>
                      )}
                    </td>
                    <td className="px-6 py-4 text-sm text-gray-500">
                      {user.lastLogin
                        ? new Date(user.lastLogin).toLocaleDateString('id-ID', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '-'}
                    </td>
                    <td className="px-6 py-4 text-right" onClick={(event) => event.stopPropagation()}>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={() => setMenuOpenId(menuOpenId === user.id ? null : user.id)}
                          className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-400 hover:bg-[#ece8df] hover:text-gray-600"
                        >
                          <MoreVertical className="h-4 w-4" />
                        </button>

                        {menuOpenId === user.id && (
                          <>
                            <div
                              className="fixed inset-0 z-10"
                              onClick={() => setMenuOpenId(null)}
                            />
                            <div className="absolute right-0 top-full mt-1 w-48 bg-[#fdfbf7] rounded-lg shadow-lg border border-gray-200 py-1 z-20">
                              <button
                                type="button"
                                onClick={() => handleOpenEdit(user)}
                                className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-[#f5f2ec] flex items-center gap-2"
                              >
                                <Edit className="h-4 w-4" />
                                Edit
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenResetPassword(user)}
                                className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-[#f5f2ec] flex items-center gap-2"
                              >
                                <KeyRound className="h-4 w-4" />
                                Reset Password
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleActive(user)}
                                className="w-full px-4 py-2 text-left text-sm text-gray-700 hover:bg-[#f5f2ec] flex items-center gap-2"
                              >
                                {user.isActive ? (
                                  <>
                                    <XCircle className="h-4 w-4" />
                                    Nonaktifkan
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle className="h-4 w-4" />
                                    Aktifkan
                                  </>
                                )}
                              </button>
                              {user.role !== 'OWNER' && (
                                <button
                                  type="button"
                                  onClick={() => handleDelete(user)}
                                  className="w-full px-4 py-2 text-left text-sm text-red-600 hover:bg-red-50 flex items-center gap-2"
                                >
                                  <Trash2 className="h-4 w-4" />
                                  Hapus
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>
        </div>
        </>
      )}

      {/* Detail karyawan (klik baris/kartu) */}
      {detailUser && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <div className="fixed inset-0 bg-black/50" onClick={() => setDetailUser(null)} />
          <div className="relative w-full max-w-md overflow-hidden rounded-t-2xl bg-[#fdfbf7] shadow-xl sm:rounded-xl">
            <div className="flex items-start justify-between gap-3 border-b border-gray-200 px-5 py-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-full bg-primary/10">
                  <span className="text-lg font-semibold text-primary">
                    {detailUser.nama.charAt(0).toUpperCase()}
                  </span>
                </div>
                <div className="min-w-0">
                  <p className="truncate font-semibold text-gray-900">{detailUser.nama}</p>
                  <p className="truncate text-xs text-gray-500">{detailUser.email}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailUser(null)}
                aria-label="Tutup"
                className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-lg text-gray-400 hover:bg-[#ece8df]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3 px-5 py-4">
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-lg bg-[#f5f2ec] p-2.5">
                  <p className="text-xs text-gray-500">Role</p>
                  <p className="font-medium text-gray-900">{getRoleInfo(detailUser.role).label}</p>
                </div>
                <div className="rounded-lg bg-[#f5f2ec] p-2.5">
                  <p className="text-xs text-gray-500">Cabang</p>
                  <p className="truncate font-medium text-gray-900">
                    {detailUser.cabang?.nama ?? 'Tanpa cabang'}
                  </p>
                </div>
                <div className="rounded-lg bg-[#f5f2ec] p-2.5">
                  <p className="text-xs text-gray-500">Status</p>
                  <p className={`font-medium ${detailUser.isActive ? 'text-green-600' : 'text-gray-400'}`}>
                    {detailUser.isActive ? 'Aktif' : 'Nonaktif'}
                  </p>
                </div>
                <div className="rounded-lg bg-[#f5f2ec] p-2.5">
                  <p className="text-xs text-gray-500">Login terakhir</p>
                  <p className="text-sm font-medium text-gray-900">
                    {detailUser.lastLogin
                      ? new Date(detailUser.lastLogin).toLocaleString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Belum pernah'}
                  </p>
                </div>
              </div>

              {!detailUser.cabang && detailUser.role !== 'OWNER' && (
                <p className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">
                  Akun ini belum punya cabang sehingga tidak bisa membuat transaksi. Tekan Edit untuk memilih cabang.
                </p>
              )}

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const u = detailUser;
                    setDetailUser(null);
                    handleOpenEdit(u);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-[#f5f2ec]"
                >
                  <Edit className="h-4 w-4" /> Edit
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const u = detailUser;
                    setDetailUser(null);
                    handleOpenResetPassword(u);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-[#f5f2ec]"
                >
                  <KeyRound className="h-4 w-4" /> Reset Password
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const u = detailUser;
                    setDetailUser(null);
                    void handleToggleActive(u);
                  }}
                  className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-gray-300 text-sm font-medium text-gray-700 hover:bg-[#f5f2ec]"
                >
                  {detailUser.isActive ? (
                    <>
                      <XCircle className="h-4 w-4" /> Nonaktifkan
                    </>
                  ) : (
                    <>
                      <CheckCircle className="h-4 w-4" /> Aktifkan
                    </>
                  )}
                </button>
                {detailUser.role !== 'OWNER' ? (
                  <button
                    type="button"
                    onClick={() => {
                      const u = detailUser;
                      setDetailUser(null);
                      void handleDelete(u);
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg border border-red-200 text-sm font-medium text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" /> Hapus
                  </button>
                ) : (
                  <span className="inline-flex min-h-[44px] items-center justify-center text-xs text-gray-400">
                    Akun Owner tidak bisa dihapus
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Pagination */}
      {data?.meta && (
        <Pagination
          page={page}
          totalPages={data.meta.totalPages}
          total={data.meta.total}
          limit={LIMIT}
          label="karyawan"
          onPage={setPage}
        />
      )}

      {/* Create/Edit Dialog */}
      {(dialogMode === 'create' || dialogMode === 'edit') && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
          <div className="fixed inset-0 bg-black/50" onClick={handleCloseDialog} />
          <div className="relative bg-[#fdfbf7] rounded-xl shadow-xl w-full max-w-md">
            <div className="px-6 py-4 border-b border-gray-200 flex items-center justify-between">
              <h3 className="text-lg font-semibold text-gray-900">
                {dialogMode === 'create' ? 'Tambah Karyawan' : 'Edit Karyawan'}
              </h3>
              <button
                type="button"
                onClick={handleCloseDialog}
                disabled={isPending}
                className="flex h-10 w-10 items-center justify-center rounded-lg text-gray-400 hover:bg-[#ece8df] hover:text-gray-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="px-6 py-4 space-y-4">
              {/* Nama */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Nama <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  value={formNama}
                  onChange={(e) => setFormNama(e.target.value)}
                  placeholder="Nama lengkap"
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              {/* Email */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Email <span className="text-red-500">*</span>
                </label>
                <input
                  type="email"
                  value={formEmail}
                  onChange={(e) => setFormEmail(e.target.value)}
                  placeholder="email@contoh.com"
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
              </div>

              {/* Password (only for create) */}
              {dialogMode === 'create' && (
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">
                    Password <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="w-full px-3 py-2.5 pr-10 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {/* PIN */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  PIN (Opsional)
                </label>
                <input
                  type="text"
                  value={formPin}
                  onChange={(e) => setFormPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="4-6 digit"
                  maxLength={6}
                  className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                />
                <p className="text-xs text-gray-400 mt-1">PIN untuk akses cepat kasir</p>
              </div>

              {/* Role */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Role
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {ROLE_OPTIONS.map((role) => {
                    const Icon = role.icon;
                    return (
                      <button
                        key={role.value}
                        type="button"
                        onClick={() => setFormRole(role.value)}
                        className={`flex flex-col items-center gap-1 p-3 rounded-lg border-2 transition-colors ${
                          formRole === role.value
                            ? 'border-primary bg-primary/5'
                            : 'border-gray-200 hover:border-gray-300'
                        }`}
                      >
                        <Icon className={`h-5 w-5 ${formRole === role.value ? 'text-primary' : 'text-gray-400'}`} />
                        <span className={`text-xs font-medium ${formRole === role.value ? 'text-primary' : 'text-gray-600'}`}>
                          {role.label}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Cabang */}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Cabang {roleNeedsCabang && <span className="text-red-500">*</span>}
                </label>
                <div className="relative">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" />
                  <select
                    value={formCabangId}
                    onChange={(e) => setFormCabangId(e.target.value)}
                    className="w-full appearance-none rounded-lg border border-gray-300 bg-[#fdfbf7] py-2.5 pl-9 pr-8 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
                  >
                    <option value="">Pilih cabang...</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.nama} ({b.kode})
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-xs text-gray-400 mt-1">
                  {roleNeedsCabang
                    ? 'Wajib. Transaksi & stok akun ini tercatat pada cabang yang dipilih.'
                    : 'Opsional untuk Owner.'}
                </p>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-200 bg-[#f5f2ec] flex justify-end gap-3 rounded-b-xl">
              <button
                type="button"
                onClick={handleCloseDialog}
                disabled={isPending}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-[#ece8df] rounded-lg transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={dialogMode === 'create' ? handleSubmitCreate : handleSubmitEdit}
                disabled={isPending}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary/90 rounded-lg transition-colors disabled:opacity-50"
              >
                {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                {dialogMode === 'create' ? 'Tambah' : 'Simpan'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Reset Password Dialog */}
      {dialogMode === 'reset-password' && selectedUser && (
        <div className="fixed inset-0 z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto">
          <div className="fixed inset-0 bg-black/50" onClick={handleCloseDialog} />
          <div className="relative bg-[#fdfbf7] rounded-xl shadow-xl w-full max-w-sm">
            <div className="px-6 py-4 border-b border-gray-200">
              <h3 className="text-lg font-semibold text-gray-900">Reset Password</h3>
              <p className="text-sm text-gray-500 mt-0.5">{selectedUser.nama}</p>
            </div>
            <div className="px-6 py-4 space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Password Baru <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="w-full px-3 py-2.5 pr-10 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            </div>
            <div className="px-6 py-4 border-t border-gray-200 bg-[#f5f2ec] flex justify-end gap-3 rounded-b-xl">
              <button
                type="button"
                onClick={handleCloseDialog}
                disabled={isPending}
                className="px-4 py-2 text-sm font-medium text-gray-700 hover:bg-[#ece8df] rounded-lg transition-colors"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleResetPassword}
                disabled={isPending}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-primary hover:bg-primary/90 rounded-lg transition-colors disabled:opacity-50"
              >
                {isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
