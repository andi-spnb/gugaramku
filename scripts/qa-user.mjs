/**
 * QA sementara: buat user OWNER uji untuk pengujian UI mobile/desktop.
 * Hapus lagi dengan: node scripts/qa-user.mjs delete
 */
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();
const EMAIL = 'qa.owner@gugaramku.local';
const PASSWORD = 'QaTest#2026';

const mode = process.argv[2] || 'create';

if (mode === 'delete') {
  await prisma.user.deleteMany({ where: { email: EMAIL } });
  console.log('deleted');
} else {
  const cabang = await prisma.cabang.findFirst({ orderBy: { createdAt: 'asc' } });
  const hash = await bcrypt.hash(PASSWORD, 10);
  const pinHash = await bcrypt.hash('123456', 10);
  const user = await prisma.user.upsert({
    where: { email: EMAIL },
    update: { password: hash, pin: pinHash, isActive: true, role: 'OWNER', cabangId: cabang?.id },
    create: {
      email: EMAIL,
      nama: 'QA Owner',
      password: hash,
      pin: pinHash,
      role: 'OWNER',
      cabangId: cabang?.id,
    },
  });
  console.log('ready', user.email, user.role, cabang?.nama);
}
await prisma.$disconnect();
