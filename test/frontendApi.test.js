import test from 'node:test';
import assert from 'node:assert/strict';
import { createBooking, getEvent, listEvents, pay } from '../public/js/api.js';
import { formatPrice } from '../public/js/ui.js';

test('mock event API filters and returns the event and tier shapes used by the pages', async () => {
  const events = await listEvents({ q: 'JAZZ', city: 'abuja', sort: 'price' });
  assert.equal(events.length, 1);
  assert.equal(events[0].id, 'abuja-jazz-night');
  assert.equal(events[0].minPriceCents, 500000);
  assert.equal(events[0].seatsLeft, 0);

  const event = await getEvent('lagos-tech-meetup');
  assert.equal(event.title, 'Lagos Tech Meetup');
  assert.equal(event.tiers[0].priceCents, 250000);
});

test('mock booking enforces quantity and availability and allows retry after a declined payment', async () => {
  assert.equal(formatPrice(250000), '₦2,500');
  await assert.rejects(
    createBooking({ tierId: 'lagos-tech-general', quantity: 11 }),
    { code: 'VALIDATION' },
  );
  await assert.rejects(
    createBooking({ tierId: 'abuja-jazz-standard', quantity: 1 }),
    { code: 'SOLD_OUT' },
  );

  const booking = await createBooking({ tierId: 'lagos-tech-general', quantity: 2 });
  assert.equal(booking.status, 'pending');
  assert.equal(booking.amountCents, 500000);
  assert.ok(Date.parse(booking.holdExpiresAt) > Date.now());

  await assert.rejects(
    pay(booking.reference, { decline: true }),
    { code: 'PAYMENT_DECLINED' },
  );
  const paidBooking = await pay(booking.reference);
  assert.equal(paidBooking.status, 'paid');
  assert.equal(paidBooking.reference, booking.reference);
});
