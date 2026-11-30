import { createHash, randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import bcrypt from 'bcryptjs';

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

export async function passwordHash(password, salt = randomBytes(24).toString('hex')) {
  if (typeof password !== 'string' || password.length < 12 || password.length > 1024) {
    throw new Error('Password must contain 12 to 1024 characters.');
  }
  const key = await scrypt(password, salt, KEY_LENGTH);
  return `scrypt:${salt}:${key.toString('hex')}`;
}

export async function verifyPassword(password, stored) {
  if (/^\$2[aby]\$/.test(String(stored))) return bcrypt.compare(password, stored);
  const [method, salt, hex] = String(stored).split(':');
  if (method !== 'scrypt' || !salt || !hex || hex.length !== KEY_LENGTH * 2) return false;
  const actual = await scrypt(password, salt, KEY_LENGTH);
  const expected = Buffer.from(hex, 'hex');
  return expected.length === actual.length && timingSafeEqual(actual, expected);
}

export function newToken() {
  return randomBytes(40).toString('base64url');
}

export function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}
