// src/contexts/financial-tracking/domain/entities/transfer.ts
import { FamilyId } from "../../../family-access/domain/value-objects/family-id.js";
import { UserId } from "../../../family-access/domain/value-objects/user-id.js";
import { TransferBetweenSameFamilyError } from "../errors/transfer-between-same-family.error.js";
import { TransferDirection } from "../value-objects/transfer-direction.js";
import { TransferId } from "../value-objects/transfer-id.js";

type CreateTransferProps = {
  id: TransferId;
  /** Familia desde la que se registra; `direction` es su sentido. */
  familyId: FamilyId;
  counterpartFamilyId: FamilyId;
  direction: TransferDirection;
  createdBy: UserId;
};

type ReconstituteTransferProps = {
  id: string;
  sourceFamilyId: string;
  destinationFamilyId: string;
  createdBy: string;
  separatedAt: Date | null;
  createdAt: Date;
};

/**
 * Dinero que sale de una familia y entra en otra. Solo relaciona las dos partes: cada una es un
 * `FinancialItem` de su familia, con los datos que se ven y suman.
 */
class Transfer {
  private constructor(
    readonly id: TransferId,
    readonly sourceFamilyId: FamilyId,
    readonly destinationFamilyId: FamilyId,
    readonly createdBy: UserId,
    private _separatedAt: Date | null,
    readonly createdAt: Date,
  ) {}

  static create(props: CreateTransferProps): Transfer {
    if (props.familyId.equals(props.counterpartFamilyId)) {
      throw new TransferBetweenSameFamilyError();
    }
    const isOut = props.direction === TransferDirection.Out;
    return new Transfer(
      props.id,
      isOut ? props.familyId : props.counterpartFamilyId,
      isOut ? props.counterpartFamilyId : props.familyId,
      props.createdBy,
      null,
      new Date(),
    );
  }

  static reconstitute(props: ReconstituteTransferProps): Transfer {
    return new Transfer(
      TransferId.of(props.id),
      FamilyId.of(props.sourceFamilyId),
      FamilyId.of(props.destinationFamilyId),
      UserId.of(props.createdBy),
      props.separatedAt,
      props.createdAt,
    );
  }

  /** Cuándo pasaron las dos partes a gestionarse por separado; nulo si no ha ocurrido. */
  get separatedAt(): Date | null {
    return this._separatedAt;
  }

  /** Las partes pasan a ser independientes para siempre: ya pueden ser distintas entre sí. */
  separate(at: Date): void {
    this._separatedAt ??= at;
  }

  involves(familyId: FamilyId): boolean {
    return this.sourceFamilyId.equals(familyId) || this.destinationFamilyId.equals(familyId);
  }

  directionFor(familyId: FamilyId): TransferDirection {
    return this.sourceFamilyId.equals(familyId) ? TransferDirection.Out : TransferDirection.In;
  }

  counterpartOf(familyId: FamilyId): FamilyId {
    return this.sourceFamilyId.equals(familyId) ? this.destinationFamilyId : this.sourceFamilyId;
  }
}

export type { CreateTransferProps, ReconstituteTransferProps };
export { Transfer };
