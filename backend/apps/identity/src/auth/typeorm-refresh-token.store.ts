import {
  AuthenticationStorage,
  type RefreshTokenRecord,
  type RefreshTokenStore,
} from '@nestjs/authentication';
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

interface RefreshTokenRow {
  id: string;
  family_id: string;
  user_id: string;
  created_at: Date;
  expires_at: Date;
  family_expires_at: Date;
  used_at: Date | null;
  claims: Record<string, unknown> | null;
}

/**
 * Keeps the refresh tokens of `@nestjs/authentication` in the identity database.
 *
 * The package only ships in-memory stores, and refuses to start in production without a real
 * one. It registers itself as the `refreshTokens` source when it is created.
 *
 * Every rule of the `RefreshTokenStore` contract that matters for security is one SQL
 * statement: marking a token used is a single conditional `UPDATE`, so of several concurrent
 * uses of one token exactly one wins and the rest count as a reuse. Revoking a family is
 * recorded apart from its tokens, so it also covers a token saved after the revocation.
 */
@Injectable()
export class TypeOrmRefreshTokenStore implements RefreshTokenStore {
  /** A revoked family is kept this long after its last token could have been used. */
  private static readonly REVOCATION_GRACE = "interval '1 day'";

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    storage: AuthenticationStorage
  ) {
    storage.registerSource({ refreshTokens: this });
  }

  async getRefreshToken(id: string): Promise<RefreshTokenRecord | undefined> {
    const rows: RefreshTokenRow[] = await this.dataSource.query(
      'SELECT * FROM refresh_tokens WHERE id = $1',
      [id]
    );
    return rows[0] ? this.toRecord(rows[0]) : undefined;
  }

  async saveRefreshToken(record: RefreshTokenRecord): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO refresh_tokens
         (id, family_id, user_id, created_at, expires_at, family_expires_at, used_at, claims)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        record.id,
        record.familyId,
        record.userId,
        record.createdAt,
        record.expiresAt,
        record.familyExpiresAt,
        record.usedAt ?? null,
        record.claims ? JSON.stringify(record.claims) : null,
      ]
    );

    // Keep the tables bounded. The time is the one of the new token, never the database's.
    await this.dataSource.query('DELETE FROM refresh_tokens WHERE family_expires_at < $1', [
      record.createdAt,
    ]);
    await this.dataSource.query('DELETE FROM revoked_refresh_families WHERE retain_until < $1', [
      record.createdAt,
    ]);
  }

  async markRefreshTokenUsed(id: string, at: Date): Promise<boolean> {
    const result = await this.dataSource
      .createQueryBuilder()
      .update('refresh_tokens')
      .set({ used_at: at })
      .where('id = :id AND used_at IS NULL', { id })
      .execute();

    return result.affected === 1;
  }

  async revokeRefreshTokenFamily(familyId: string): Promise<void> {
    await this.dataSource.query(
      `INSERT INTO revoked_refresh_families (family_id, retain_until)
       VALUES (
         $1,
         COALESCE((SELECT max(family_expires_at) FROM refresh_tokens WHERE family_id = $1), now())
           + ${TypeOrmRefreshTokenStore.REVOCATION_GRACE}
       )
       ON CONFLICT (family_id) DO NOTHING`,
      [familyId]
    );
  }

  async isRefreshTokenFamilyRevoked(familyId: string): Promise<boolean> {
    const rows: unknown[] = await this.dataSource.query(
      'SELECT 1 FROM revoked_refresh_families WHERE family_id = $1',
      [familyId]
    );
    return rows.length > 0;
  }

  async revokeUserRefreshTokens(userId: string): Promise<void> {
    // Only the families the user has tokens in now: one started later is not affected
    await this.dataSource.query(
      `INSERT INTO revoked_refresh_families (family_id, retain_until)
       SELECT family_id, max(family_expires_at) + ${TypeOrmRefreshTokenStore.REVOCATION_GRACE}
       FROM refresh_tokens
       WHERE user_id = $1
       GROUP BY family_id
       ON CONFLICT (family_id) DO NOTHING`,
      [userId]
    );
  }

  private toRecord(row: RefreshTokenRow): RefreshTokenRecord {
    // Optional fields come back absent, never null
    return {
      id: row.id,
      familyId: row.family_id,
      userId: row.user_id,
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      familyExpiresAt: row.family_expires_at,
      ...(row.used_at ? { usedAt: row.used_at } : {}),
      ...(row.claims ? { claims: row.claims } : {}),
    };
  }
}
