import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

const keyLength = 64;
const options = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };

function derivePasswordKey(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) => {
      if (error) reject(error);
      else resolve(key);
    });
  });
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await derivePasswordKey(password, salt);
  return `scrypt-v1:${salt.toString('hex')}:${key.toString('hex')}`;
}

export async function matchesPassword(password: string, encodedHash: string | undefined): Promise<boolean> {
  const match = encodedHash?.match(/^scrypt-v1:([a-f0-9]{32}):([a-f0-9]{128})$/);
  const salt = Buffer.from(match?.[1] ?? 'ef561ba2c8498db0bafda8065ec4d7af', 'hex');
  const expectedKey = match?.[2] ? Buffer.from(match[2], 'hex') : Buffer.alloc(keyLength);
  const actualKey = await derivePasswordKey(password, salt);
  return timingSafeEqual(actualKey, expectedKey) && Boolean(match);
}
