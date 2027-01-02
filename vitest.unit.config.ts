import { defineConfig } from 'vitest/config';
import path from 'path';

/**
 * Unit test murni (tanpa Prisma/DB) untuk helper di src/lib.
 * Config utama menjalankan `prisma db push` di global setup, jadi helper
 * seperti barcode diuji lewat config terpisah ini: `npx vitest run -c vitest.unit.config.ts`.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/lib/**/*.test.ts'],
  },
  resolve: {
    alias: { '@': path.resolve(process.cwd(), 'src') },
  },
});
