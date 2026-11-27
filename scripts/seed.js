import { createSQLiteRepository } from '../src/repositories/sqlite.js';
import { DEFAULT_DATABASE_PATH } from '../src/db/connection.js';

const repository = createSQLiteRepository();

repository.database.prepare(`
  INSERT OR IGNORE INTO users (id, name, email, role)
  VALUES (?, ?, ?, ?)
`).run('organizer-1', 'Seed Organizer', 'organizer@example.test', 'organizer');

repository.database.prepare(`
  INSERT OR IGNORE INTO users (id, name, email, role)
  VALUES (?, ?, ?, ?)
`).run('attendee-1', 'Seed Attendee', 'attendee@example.test', 'attendee');

repository.database.prepare(`
  INSERT OR IGNORE INTO events (id, organizer_id, title, city, venue, starts_at, status)
  VALUES (?, ?, ?, ?, ?, ?, ?)
`).run(
  'seed-event-1',
  'organizer-1',
  'Lagos Tech Meetup',
  'Lagos',
  'Civic Centre',
  '2027-02-10T17:00:00.000Z',
  'published',
);

repository.database.prepare(`
  INSERT OR IGNORE INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
  VALUES (?, ?, ?, ?, ?, ?)
`).run('seed-tier-1', 'seed-event-1', 'General', 2500, 100, 0);

console.log(`Seeded SQLite database at ${DEFAULT_DATABASE_PATH}`);
repository.close();
