// The app is bundled by rspack into a single main.js, so TypeORM cannot discover
// migration files from a glob at runtime. Register every migration class here,
// in any order (TypeORM sorts them by the timestamp in the class name).
//
// import { CreateBookings1700000000000 } from './1700000000000-CreateBookings';
// export const migrations = [CreateBookings1700000000000];

export const migrations: (new () => object)[] = [];
