// /src/contexts/family-access/domain/entities/family.ts
import { Currency } from "../../../../shared-kernel/domain/currency.js";
import type { DomainEvent } from "../../../../shared-kernel/domain/domain-event.js";
import type { EmailAddress } from "../../../../shared-kernel/domain/email-address.js";
import { AlreadyMemberError } from "../errors/already-member.error.js";
import { CannotRemoveLastOwnerError } from "../errors/cannot-remove-last-owner.error.js";
import { DeletionNameMismatchError } from "../errors/deletion-name-mismatch.error.js";
import { InsufficientRoleError } from "../errors/insufficient-role.error.js";
import { MemberNotFoundError } from "../errors/member-not-found.error.js";
import { FamilyCreated } from "../events/family-created.event.js";
import { MemberRemoved } from "../events/member-removed.event.js";
import { MemberRoleChanged } from "../events/member-role-changed.event.js";
import { FamilyId } from "../value-objects/family-id.js";
import { FamilyName } from "../value-objects/family-name.js";
import { Role } from "../value-objects/role.js";
import { UserId } from "../value-objects/user-id.js";
import { Invitation } from "./invitation.js";
import { Member } from "./member.js";

interface ReconstituteFamilyMemberProps {
  userId: string;
  role: "OWNER" | "MEMBER";
  joinedAt: Date;
  displayOrder: number | null;
}

interface ReconstituteFamilyProps {
  id: string;
  name: string;
  defaultCurrency: string;
  createdBy: string;
  createdAt: Date;
  members: ReconstituteFamilyMemberProps[];
}

class Family {
  private domainEvents: DomainEvent[] = [];

  private constructor(
    private readonly _id: FamilyId,
    private _name: FamilyName,
    private _members: Member[],
    private _defaultCurrency: Currency,
    private readonly _createdBy: UserId,
    private readonly _createdAt: Date,
  ) {}

  get id(): FamilyId {
    return this._id;
  }
  get name(): FamilyName {
    return this._name;
  }
  get members(): readonly Member[] {
    return this._members;
  }
  get defaultCurrency(): Currency {
    return this._defaultCurrency;
  }
  get createdBy(): UserId {
    return this._createdBy;
  }
  get createdAt(): Date {
    return this._createdAt;
  }

  static create(name: FamilyName, creator: UserId): Family {
    const family = new Family(
      FamilyId.generate(),
      name,
      [],
      Currency.default(),
      creator,
      new Date(),
    );
    family._members.push(Member.createOwner(creator));
    family.domainEvents.push(new FamilyCreated(family.id, creator));
    return family;
  }

  findMembership(userId: UserId): Member | null {
    return this._members.find((m) => m.userId.equals(userId)) ?? null;
  }

  inviteMember(email: EmailAddress, role: Role, invitedBy: UserId): Invitation {
    if (
      this._members.some(
        (_m) => /* comparar email requiere resolver userId → email en otro lugar */ false,
      )
    ) {
      // invariante: no invitar a alguien que ya es miembro (pendiente de resolver la comparación)
    }
    return Invitation.create(this.id, email, role, invitedBy);
  }

  removeMember(memberId: UserId, removedBy: UserId): void {
    const remover = this.findMembership(removedBy);
    if (!remover) throw new InsufficientRoleError();
    // cualquier miembro puede salir por sí mismo; quitar a otro es exclusivo de quien tiene permiso
    const isLeaving = memberId.equals(removedBy);
    if (!isLeaving && !remover.role.canRemoveMembers()) throw new InsufficientRoleError();

    const target = this.findMembership(memberId);
    if (!target) throw new MemberNotFoundError(memberId);

    const remainingOwners = this._members.filter(
      (m) => m.role.isOwner() && !m.userId.equals(memberId),
    );
    if (remainingOwners.length === 0) throw new CannotRemoveLastOwnerError();

    this._members = this._members.filter((m) => !m.userId.equals(memberId));
    this.domainEvents.push(new MemberRemoved(this.id, memberId, removedBy));
  }

  changeRole(memberId: UserId, newRole: Role, changedBy: UserId): void {
    const changer = this.findMembership(changedBy);
    if (!changer?.role.isOwner()) throw new InsufficientRoleError();

    const member = this.findMembership(memberId);
    if (!member) throw new MemberNotFoundError(memberId);

    const wouldRemainOwner = this._members.some(
      (m) => m.role.isOwner() && (!m.userId.equals(memberId) || newRole.isOwner()),
    );
    if (!wouldRemainOwner) throw new CannotRemoveLastOwnerError();

    member.changeRole(newRole);
    this.domainEvents.push(new MemberRoleChanged(this.id, memberId, newRole, changedBy));
  }

  changeDefaultCurrency(newCurrency: Currency, changedBy: UserId): void {
    const changer = this.findMembership(changedBy);
    if (!changer?.role.isOwner()) throw new InsufficientRoleError();

    this._defaultCurrency = newCurrency;
  }

  rename(name: FamilyName, renamedBy: UserId): void {
    if (!this.findMembership(renamedBy)?.role.isOwner()) throw new InsufficientRoleError();

    this._name = name;
  }

  /** Confirmar exige el nombre exacto, salvo los espacios del borde. */
  assertCanBeDeleted(confirmationName: string, deletedBy: UserId): void {
    if (!this.findMembership(deletedBy)?.role.isOwner()) throw new InsufficientRoleError();
    if (confirmationName.trim() !== this._name.toString()) throw new DeletionNameMismatchError();
  }

  addMemberFromInvitation(invitation: Invitation): void {
    this.addMemberFromInvitationData(invitation.invitedUserId, invitation.role);
  }

  addMemberFromInvitationData(userId: UserId, role: Role): void {
    if (this.findMembership(userId)) throw new AlreadyMemberError(userId);
    this._members.push(Member.create(userId, role));
  }

  setMemberDisplayOrder(userId: UserId, order: number): void {
    const member = this.findMembership(userId);
    if (!member) throw new MemberNotFoundError(userId);
    member.setDisplayOrder(order);
  }

  pullDomainEvents(): DomainEvent[] {
    const events = this.domainEvents;
    this.domainEvents = [];
    return events;
  }

  static reconstitute(props: ReconstituteFamilyProps): Family {
    const members = props.members.map((m) =>
      Member.reconstitute({
        userId: UserId.of(m.userId),
        role: m.role === "OWNER" ? Role.owner() : Role.member(),
        joinedAt: m.joinedAt,
        displayOrder: m.displayOrder,
      }),
    );

    return new Family(
      FamilyId.of(props.id),
      FamilyName.of(props.name),
      members,
      Currency.of(props.defaultCurrency),
      UserId.of(props.createdBy),
      props.createdAt,
    );
    // sin push a domainEvents — a diferencia de create(), reconstitute() nunca dispara FamilyCreated
  }
}

export { Family };
