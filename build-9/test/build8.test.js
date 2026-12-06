import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { calculateRefund } from '../src/domain/refundPolicy.js';
import { DomainError } from '../src/domain/errors.js';
import { createClock } from '../src/lib/clock.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createBookingService } from '../src/services/bookingService.js';
import { createWaitlistService } from '../src/services/waitlistService.js';
import { createSeatService } from '../src/services/seatService.js';
import { runMaintenance } from '../src/jobs/maintenance.js';

const DAY = 24 * 60 * 60 * 1000;
const throwsCode = (fn, code) =>
  assert.throws(fn, (error) => error instanceof DomainError && error.code === code);

describe('Build 8 rules', () => {
  it('applies each refund boundary to whole cents', () => {
    const now = '2027-01-01T00:00:00.000Z';
    assert.equal(calculateRefund({ amountCents: 1001, startsAt: new Date(Date.parse(now) + 7 * DAY).toISOString(), now }), 1001);
    assert.equal(calculateRefund({ amountCents: 1001, startsAt: new Date(Date.parse(now) + 7 * DAY - 1).toISOString(), now }), 500);
    assert.equal(calculateRefund({ amountCents: 1001, startsAt: new Date(Date.parse(now) + 2 * DAY).toISOString(), now }), 500);
    assert.equal(calculateRefund({ amountCents: 1001, startsAt: new Date(Date.parse(now) + 2 * DAY - 1).toISOString(), now }), 0);
    throwsCode(() => calculateRefund({ amountCents: 1001, startsAt: now, now }), 'EVENT_STARTED');
  });

  it('cancels a paid booking once and refunds it', async () => {
    const repository = createMemoryRepository();
    const clock = createClock('2027-01-01T00:00:00Z');
    await repository.createEvent({
      id: 'event-1', organizerId: 'org-1', title: 'Event', city: 'Lagos',
      venue: 'Hall', startsAt: '2027-01-08T00:00:00Z', status: 'published', tierIds: ['tier-1'],
    });
    await repository.createTier({
      id: 'tier-1', eventId: 'event-1', name: 'General',
      priceCents: 1001, capacity: 2, sold: 1,
    });
    await repository.createBooking({
      id: 'booking-1', reference: 'ABCDEFG2', userId: 'user-1', tierId: 'tier-1',
      quantity: 1, amountCents: 1001, status: 'paid', createdAt: clock.now().toISOString(),
    });
    let refundCents;
    const service = createBookingService(repository, {
      charge: async () => ({ status: 'success' }),
      refund: async ({ amountCents }) => { refundCents = amountCents; return { status: 'refunded' }; },
    }, { clock });

    const result = await service.cancelBooking('ABCDEFG2', 'user-1');
    assert.equal(result.status, 'refunded');
    assert.equal(refundCents, 1001);
    await assert.rejects(
      service.cancelBooking('ABCDEFG2', 'user-1'),
      (error) => error instanceof DomainError && error.code === 'INVALID_STATE',
    );
    assert.equal((await repository.getTier('tier-1')).sold, 0);
  });

  it('offers waitlist entries in order and passes an expired offer', async () => {
    const repository = createMemoryRepository();
    const clock = createClock('2027-01-01T00:00:00Z');
    await repository.createTier({ id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 500, capacity: 1, sold: 1 });
    const waitlist = createWaitlistService(repository, { clock, offerTimeMs: 60 * 1000 });
    await waitlist.join('tier-1', 'A', 1);
    await waitlist.join('tier-1', 'B', 1);
    await repository.updateTier({ id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 500, capacity: 1, sold: 0 });

    const aOffer = await waitlist.offerNext('tier-1');
    assert.equal(aOffer.userId, 'A');
    assert.equal((await repository.getTier('tier-1')).sold, 1);
    clock.setNow('2027-01-01T00:01:01Z');
    await assert.rejects(
      waitlist.accept('tier-1', 'A'),
      (error) => error instanceof DomainError && error.code === 'OFFER_EXPIRED',
    );
    const bOffer = await repository.getWaitlistOffer('tier-1');
    assert.equal(bOffer.userId, 'B');
  });

  it('expires an unpaid hold once and offers the released seat', async () => {
    const repository = createMemoryRepository();
    const clock = createClock('2027-01-01T00:20:00Z');
    await repository.createTier({ id: 'tier-1', eventId: 'event-1', name: 'General', priceCents: 500, capacity: 1, sold: 1 });
    await repository.createBooking({
      id: 'booking-1', reference: 'HOLD0001', userId: 'user-1', tierId: 'tier-1',
      quantity: 1, amountCents: 500, status: 'pending', createdAt: '2027-01-01T00:00:00Z',
    });
    const waitlist = createWaitlistService(repository, { clock });
    await waitlist.join('tier-1', 'A', 1);
    const seatService = createSeatService(repository, waitlist);
    const result = await runMaintenance(repository, {
      clock,
      holdTimeMs: 15 * 60 * 1000,
      seatService,
    });
    assert.equal(result.cancelled, 1);
    assert.equal((await repository.getBookingByReference('HOLD0001')).status, 'cancelled');
    assert.equal((await repository.getTier('tier-1')).sold, 1);
    assert.equal((await repository.getWaitlistOffer('tier-1')).userId, 'A');
  });
});
