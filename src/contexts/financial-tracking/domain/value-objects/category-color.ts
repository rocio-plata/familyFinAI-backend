// src/contexts/financial-tracking/domain/value-objects/category-color.ts
import { InvalidCategoryColorError } from "../errors/invalid-category-color.error.js";

const MAX_CATEGORY_COLOR_LENGTH = 40;

// las claves de la app y de la web, en su orden
const PALETTE = [
  "sage",
  "amber",
  "slate",
  "coral",
  "plum",
  "olive",
  "ocean",
  "rose",
  "sand",
  "indigo",
  "brick",
  "teal",
  "lavender",
  "mustard",
  "mauve",
  "graphite",
] as const;

class CategoryColor {
  private constructor(private readonly value: string) {}

  static of(value: string): CategoryColor {
    const trimmed = value.trim();

    if (trimmed.length === 0) {
      throw new InvalidCategoryColorError("La clave de color no puede estar vacía");
    }

    if (trimmed.length > MAX_CATEGORY_COLOR_LENGTH) {
      throw new InvalidCategoryColorError(
        `La clave de color no puede superar ${MAX_CATEGORY_COLOR_LENGTH} caracteres`,
      );
    }

    return new CategoryColor(trimmed);
  }

  /**
   * El color que le toca a una categoría por su posición entre las de su tipo. Se guarda para que
   * reordenarlas no les cambie el color.
   */
  static forPosition(position: number): CategoryColor {
    return new CategoryColor(PALETTE[position % PALETTE.length] ?? PALETTE[0]);
  }

  toString(): string {
    return this.value;
  }

  equals(other: CategoryColor): boolean {
    return this.value === other.value;
  }
}

export { CategoryColor };
