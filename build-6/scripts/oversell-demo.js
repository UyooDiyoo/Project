import { createSQLiteRepository } from '../src/repositories/sqlite.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { DomainError } from '../src/domain/errors.js';

const repository = createSQLiteRepository(':memory:');

repository.database.prepare(`
  INSERT INTO users (id, name, email, role)
  VALUES (?, ?, ?, ?)
`).run('organizer-1', 'Demo Organizer', 'demo-organizer@example.test', 'organizer');

const eventService = createEventService(repository);
const bookingService = createBookingService(repository, {
  charge: async () => ({ status: 'charged' }),
});

const event = await eventService.createEvent({
  title: 'Last Seat Demo',
  city: 'Lagos',
  venue: 'Demo Hall',
  startsAt: '2027-02-10T17:00:00Z',
}, 'organizer-1');
const tier = await eventService.addTier(event.id, {
  name: 'General',
  priceCents: 500,
  capacity: 1,
}, 'organizer-1');
await eventService.publishEvent(event.id, 'organizer-1');

const attempts = await Promise.all(Array.from({ length: 50 }, (_, index) =>
  bookingService.createBooking(
    { tierId: tier.id, quantity: 1 },
    `attendee-${index + 1}`,
  ).then(
    () => ({ ok: true }),
    (error) => ({ ok: false, code: error instanceof DomainError ? error.code : 'UNKNOWN' }),
  ),
));

const successes = attempts.filter((attempt) => attempt.ok).length;
const soldOut = attempts.filter((attempt) => !attempt.ok && attempt.code === 'SOLD_OUT').length;
const updatedTier = await repository.getTier(tier.id);

console.log(`Bookings succeeded: ${successes}`);
console.log(`Bookings failed with SOLD_OUT: ${soldOut}`);
console.log(`Seats sold: ${updatedTier.sold} / ${updatedTier.capacity}`);

repository.close();
