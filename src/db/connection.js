import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_DATABASE_PATH = fileURLToPath(new URL('../../data/app.sqlite', import.meta.url));
const SCHEMA_PATH = fileURLToPath(new URL('./schema.sql', import.meta.url));

export function openDatabase(databasePath = DEFAULT_DATABASE_PATH) {
  if (databasePath !== ':memory:') {
    mkdirSync(dirname(resolve(databasePath)), { recursive: true });
  }

  const database = new DatabaseSync(databasePath);
  database.exec('PRAGMA foreign_keys = ON');
  database.exec(readFileSync(SCHEMA_PATH, 'utf8'));
  const userColumns = database.prepare('PRAGMA table_info(users)').all();
  if (!userColumns.some((column) => column.name === 'password_hash')) {
    database.exec('ALTER TABLE users ADD COLUMN password_hash TEXT');
  }
  const bookingColumns = database.prepare('PRAGMA table_info(bookings)').all();
  if (!bookingColumns.some((column) => column.name === 'hold_expires_at')) {
    database.exec('ALTER TABLE bookings ADD COLUMN hold_expires_at TEXT');
  }
  const refreshedBookingColumns = database.prepare('PRAGMA table_info(bookings)').all();
  if (!refreshedBookingColumns.some((column) => column.name === 'checked_in_at')) {
    database.exec('ALTER TABLE bookings ADD COLUMN checked_in_at TEXT');
  }
  const bookingsSql = database.prepare(
    "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'bookings'",
  ).get()?.sql ?? '';
  if (!bookingsSql.includes('checked_in')) {
    database.exec(`
      PRAGMA foreign_keys = OFF;
      BEGIN;
      CREATE TABLE bookings_build8 (
        id TEXT PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        user_id TEXT NOT NULL,
        tier_id TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity >= 1),
        amount_cents INTEGER NOT NULL CHECK (amount_cents >= 0),
        status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled', 'refunded', 'checked_in')),
        created_at TEXT NOT NULL,
        hold_expires_at TEXT,
        checked_in_at TEXT,
        FOREIGN KEY (user_id) REFERENCES users(id),
        FOREIGN KEY (tier_id) REFERENCES ticket_tiers(id)
      );
      INSERT INTO bookings_build8
        (id, reference, user_id, tier_id, quantity, amount_cents, status, created_at, hold_expires_at, checked_in_at)
      SELECT id, reference, user_id, tier_id, quantity, amount_cents, status, created_at, hold_expires_at, NULL
      FROM bookings;
      DROP TABLE bookings;
      ALTER TABLE bookings_build8 RENAME TO bookings;
      COMMIT;
      PRAGMA foreign_keys = ON;
    `);
  }
  return database;
}

export { DEFAULT_DATABASE_PATH };
