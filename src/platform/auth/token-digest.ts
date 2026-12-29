// src/platform/auth/token-digest.ts

import { createHash } from "node:crypto";

// se guarda la huella y no el token: leer la base no permite usar las sesiones. Basta SHA-256 sin sal
// porque el token son 32 bytes aleatorios, imposibles de adivinar
function tokenDigest(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export { tokenDigest };
