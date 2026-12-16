import { Module } from '@nestjs/common';
import { TenantContextModule } from '../context';
import { TenantDatabase } from './tenant-database.service';

/** Needs `TypeOrmModule.forRoot(...)` in the service. */
@Module({
  imports: [TenantContextModule],
  providers: [TenantDatabase],
  exports: [TenantDatabase],
})
export class TenantDatabaseModule {}
