// /src/contexts/identity/domain/value-objects/password-hash.ts
import { CommonPasswordError, WeakPasswordError } from "../errors/weak-password.error.js";
import { isCommonPassword } from "./common-passwords.js";

const MIN_PASSWORD_LENGTH = 8;

class PasswordHash {
  private constructor(private readonly value: string) {}

  // recibe el hash ya calculado — el hasheo concreto (scrypt) es un detalle de infraestructura
  static async fromPlainText(
    plainText: string,
    hash: (plainText: string) => Promise<string>,
  ): Promise<PasswordHash> {
    if (plainText.length < MIN_PASSWORD_LENGTH) {
      throw new WeakPasswordError();
    }
    if (isCommonPassword(plainText)) {
      throw new CommonPasswordError();
    }
    return new PasswordHash(await hash(plainText));
  }

  static fromStoredHash(hash: string): PasswordHash {
    return new PasswordHash(hash);
  }

  equals(other: PasswordHash): boolean {
    return this.value === other.value;
  }

  // delega en la función de verificación real (ej. scrypt), que sabe extraer el salt del hash almacenado
  matches(
    plainText: string,
    verify: (plainText: string, storedHash: string) => Promise<boolean>,
  ): Promise<boolean> {
    return verify(plainText, this.value);
  }

  toString(): string {
    return this.value;
  }
}

export { MIN_PASSWORD_LENGTH, PasswordHash };
