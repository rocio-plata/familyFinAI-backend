// src/contexts/ai-assistance/infrastructure/adapters/family-access-user-families.adapter.ts
import type { GetFamiliesForUserQuery } from "../../../family-access/application/queries/get-families-for-user.query.js";
import { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import type { UserFamiliesPort, UserFamily } from "../../domain/ports/user-families.port.js";

class FamilyAccessUserFamilies implements UserFamiliesPort {
  constructor(private readonly getFamiliesForUserQuery: GetFamiliesForUserQuery) {}

  async othersOf(userId: string, familyId: string): Promise<UserFamily[]> {
    const families = await this.getFamiliesForUserQuery.execute({ userId: UserId.of(userId) });
    return families
      .map((family) => ({
        id: family.familyId.toString(),
        name: family.name,
        currency: family.defaultCurrency,
      }))
      .filter((family) => family.id !== familyId);
  }
}

export { FamilyAccessUserFamilies };
