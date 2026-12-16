import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { TenantContext } from '../context';
import { TENANT_ROLE, TENANT_SETTING } from './tenant.constants';

/** The only way to reach tenant-scoped tables. */
@Injectable()
export class TenantDatabase {
  constructor(
    private readonly dataSource: DataSource,
    private readonly tenant: TenantContext
  ) {}

  /**
   * Runs `work` in a transaction that can only see and change the rows of the active
   * tenant. Pass the `manager` to repositories and to `EventPublisher.publish`.
   * Fails if there is no active tenant.
   */
  async transaction<T>(work: (manager: EntityManager) => Promise<T>): Promise<T> {
    const tenantId = this.tenant.require();

    return this.dataSource.transaction(async (manager) => {
      // A superuser ignores row-level security, so the transaction gives up that power
      await manager.query(`SET LOCAL ROLE ${TENANT_ROLE}`);
      // `true`: lasts until the end of the transaction, so a pooled connection never keeps it
      await manager.query(`SELECT set_config('${TENANT_SETTING}', $1, true)`, [tenantId]);

      return work(manager);
    });
  }
}
