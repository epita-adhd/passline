// The app is bundled by rspack into a single main.js, so TypeORM cannot discover
// migration files from a glob at runtime. Register every migration class here,
// in any order (TypeORM sorts them by the timestamp in the class name).
import { CreateTenants1797379200000 } from './1797379200000-CreateTenants';
import { CreateUsers1797382800000 } from './1797382800000-CreateUsers';
import { CreateMemberships1797386400000 } from './1797386400000-CreateMemberships';
import { CreateRefreshTokens1797390000000 } from './1797390000000-CreateRefreshTokens';

export const migrations: (new () => object)[] = [
  CreateTenants1797379200000,
  CreateUsers1797382800000,
  CreateMemberships1797386400000,
  CreateRefreshTokens1797390000000,
];
