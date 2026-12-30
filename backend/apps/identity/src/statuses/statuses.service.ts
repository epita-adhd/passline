import {
  ERROR_CODE,
  type StatusLookupQuery,
  type StatusLookupResult,
  type TenantStatus,
  type UserStatus,
} from '@epita-adhd/contracts';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import type { Cache } from 'cache-manager';
import { Repository } from 'typeorm';
import { TenantEntity } from '../tenants/entities/tenant.entity';
import { UserEntity } from '../users/entities/user.entity';

export const STATUS_CACHE_TTL_MS = 60_000;

export const STATUS_CACHE_READ_BUDGET_MS = 500;

@Injectable()
export class StatusesService {
  private readonly logger = new Logger(StatusesService.name);

  constructor(
    @InjectRepository(UserEntity) private readonly users: Repository<UserEntity>,
    @InjectRepository(TenantEntity) private readonly tenants: Repository<TenantEntity>,
    @Inject(CACHE_MANAGER) private readonly cache: Cache
  ) {}

  async lookup({ userId, tenantId }: StatusLookupQuery): Promise<StatusLookupResult> {
    const [user, tenant] = await Promise.all([
      this.userStatus(userId),
      tenantId ? this.tenantStatus(tenantId) : undefined,
    ]);

    return tenant ? { user, tenant } : { user };
  }

  private userStatus(id: string): Promise<UserStatus> {
    return this.cached(`status:user:${id}`, async () => {
      const user = await this.users.findOne({ where: { id }, select: { status: true } });

      if (!user) {
        throw new NotFoundException({
          message: 'No user has this ID',
          errorCode: ERROR_CODE.USER_NOT_FOUND,
        });
      }

      return user.status;
    });
  }

  private tenantStatus(id: string): Promise<TenantStatus> {
    return this.cached(`status:tenant:${id}`, async () => {
      const tenant = await this.tenants.findOne({ where: { id }, select: { status: true } });

      if (!tenant) {
        throw new NotFoundException({
          message: 'No tenant has this ID',
          errorCode: ERROR_CODE.TENANT_NOT_FOUND,
        });
      }

      return tenant.status;
    });
  }

  private async cached<T extends string>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = await this.read<T>(key);

    if (hit !== undefined) {
      return hit;
    }

    const value = await load();

    // Not awaited: the answer does not wait for the cache, and a failed write is only a log
    void this.cache.set(key, value, STATUS_CACHE_TTL_MS).catch((error: unknown) => {
      this.logger.warn(`Could not cache ${key}: ${String(error)}`);
    });

    return value;
  }

  /** A miss when the cache has nothing, fails or takes longer than the budget. */
  private async read<T extends string>(key: string): Promise<T | undefined> {
    // A timeout signal needs no clean-up: it holds nothing open once the read has answered
    const deadline = new Promise<undefined>((resolve) => {
      AbortSignal.timeout(STATUS_CACHE_READ_BUDGET_MS).addEventListener(
        'abort',
        () => resolve(undefined),
        { once: true }
      );
    });

    try {
      return (await Promise.race([this.cache.get<T>(key), deadline])) ?? undefined;
    } catch (error) {
      this.logger.warn(`Could not read ${key} from the cache: ${String(error)}`);

      return undefined;
    }
  }
}
