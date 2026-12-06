import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { signTicketToken, verifyTicketToken } from '../src/lib/ticketToken.js';
import { DomainError } from '../src/domain/errors.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createCheckinService } from '../src/services/checkinService.js';
import { createRateLimiter } from '../src/lib/rateLimit.js';
import { requireRole } from '../src/http/guards.js';

before(() => {
  process.env.TICKET_SIGNING_SECRET = 'build9-test-ticket-secret';
});

describe('Build 9 QR check-in', () => {
  it('rejects forged ticket tokens', () => {
    const token = signTicketToken('BOOKING1');
    assert.throws(
      () => verifyTicketToken(`${token.slice(0, -1)}x`),
      (error) => error instanceof DomainError && error.code === 'INVALID',
    );
  });

  it('rejects duplicate and cancelled ticket scans', async () => {
    const repository = createMemoryRepository();
    await repository.createEvent({
      id: 'event-1',
      organizerId: 'organizer-1',
      title: 'Test',
      city: 'Lagos',
      venue: 'Hall',
      startsAt: '2027-01-01T00:00:00Z',
      status: 'published',
      tierIds: ['tier-1'],
    });
    await repository.createTier({
      id: 'tier-1',
      eventId: 'event-1',
      name: 'General',
      priceCents: 500,
      capacity: 2,
      sold: 2,
    });
    await repository.createBooking({
      id: 'booking-1',
      reference: 'BUILD9001',
      userId: 'attendee-1',
      tierId: 'tier-1',
      quantity: 1,
      amountCents: 500,
      status: 'paid',
      createdAt: '2026-12-01T00:00:00Z',
    });
    const service = createCheckinService(repository, {
      clock: { now: () => new Date('2026-12-06T12:00:00Z') },
    });
    const code = signTicketToken('BUILD9001');
    await service.checkIn(code, { staffUserId: 'staff-1', eventId: 'event-1' });
    await assert.rejects(
      service.checkIn(code, { staffUserId: 'staff-1', eventId: 'event-1' }),
      (error) => error instanceof DomainError &&
        error.code === 'DUPLICATE_SCAN' &&
        typeof error.details.firstUsedAt === 'string',
    );

    await repository.updateBooking({
      id: 'booking-1',
      reference: 'BUILD9001',
      userId: 'attendee-1',
      tierId: 'tier-1',
      quantity: 1,
      amountCents: 500,
      status: 'cancelled',
      createdAt: '2026-12-01T00:00:00Z',
    });
    await assert.rejects(
      service.checkIn(code, { staffUserId: 'staff-1', eventId: 'event-1' }),
      (error) => error instanceof DomainError && error.code === 'INVALID_STATE',
    );
  });

  it('allows exactly one simultaneous scan', async () => {
    const repository = createMemoryRepository();
    await repository.createTier({
      id: 'tier-1',
      eventId: 'event-1',
      name: 'General',
      priceCents: 500,
      capacity: 1,
      sold: 1,
    });
    await repository.createBooking({
      id: 'booking-1',
      reference: 'BUILD9002',
      userId: 'attendee-1',
      tierId: 'tier-1',
      quantity: 1,
      amountCents: 500,
      status: 'paid',
      createdAt: '2026-12-01T00:00:00Z',
    });
    const service = createCheckinService(repository);
    const code = signTicketToken('BUILD9002');
    const results = await Promise.allSettled([
      service.checkIn(code, { staffUserId: 'staff-1' }),
      service.checkIn(code, { staffUserId: 'staff-2' }),
    ]);
    assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
    assert.equal(results.filter((result) => result.status === 'rejected').length, 1);
  });

  it('rejects attendee and organizer roles from staff check-in', () => {
    for (const role of ['attendee', 'organizer']) {
      assert.throws(
        () => requireRole({ id: 'user-1', role }, 'staff'),
        (error) => error instanceof DomainError && error.code === 'FORBIDDEN',
      );
    }
  });

  it('rate limits repeated attempts', () => {
    const limiter = createRateLimiter({ limit: 2, windowMs: 1000 });
    assert.equal(limiter.consume('127.0.0.1', 'login'), true);
    assert.equal(limiter.consume('127.0.0.1', 'login'), true);
    assert.equal(limiter.consume('127.0.0.1', 'login'), false);
  });
});
