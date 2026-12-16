// The app is bundled by rspack into a single main.js, so TypeORM cannot discover
// migration files from a glob at runtime. Register every migration class here,
// in any order (TypeORM sorts them by the timestamp in the class name).
import { CreateTenants1797379200000 } from './1797379200000-CreateTenants';

export const migrations: (new () => object)[] = [CreateTenants1797379200000];
