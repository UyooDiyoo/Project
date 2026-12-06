import test from 'node:test';
import assert from 'node:assert/strict';
import { createBooking, listEvents } from '../public/js/api.js';
import { formatPrice } from '../public/js/ui.js';

test('frontend API fetches the real endpoints and attaches the session bearer token', async () => {
  const originalFetch = globalThis.fetch;
  const originalStorage = globalThis.localStorage;
  const storage = new Map([
    ['gather.session', JSON.stringify({ token: 'signed-token', user: { role: 'attendee' } })],
  ]);
  globalThis.localStorage = {
    getItem: (key) => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
    removeItem: (key) => storage.delete(key),
  };
  const calls = [];
  globalThis.fetch = async (url, options) => {
    calls.push({ url, options });
    const body = url === '/api/events?q=jazz&sort=date'
      ? [{ id: 'event-1' }]
      : { id: 'booking-1' };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  };

  try {
    const events = await listEvents({ q: 'jazz', sort: 'date' });
    assert.deepEqual(events, [{ id: 'event-1' }]);
    const booking = await createBooking({ tierId: 'tier-1', quantity: 1 });
    assert.deepEqual(booking, { id: 'booking-1' });
    assert.equal(calls[0].options.headers.authorization, undefined);
    assert.equal(calls[1].options.headers.authorization, 'Bearer signed-token');
    assert.equal(calls[1].options.body, JSON.stringify({ tierId: 'tier-1', quantity: 1 }));
    assert.equal(formatPrice(250000), '₦2,500');
  } finally {
    globalThis.fetch = originalFetch;
    if (originalStorage === undefined) delete globalThis.localStorage;
    else globalThis.localStorage = originalStorage;
  }
});
