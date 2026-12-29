// /src/contexts/identity/infrastructure/password-hasher.ts
import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const KEY_LENGTH = 64;

// asíncrono: scrypt es caro a propósito y en modo síncrono detendría todas las demás peticiones
const derive = promisify<string, string, number, Buffer>(scrypt);

async function hashPassword(plainText: string): Promise<string> {
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(plainText, salt, KEY_LENGTH);
  return `${salt}:${hash.toString("hex")}`;
}

async function verifyPassword(plainText: string, storedHash: string): Promise<boolean> {
  const [salt, hash] = storedHash.split(":");
  if (!salt || !hash) return false;
  const candidate = await derive(plainText, salt, KEY_LENGTH);
  return timingSafeEqual(Buffer.from(hash, "hex"), candidate);
}

export { hashPassword, verifyPassword };
