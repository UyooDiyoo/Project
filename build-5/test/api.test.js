import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/http/app.js';
import { createMemoryRepository } from '../src/repositories/memory.js';

describe('REST API', () => {
  const server = createAppServer({ repository: createMemoryRepository() });
  let baseUrl;

  before(async () => {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  async function post(path, body, userId = 'ada') {
    return fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-user-id': userId,
      },
      body: JSON.stringify(body),
    });
  }

  async function createPublishedEvent({ capacity = 3, priceCents = 2500 } = {}) {
    const eventResponse = await post('/api/events', {
      title: 'Lagos Tech Meetup',
      city: 'Lagos',
      venue: 'Civic Centre',
      startsAt: '2027-02-10T17:00:00Z',
    }, 'organizer-1');
    assert.equal(eventResponse.status, 201);
    const event = await eventResponse.json();

    const tierResponse = await post(`/api/events/${event.id}/tiers`, {
      name: 'General',
      priceCents,
      capacity,
    }, 'organizer-1');
    assert.equal(tierResponse.status, 201);
    const tier = await tierResponse.json();

    const publishResponse = await post(`/api/events/${event.id}/publish`, {}, 'organizer-1');
    assert.equal(publishResponse.status, 200);
    return { event, tier };
  }

  it('creates events and tiers, publishes, and searches using query filters', async () => {
    const { event, tier } = await createPublishedEvent();

    assert.equal(event.status, 'draft');
    assert.equal(tier.priceCents, 2500);
    assert.equal(tier.sold, 0);

    const response = await fetch(
      `${baseUrl}/api/events?q=meetup&city=lagos&maxPriceCents=2500&sort=price`,
    );
    assert.equal(response.status, 200);
    const events = await response.json();
    assert.equal(events.length, 1);
    assert.equal(events[0].id, event.id);
    assert.equal(events[0].minPriceCents, 2500);

    const invalidSearch = await fetch(`${baseUrl}/api/events?maxPriceCents=1.5`);
    assert.equal(invalidSearch.status, 400);
    assert.equal((await invalidSearch.json()).error.code, 'VALIDATION');
  });

  it('books tickets in whole cents and reports validation and sold-out errors', async () => {
    const { tier } = await createPublishedEvent({ capacity: 2, priceCents: 500 });
    const bookingResponse = await post('/api/bookings', { tierId: tier.id, quantity: 2 });
    assert.equal(bookingResponse.status, 201);
    const booking = await bookingResponse.json();
    assert.equal(booking.status, 'pending');
    assert.equal(booking.amountCents, 1000);

    const soldOut = await post('/api/bookings', { tierId: tier.id, quantity: 1 }, 'bayo');
    assert.equal(soldOut.status, 409);
    assert.equal((await soldOut.json()).error.code, 'SOLD_OUT');

    const invalidQuantity = await post('/api/bookings', { tierId: tier.id, quantity: 11 });
    assert.equal(invalidQuantity.status, 400);
    assert.equal((await invalidQuantity.json()).error.code, 'VALIDATION');
  });

  it('keeps declined payments pending, enforces ownership, and pays only once', async () => {
    const { tier } = await createPublishedEvent();
    const response = await post('/api/bookings', { tierId: tier.id, quantity: 1 }, 'ada');
    const booking = await response.json();

    const otherAttendee = await post(`/api/bookings/${booking.reference}/pay`, {}, 'bayo');
    assert.equal(otherAttendee.status, 403);
    assert.equal((await otherAttendee.json()).error.code, 'FORBIDDEN');

    const declined = await post(`/api/bookings/${booking.reference}/pay`, { decline: true }, 'ada');
    assert.equal(declined.status, 402);
    assert.equal((await declined.json()).error.code, 'PAYMENT_DECLINED');

    const paid = await post(`/api/bookings/${booking.reference}/pay`, {}, 'ada');
    assert.equal(paid.status, 200);
    assert.equal((await paid.json()).status, 'paid');

    const repeatedPayment = await post(`/api/bookings/${booking.reference}/pay`, {}, 'ada');
    assert.equal(repeatedPayment.status, 409);
    assert.equal((await repeatedPayment.json()).error.code, 'INVALID_TRANSITION');
  });

  it('cancels only the owner’s unpaid bookings and releases capacity', async () => {
    const { tier } = await createPublishedEvent({ capacity: 1 });
    const response = await post('/api/bookings', { tierId: tier.id, quantity: 1 }, 'ada');
    const booking = await response.json();

    const otherAttendee = await post(`/api/bookings/${booking.reference}/cancel`, {}, 'bayo');
    assert.equal(otherAttendee.status, 403);

    const cancelled = await post(`/api/bookings/${booking.reference}/cancel`, {}, 'ada');
    assert.equal(cancelled.status, 200);
    assert.equal((await cancelled.json()).status, 'cancelled');

    const payCancelled = await post(`/api/bookings/${booking.reference}/pay`, {}, 'ada');
    assert.equal(payCancelled.status, 409);
    assert.equal((await payCancelled.json()).error.code, 'INVALID_TRANSITION');

    const newBooking = await post('/api/bookings', { tierId: tier.id, quantity: 1 }, 'bayo');
    assert.equal(newBooking.status, 201);
  });

  it('returns a consistent error response for missing resources', async () => {
    const response = await post('/api/events/missing/publish', {});
    assert.equal(response.status, 404);
    assert.deepEqual(await response.json(), {
      error: { code: 'NOT_FOUND', message: 'Event not found' },
    });
  });

  it('only lets the event organizer add tiers and publish', async () => {
    const created = await post('/api/events', {
      title: 'Private Event',
      city: 'Lagos',
      startsAt: '2027-02-10T17:00:00Z',
    }, 'organizer-1');
    const event = await created.json();

    const addTier = await post(`/api/events/${event.id}/tiers`, {
      name: 'General',
      priceCents: 500,
      capacity: 3,
    }, 'another-organizer');
    assert.equal(addTier.status, 403);
    assert.equal((await addTier.json()).error.code, 'FORBIDDEN');

    const publish = await post(`/api/events/${event.id}/publish`, {}, 'another-organizer');
    assert.equal(publish.status, 403);
    assert.equal((await publish.json()).error.code, 'FORBIDDEN');
  });
});
