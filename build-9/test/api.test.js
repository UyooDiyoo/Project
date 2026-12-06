import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createAppServer } from '../src/http/app.js';
import { createMemoryRepository } from '../src/repositories/memory.js';
import { createSQLiteRepository } from '../src/repositories/sqlite.js';
import { createAuthService } from '../src/services/authService.js';
import { signToken } from '../src/lib/token.js';

process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-only-secret-for-event-ticketing';

describe('REST API authentication and ownership', () => {
  const repository = createMemoryRepository();
  const server = createAppServer({ repository });
  let baseUrl;
  let nextEmail = 1;

  before(async () => {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });

    it('persists SQLite credentials only as an scrypt hash', async () => {
      const repository = createSQLiteRepository(':memory:');
      try {
        const authService = createAuthService(repository);
        const result = await authService.signup({
          email: 'sqlite-auth@example.test',
          password: 'a-private-password',
          role: 'attendee',
        });
        const stored = await repository.getUserByEmail('sqlite-auth@example.test');
        assert.match(stored.passwordHash, /^scrypt\$/);
        assert.equal(JSON.stringify(result).includes('a-private-password'), false);

        const loggedIn = await authService.login({
          email: 'sqlite-auth@example.test',
          password: 'a-private-password',
        });
        assert.equal(loggedIn.user.id, result.user.id);
      } finally {
        repository.close();
      }
    });
    baseUrl = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  });

  async function request(path, { method = 'POST', body, token } = {}) {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    return fetch(`${baseUrl}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  }

  async function signup(role = 'attendee') {
    const email = `user-${nextEmail++}@example.test`;
    const response = await request('/api/auth/signup', {
      body: { email, password: 'correct horse battery', role },
    });
    assert.equal(response.status, 201);
    return { ...(await response.json()), email };
  }

  async function createPublishedEvent(token, { capacity = 3, priceCents = 2500 } = {}) {
    const eventResponse = await request('/api/events', {
      token,
      body: {
        title: 'Lagos Tech Meetup',
        city: 'Lagos',
        venue: 'Civic Centre',
        startsAt: '2027-02-10T17:00:00Z',
      },
    });
    assert.equal(eventResponse.status, 201);
    const event = await eventResponse.json();

    const tierResponse = await request(`/api/events/${event.id}/tiers`, {
      token,
      body: { name: 'General', priceCents, capacity },
    });
    assert.equal(tierResponse.status, 201);
    const tier = await tierResponse.json();

    const publishResponse = await request(`/api/events/${event.id}/publish`, { token, body: {} });
    assert.equal(publishResponse.status, 200);
    return { event, tier };
  }

  it('signs up and logs in without returning or storing a plaintext password', async () => {
    const email = 'signup@example.test';
    const signupResponse = await request('/api/auth/signup', {
      body: { email, password: 'secret-password', role: 'attendee' },
    });
    assert.equal(signupResponse.status, 201);
    const signupResult = await signupResponse.json();
    assert.equal(signupResult.user.email, email);
    assert.equal(signupResult.user.role, 'attendee');
    assert.ok(signupResult.token);
    assert.equal(JSON.stringify(signupResult).includes('secret-password'), false);

    const storedUser = await repository.getUserByEmail(email);
    assert.match(storedUser.passwordHash, /^scrypt\$/);
    assert.equal('password' in storedUser, false);

    const duplicate = await request('/api/auth/signup', {
      body: { email, password: 'another-password', role: 'attendee' },
    });
    assert.equal(duplicate.status, 409);
    assert.equal((await duplicate.json()).error.code, 'EMAIL_TAKEN');

    const shortPassword = await request('/api/auth/signup', {
      body: { email: 'short@example.test', password: 'short', role: 'attendee' },
    });
    assert.equal(shortPassword.status, 400);
    assert.equal((await shortPassword.json()).error.code, 'VALIDATION');

    const correctLogin = await request('/api/auth/login', {
      body: { email, password: 'secret-password' },
    });
    assert.equal(correctLogin.status, 200);
    assert.equal((await correctLogin.json()).user.id, signupResult.user.id);

    const wrongPassword = await request('/api/auth/login', {
      body: { email, password: 'wrong-password' },
    });
    const unknownEmail = await request('/api/auth/login', {
      body: { email: 'unknown@example.test', password: 'wrong-password' },
    });
    assert.equal(wrongPassword.status, 401);
    assert.equal(unknownEmail.status, 401);
    assert.deepEqual((await wrongPassword.json()).error, (await unknownEmail.json()).error);
  });

  it('rejects missing, invalid and expired bearer tokens', async () => {
    const missing = await request('/api/auth/me', { method: 'GET' });
    const invalid = await request('/api/auth/me', { method: 'GET', token: 'not.a.token' });
    const expiredToken = signToken({ sub: 'any-user', role: 'attendee' }, { expiresInSeconds: -1 });
    const expired = await request('/api/auth/me', { method: 'GET', token: expiredToken });
    const validParts = signToken({ sub: 'any-user', role: 'attendee' }).split('.');
    const wrongAlgorithmHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const signedWrongAlgorithm = `${wrongAlgorithmHeader}.${validParts[1]}.${createHmac('sha256', process.env.JWT_SECRET)
      .update(`${wrongAlgorithmHeader}.${validParts[1]}`).digest('base64url')}`;
    const wrongAlgorithm = await request('/api/auth/me', { method: 'GET', token: signedWrongAlgorithm });

    for (const response of [missing, invalid, expired, wrongAlgorithm]) {
      assert.equal(response.status, 401);
      assert.equal((await response.json()).error.code, 'UNAUTHENTICATED');
    }
  });

  it('creates events, tiers, publishes, searches and reads event details', async () => {
    const organizer = await signup('organizer');
    const { event, tier } = await createPublishedEvent(organizer.token);

    assert.equal(event.status, 'draft');
    assert.equal(tier.priceCents, 2500);
    assert.equal(tier.sold, 0);

    const response = await request(
      '/api/events?q=meetup&city=lagos&maxPriceCents=2500&sort=price',
      { method: 'GET' },
    );
    assert.equal(response.status, 200);
    const events = await response.json();
    assert.equal(events.length, 1);
    assert.equal(events[0].id, event.id);
    assert.equal(events[0].minPriceCents, 2500);

    const details = await request(`/api/events/${event.id}`, { method: 'GET' });
    assert.equal((await details.json()).tiers[0].id, tier.id);

    const invalidSearch = await request('/api/events?maxPriceCents=1.5', { method: 'GET' });
    assert.equal(invalidSearch.status, 400);
    assert.equal((await invalidSearch.json()).error.code, 'VALIDATION');
  });

  it('enforces role checks and organizer event ownership on the server', async () => {
    const attendee = await signup('attendee');
    const attendeeCreate = await request('/api/events', {
      token: attendee.token,
      body: { title: 'No', city: 'Lagos', startsAt: '2027-02-10T17:00:00Z' },
    });
    assert.equal(attendeeCreate.status, 403);
    assert.equal((await attendeeCreate.json()).error.code, 'FORBIDDEN');

    const organizer = await signup('organizer');
    const otherOrganizer = await signup('organizer');
    const { event } = await createPublishedEvent(organizer.token);
    const update = await request(`/api/events/${event.id}/publish`, {
      token: otherOrganizer.token,
      body: {},
    });
    assert.equal(update.status, 403);
    assert.equal((await update.json()).error.code, 'FORBIDDEN');
  });

  it('books tickets, rejects wrong roles, and preserves payment ownership rules', async () => {
    const organizer = await signup('organizer');
    const attendee = await signup('attendee');
    const otherAttendee = await signup('attendee');
    const { tier } = await createPublishedEvent(organizer.token, { capacity: 2, priceCents: 500 });

    const wrongRole = await request('/api/bookings', {
      token: organizer.token,
      body: { tierId: tier.id, quantity: 1 },
    });
    assert.equal(wrongRole.status, 403);

    const bookingResponse = await request('/api/bookings', {
      token: attendee.token,
      body: { tierId: tier.id, quantity: 1 },
    });
    assert.equal(bookingResponse.status, 201);
    const booking = await bookingResponse.json();
    assert.equal(booking.status, 'pending');
    assert.equal(booking.amountCents, 500);

    const otherPay = await request(`/api/bookings/${booking.reference}/pay`, {
      token: otherAttendee.token,
      body: {},
    });
    assert.equal(otherPay.status, 403);

    const declined = await request(`/api/bookings/${booking.reference}/pay`, {
      token: attendee.token,
      body: { decline: true },
    });
    assert.equal(declined.status, 402);
    assert.equal((await declined.json()).error.code, 'PAYMENT_DECLINED');

    const paid = await request(`/api/bookings/${booking.reference}/pay`, {
      token: attendee.token,
      body: {},
    });
    assert.equal(paid.status, 200);
    assert.equal((await paid.json()).status, 'paid');
  });

  it('hides another attendee’s booking from reads, lists and cancellation', async () => {
    const organizer = await signup('organizer');
    const attendeeA = await signup('attendee');
    const attendeeB = await signup('attendee');
    const { tier } = await createPublishedEvent(organizer.token, { capacity: 1 });
    const created = await request('/api/bookings', {
      token: attendeeA.token,
      body: { tierId: tier.id, quantity: 1 },
    });
    const booking = await created.json();

    const otherRead = await request(`/api/bookings/${booking.reference}`, {
      method: 'GET',
      token: attendeeB.token,
    });
    assert.equal(otherRead.status, 404);
    assert.equal((await otherRead.json()).error.code, 'NOT_FOUND');

    const otherCancel = await request(`/api/bookings/${booking.reference}/cancel`, {
      token: attendeeB.token,
      body: {},
    });
    assert.equal(otherCancel.status, 404);
    assert.equal((await otherCancel.json()).error.code, 'NOT_FOUND');

    const otherList = await request('/api/bookings', { method: 'GET', token: attendeeB.token });
    assert.deepEqual(await otherList.json(), []);
    const ownerList = await request('/api/bookings', { method: 'GET', token: attendeeA.token });
    assert.equal((await ownerList.json())[0].reference, booking.reference);
  });
});
