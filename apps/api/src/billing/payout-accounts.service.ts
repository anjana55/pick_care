import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import type { CaregiverPayoutAccount } from '@care-platform/shared';
import { DRIZZLE, type Database } from '../database/database.module';
import { caregiverPayoutAccounts, caregivers, users } from '../database/schema';
import type { AuthenticatedUser } from '../common/decorators/current-user.decorator';
import { maskIdentifier } from '../common/utils/masking.util';
import type { PayoutAccountDto } from './dto/payout-account.dto';

type Row = typeof caregiverPayoutAccounts.$inferSelect;

/** Account numbers are compared and stored without spaces or dashes, as banks print them both ways. */
export const cleanAccountNumber = (s: string) => s.replace(/[\s-]/g, '');

/**
 * Caregivers' own bank accounts, for paying them (the payouts transfer list).
 * Admins see and change the full number; other staff see the last four
 * digits, enough to confirm with the caregiver on the phone.
 */
@Injectable()
export class PayoutAccountsService {
  constructor(@Inject(DRIZZLE) private readonly db: Database) {}

  async get(caregiverId: string, viewer: AuthenticatedUser): Promise<CaregiverPayoutAccount | null> {
    await this.caregiverOrThrow(caregiverId);
    const [row] = await this.db
      .select({ a: caregiverPayoutAccounts, by: users.fullName })
      .from(caregiverPayoutAccounts)
      .leftJoin(users, eq(caregiverPayoutAccounts.updatedByUserId, users.id))
      .where(eq(caregiverPayoutAccounts.caregiverId, caregiverId))
      .limit(1);
    return row ? this.view(row.a, row.by, viewer.role !== 'ADMIN') : null;
  }

  async set(caregiverId: string, dto: PayoutAccountDto, actor: AuthenticatedUser): Promise<CaregiverPayoutAccount> {
    await this.caregiverOrThrow(caregiverId);
    const values = {
      bankName: dto.bankName.trim(),
      branch: dto.branch?.trim() || null,
      accountName: dto.accountName.trim(),
      accountNumber: cleanAccountNumber(dto.accountNumber),
      updatedByUserId: actor.userId,
      updatedAt: new Date(),
    };
    await this.db
      .insert(caregiverPayoutAccounts)
      .values({ caregiverId, ...values })
      .onDuplicateKeyUpdate({ set: values });
    return (await this.get(caregiverId, actor))!;
  }

  async remove(caregiverId: string): Promise<{ ok: true }> {
    await this.db.delete(caregiverPayoutAccounts).where(eq(caregiverPayoutAccounts.caregiverId, caregiverId));
    return { ok: true };
  }

  /** Full accounts for these caregivers - for the transfer list (admins only reach it). */
  async forCaregivers(ids: string[]): Promise<Map<string, Row>> {
    if (!ids.length) return new Map();
    const rows = await this.db
      .select()
      .from(caregiverPayoutAccounts)
      .where(inArray(caregiverPayoutAccounts.caregiverId, [...new Set(ids)]));
    return new Map(rows.map((r) => [r.caregiverId, r]));
  }

  private view(r: Row, by: string | null, masked: boolean): CaregiverPayoutAccount {
    return {
      bankName: r.bankName,
      branch: r.branch,
      accountName: r.accountName,
      accountNumber: masked ? (maskIdentifier(r.accountNumber) ?? '') : r.accountNumber,
      masked,
      updatedAt: r.updatedAt.toISOString(),
      updatedByName: by,
    };
  }

  private async caregiverOrThrow(id: string) {
    const [row] = await this.db
      .select({ id: caregivers.id })
      .from(caregivers)
      .where(and(eq(caregivers.id, id), isNull(caregivers.deletedAt)))
      .limit(1);
    if (!row) throw new NotFoundException('Caregiver not found');
  }
}
