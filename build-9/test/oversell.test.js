import test from 'node:test';
import assert from 'node:assert/strict';
import { createSQLiteRepository } from '../src/repositories/sqlite.js';
import { createEventService } from '../src/services/eventService.js';
import { createBookingService } from '../src/services/bookingService.js';
import { DomainError } from '../src/domain/errors.js';

test('50 simultaneous bookings for one seat produce exactly one success', async () => {
  const repository = createSQLiteRepository(':memory:');

  repository.database.prepare(`
    INSERT INTO users (id, name, email, role)
    VALUES (?, ?, ?, ?)
  `).run('organizer-1', 'Test Organizer', 'oversell-organizer@example.test', 'organizer');

  const eventService = createEventService(repository);
  const bookingService = createBookingService(repository, {
    charge: async () => ({ status: 'charged' }),
  });

  const event = await eventService.createEvent({
    title: 'Last Seat Test',
    city: 'Lagos',
    venue: 'Test Hall',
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
      (error) => ({
        ok: false,
        code: error instanceof DomainError ? error.code : 'UNKNOWN',
      }),
    ),
  ));

  const successes = attempts.filter((attempt) => attempt.ok).length;
  const soldOut = attempts.filter((attempt) => !attempt.ok && attempt.code === 'SOLD_OUT').length;
  const updatedTier = await repository.getTier(tier.id);

  assert.equal(successes, 1);
  assert.equal(soldOut, 49);
  assert.equal(updatedTier.sold, 1);
  assert.equal(updatedTier.sold <= updatedTier.capacity, true);

  repository.close();
});
