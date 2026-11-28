#!/usr/bin/env node
/**
 * Atur atau ganti kredensial panel superadmin.
 *
 * Pemakaian:
 *   node scripts/superadmin-pass.mjs                      -> buat password acak
 *   node scripts/superadmin-pass.mjs "PasswordBaru#123"   -> pakai password sendiri
 *   node scripts/superadmin-pass.mjs --email owner@x.id    -> ganti email saja
 *
 * Setelah dijalankan, restart aplikasi:
 *   pm2 restart gugaramku-web --update-env
 *
 * Catatan: bcrypt hash mengandung karakter "$". dotenv-expand akan
 * memakannya, jadi setiap "$" ditulis sebagai "\$" di berkas .env.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';

const envPath = path.resolve(process.cwd(), '.env');

if (!fs.existsSync(envPath)) {
  console.error('Berkas .env tidak ditemukan di', envPath);
  process.exit(1);
}

const args = process.argv.slice(2);
let emailArg = null;
let passwordArg = null;
for (let i = 0; i < args.length; i += 1) {
  if (args[i] === '--email') {
    emailArg = args[i + 1] || null;
    i += 1;
  } else {
    passwordArg = args[i];
  }
}

function randomPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const pick = (n) => Array.from({ length: n }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
  return `${pick(6)}-${pick(8)}-${crypto.randomInt(1000, 9999)}`;
}

const password = passwordArg || randomPassword();
const hash = bcrypt.hashSync(password, 12).replace(/\$/g, '\\$');

const lines = fs.readFileSync(envPath, 'utf8').split('\n');

function setKey(key, value) {
  const index = lines.findIndex((line) => line.startsWith(`${key}=`));
  if (index >= 0) lines[index] = `${key}=${value}`;
  else lines.push(`${key}=${value}`);
}

const email = emailArg || (lines.find((l) => l.startsWith('SUPERADMIN_EMAIL=')) || '').slice('SUPERADMIN_EMAIL='.length) || 'superadmin@spnbdigital.id';

setKey('SUPERADMIN_EMAIL', email);
setKey('SUPERADMIN_PASSWORD_HASH', hash);
fs.writeFileSync(envPath, lines.join('\n'), { mode: 0o600 });

console.log('Panel superadmin diperbarui:');
console.log('  Email    :', email);
console.log('  Password :', password);
console.log('\nSimpan password ini sekarang. Jalankan:');
console.log('  pm2 restart gugaramku-web --update-env');
