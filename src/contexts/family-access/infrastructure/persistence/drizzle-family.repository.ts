// src/contexts/family-access/infrastructure/persistence/drizzle-family.repository.ts

import { eq, inArray } from "drizzle-orm";
import { db } from "../../../../platform/db/connection.js";
import type { TransactionClient } from "../../../../platform/db/unit-of-work.js";
import type { Family } from "../../domain/entities/family.js";
import { Family as FamilyEntity } from "../../domain/entities/family.js";
import { FamilyNotFoundError } from "../../domain/errors/family-not-found.error.js";
import type { FamilyRepository } from "../../domain/repositories/family.repository.js";
import { FamilyId } from "../../domain/value-objects/family-id.js";
import type { UserId } from "../../domain/value-objects/user-id.js";
import { families, members } from "./schema.js";

class DrizzleFamilyRepository implements FamilyRepository {
  async add(family: Family, tx?: TransactionClient): Promise<void> {
    await this.inTransaction(tx, async (client) => {
      await client.insert(families).values({
        id: family.id.toString(),
        name: family.name.toString(),
        defaultCurrency: family.defaultCurrency.toString(),
        createdBy: family.createdBy.toString(),
        createdAt: family.createdAt,
      });
      await this.insertMembers(family, client);
    });
  }

  async save(family: Family, tx?: TransactionClient): Promise<void> {
    await this.inTransaction(tx, async (client) => {
      const updated = await client
        .update(families)
        .set({
          name: family.name.toString(),
          defaultCurrency: family.defaultCurrency.toString(),
        })
        .where(eq(families.id, family.id.toString()))
        .returning({ id: families.id });
      if (updated.length === 0) throw new FamilyNotFoundError(family.id);

      await client.delete(members).where(eq(members.familyId, family.id.toString()));
      await this.insertMembers(family, client);
    });
  }

  async delete(id: FamilyId, tx?: TransactionClient): Promise<void> {
    await (tx ?? db).delete(families).where(eq(families.id, id.toString()));
  }

  async findById(id: FamilyId, tx?: TransactionClient): Promise<Family | null> {
    const client = tx ?? db;
    const [row] = await client.select().from(families).where(eq(families.id, id.toString()));
    return row ? this.withMembers(row, client) : null;
  }

  async findByIdForUpdate(id: FamilyId, tx?: TransactionClient): Promise<Family | null> {
    const client = tx ?? db;
    const [row] = await client
      .select()
      .from(families)
      .where(eq(families.id, id.toString()))
      .for("update");
    return row ? this.withMembers(row, client) : null;
  }

  async findByIds(ids: FamilyId[]): Promise<Family[]> {
    if (ids.length === 0) return [];
    const values = ids.map((id) => id.toString());
    const [familyRows, memberRows] = await Promise.all([
      db.select().from(families).where(inArray(families.id, values)),
      db.select().from(members).where(inArray(members.familyId, values)),
    ]);
    return familyRows.map((row) =>
      this.toDomain(
        row,
        memberRows.filter((member) => member.familyId === row.id),
      ),
    );
  }

  async findAllByMemberUserId(userId: UserId, tx?: TransactionClient): Promise<Family[]> {
    const client = tx ?? db;
    const rows = await client
      .select({ family: families })
      .from(families)
      .innerJoin(members, eq(members.familyId, families.id))
      .where(eq(members.userId, userId.toString()));

    const familiesById = new Map(rows.map(({ family }) => [family.id, family]));
    const reconstitutedFamilies = await Promise.all(
      [...familiesById.keys()].map((familyId) => this.findById(FamilyId.of(familyId), tx)),
    );

    return reconstitutedFamilies.filter((family): family is Family => family !== null);
  }

  private async inTransaction(
    tx: TransactionClient | undefined,
    work: (client: TransactionClient) => Promise<void>,
  ): Promise<void> {
    await (tx ? work(tx) : db.transaction(work));
  }

  private async insertMembers(family: Family, client: TransactionClient): Promise<void> {
    if (family.members.length === 0) return;
    await client.insert(members).values(
      family.members.map((member) => ({
        familyId: family.id.toString(),
        userId: member.userId.toString(),
        role: member.role.isOwner() ? ("OWNER" as const) : ("MEMBER" as const),
        joinedAt: member.joinedAt,
        displayOrder: member.displayOrder,
      })),
    );
  }

  private async withMembers(
    familyRow: typeof families.$inferSelect,
    client: TransactionClient | typeof db,
  ): Promise<Family> {
    const memberRows = await client
      .select()
      .from(members)
      .where(eq(members.familyId, familyRow.id));
    return this.toDomain(familyRow, memberRows);
  }

  private toDomain(
    familyRow: typeof families.$inferSelect,
    memberRows: (typeof members.$inferSelect)[],
  ): Family {
    return FamilyEntity.reconstitute({
      id: familyRow.id,
      name: familyRow.name,
      defaultCurrency: familyRow.defaultCurrency,
      createdBy: familyRow.createdBy,
      createdAt: familyRow.createdAt,
      members: memberRows.map((member) => this.toMemberProps(member)),
    });
  }

  private toMemberProps(member: typeof members.$inferSelect) {
    return {
      userId: member.userId,
      role: member.role,
      joinedAt: member.joinedAt,
      displayOrder: member.displayOrder,
    };
  }
}

export { DrizzleFamilyRepository };
