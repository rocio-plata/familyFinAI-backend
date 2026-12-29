// src/platform/auth/jwt-secret.ts

const MIN_SECRET_LENGTH = 32;

// sin valor por defecto: quien conociera uno escrito en el repositorio podría firmar tokens válidos
function requireJwtSecret(env: Record<string, string | undefined>): string {
  const secret = env.JWT_SECRET;

  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      `JWT_SECRET es obligatorio y debe tener al menos ${MIN_SECRET_LENGTH} caracteres`,
    );
  }

  return secret;
}

export { requireJwtSecret };
