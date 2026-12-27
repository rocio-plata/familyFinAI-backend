// src/contexts/ai-assistance/domain/ports/user-families.port.ts

type UserFamily = {
  id: string;
  name: string;
  currency: string;
};

/** Las demás familias de una persona: con las que puede transferir desde `familyId`. */
interface UserFamiliesPort {
  othersOf(userId: string, familyId: string): Promise<UserFamily[]>;
}

export type { UserFamiliesPort, UserFamily };
