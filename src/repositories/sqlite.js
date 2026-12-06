import { openDatabase } from '../db/connection.js';
import { DomainError } from '../domain/errors.js';

function eventFromRow(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    organizerId: row.organizer_id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    startsAt: row.starts_at,
    status: row.status,
  };
}

function tierFromRow(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    sold: row.sold,
  };
}

function bookingFromRow(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    reference: row.reference,
    userId: row.user_id,
    tierId: row.tier_id,
    quantity: row.quantity,
    amountCents: row.amount_cents,
    status: row.status,
    createdAt: row.created_at,
    holdExpiresAt: row.hold_expires_at ?? undefined,
    checkedInAt: row.checked_in_at ?? undefined,
    holdExpiresAt: row.hold_expires_at ?? undefined,
  };
}

function userFromRow(row) {
  if (!row) return undefined;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    passwordHash: row.password_hash,
  };
}

export class SQLiteRepository {
  constructor(databasePath) {
    this.database = openDatabase(databasePath);
  }

  async createEvent(event) {
    this.database.prepare(`
      INSERT OR IGNORE INTO users (id, name, email, role)
      VALUES (?, ?, ?, 'organizer')
    `).run(event.organizerId, event.organizerId, `${event.organizerId}@example.test`);
    this.database.prepare(`
      INSERT INTO events (id, organizer_id, title, city, venue, starts_at, status)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(event.id, event.organizerId, event.title, event.city, event.venue, event.startsAt, event.status);
    return event;
  }

  async createUser(user) {
    try {
      this.database.prepare(`
        INSERT INTO users (id, name, email, role, password_hash)
        VALUES (?, ?, ?, ?, ?)
      `).run(user.id, user.name, user.email, user.role, user.passwordHash);
    } catch (error) {
      if (await this.getUserByEmail(user.email)) {
        throw new DomainError('EMAIL_TAKEN', 'An account with this email already exists');
      }
      throw error;
    }
    return user;
  }

  async getUserByEmail(email) {
    return userFromRow(this.database.prepare(`
      SELECT id, name, email, role, password_hash FROM users WHERE email = ?
    `).get(email));
  }

  async getUserById(id) {
    return userFromRow(this.database.prepare(`
      SELECT id, name, email, role, password_hash FROM users WHERE id = ?
    `).get(id));
  }

  async getEvent(id) {
    const row = this.database.prepare(`
      SELECT id, organizer_id, title, city, venue, starts_at, status
      FROM events WHERE id = ?
    `).get(id);
    const event = eventFromRow(row);
    if (event) event.tierIds = (await this.listTiersForEvent(id)).map((tier) => tier.id);
    return event;
  }

  async listEvents() {
    const rows = this.database.prepare(`
      SELECT id, organizer_id, title, city, venue, starts_at, status
      FROM events
    `).all();
    const events = rows.map(eventFromRow);
    await Promise.all(events.map(async (event) => {
      event.tierIds = (await this.listTiersForEvent(event.id)).map((tier) => tier.id);
    }));
    return events;
  }

  async updateEvent(event) {
    this.database.prepare(`
      UPDATE events
      SET organizer_id = ?, title = ?, city = ?, venue = ?, starts_at = ?, status = ?
      WHERE id = ?
    `).run(event.organizerId, event.title, event.city, event.venue, event.startsAt, event.status, event.id);
    return event;
  }

  async createTier(tier) {
    this.database.prepare(`
      INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(tier.id, tier.eventId, tier.name, tier.priceCents, tier.capacity, tier.sold);
    return tier;
  }

  async getTier(id) {
    const row = this.database.prepare(`
      SELECT id, event_id, name, price_cents, capacity, sold
      FROM ticket_tiers WHERE id = ?
    `).get(id);
    return tierFromRow(row);
  }

  async listTiersForEvent(eventId) {
    const rows = this.database.prepare(`
      SELECT id, event_id, name, price_cents, capacity, sold
      FROM ticket_tiers WHERE event_id = ?
    `).all(eventId);
    return rows.map(tierFromRow);
  }

  async updateTier(tier) {
    this.database.prepare(`
      UPDATE ticket_tiers
      SET name = ?, price_cents = ?, capacity = ?, sold = ?
      WHERE id = ?
    `).run(tier.name, tier.priceCents, tier.capacity, tier.sold, tier.id);
    return tier;
  }

  async reserveTierSeats(tierId, quantity) {
    const result = this.database.prepare(`
      UPDATE ticket_tiers
      SET sold = sold + ?
      WHERE id = ? AND sold + ? <= capacity
    `).run(quantity, tierId, quantity);

    if (result.changes !== 1) {
      const tier = this.getTier(tierId);
      const seatsLeft = tier ? tier.capacity - tier.sold : 0;
      throw new DomainError(
        'SOLD_OUT',
        tier && seatsLeft > 0
          ? `Only ${seatsLeft} ticket(s) left in ${tier.name}`
          : 'Ticket tier is sold out',
        { seatsLeft },
      );
    }
    return this.getTier(tierId);
  }

  async releaseTierSeats(tierId, quantity) {
    const result = this.database.prepare(`
      UPDATE ticket_tiers
      SET sold = sold - ?
      WHERE id = ? AND sold >= ?
    `).run(quantity, tierId, quantity);

    if (result.changes !== 1) {
      throw new DomainError('INVALID_STATE', 'The ticket tier cannot release that many seats');
    }
    return this.getTier(tierId);
  }

  async createBooking(booking) {
    this.database.prepare(`
      INSERT OR IGNORE INTO users (id, name, email, role)
      VALUES (?, ?, ?, 'attendee')
    `).run(booking.userId, booking.userId, `${booking.userId}@example.test`);
    this.database.prepare(`
      INSERT INTO bookings (id, reference, user_id, tier_id, quantity, amount_cents, status, created_at, hold_expires_at, checked_in_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      booking.id,
      booking.reference,
      booking.userId,
      booking.tierId,
      booking.quantity,
      booking.amountCents,
      booking.status,
      booking.createdAt,
      booking.holdExpiresAt ?? null,
      booking.checkedInAt ?? null,
    );
    return booking;
  }

  async getBookingByReference(reference) {
    const row = this.database.prepare(`
      SELECT id, reference, user_id, tier_id, quantity, amount_cents, status, created_at, hold_expires_at, checked_in_at
      FROM bookings WHERE reference = ?
    `).get(reference);
    return bookingFromRow(row);
  }

  async listBookingsByUser(userId) {
    return this.database.prepare(`
      SELECT id, reference, user_id, tier_id, quantity, amount_cents, status, created_at, hold_expires_at, checked_in_at
      FROM bookings WHERE user_id = ? ORDER BY created_at DESC
    `).all(userId).map(bookingFromRow);
  }

  async updateBooking(booking) {
    this.database.prepare(`
      UPDATE bookings
      SET user_id = ?, tier_id = ?, quantity = ?, amount_cents = ?, status = ?, created_at = ?, hold_expires_at = ?, checked_in_at = ?
      WHERE id = ?
    `).run(
      booking.userId,
      booking.tierId,
      booking.quantity,
      booking.amountCents,
      booking.status,
      booking.createdAt,
      booking.holdExpiresAt ?? null,
      booking.checkedInAt ?? null,
      booking.id,
    );
    return booking;
  }

  async compareAndSwapBookingStatus(bookingId, expectedStatus, nextStatus) {
    const result = this.database.prepare(`
      UPDATE bookings SET status = ?
      WHERE id = ? AND status = ?
    `).run(nextStatus, bookingId, expectedStatus);
    if (result.changes !== 1) return undefined;
    const row = this.database.prepare(`
      SELECT id, reference, user_id, tier_id, quantity, amount_cents, status, created_at, hold_expires_at, checked_in_at
      FROM bookings WHERE id = ?
    `).get(bookingId);
    return bookingFromRow(row);
  }

  async compareAndSetBookingStatus(bookingId, expectedStatus, nextStatus) {
    return this.compareAndSwapBookingStatus(bookingId, expectedStatus, nextStatus);
  }

  async listBookings() {
    const rows = this.database.prepare(`
      SELECT id, reference, user_id, tier_id, quantity, amount_cents, status, created_at, hold_expires_at, checked_in_at
      FROM bookings
    `).all();
    return rows.map(bookingFromRow);
  }

  async getWaitlist(tierId) {
    return this.database.prepare(`
      SELECT tier_id, user_id, quantity, joined_at
      FROM waitlist_entries WHERE tier_id = ? ORDER BY joined_at
    `).all(tierId).map((row) => ({
      tierId: row.tier_id,
      userId: row.user_id,
      quantity: row.quantity,
      joinedAt: row.joined_at,
    }));
  }

  async addWaitlistEntry(tierId, entry) {
    try {
      this.database.prepare(`
        INSERT INTO waitlist_entries (tier_id, user_id, quantity, joined_at)
        VALUES (?, ?, ?, ?)
      `).run(tierId, entry.userId, entry.quantity, entry.joinedAt);
    } catch (error) {
      if (String(error.message).includes('UNIQUE')) {
        throw new DomainError('ALREADY_ON_WAITLIST', 'You are already on the waitlist');
      }
      throw error;
    }
    const entries = await this.getWaitlist(tierId);
    return { entries, position: entries.length };
  }

  async removeWaitlistEntry(tierId, userId) {
    this.database.prepare(`
      DELETE FROM waitlist_entries WHERE tier_id = ? AND user_id = ?
    `).run(tierId, userId);
  }

  async getWaitlistOffer(tierId) {
    const row = this.database.prepare(`
      SELECT tier_id, user_id, quantity, offered_at, expires_at
      FROM waitlist_offers WHERE tier_id = ?
    `).get(tierId);
    return row ? {
      tierId: row.tier_id,
      userId: row.user_id,
      quantity: row.quantity,
      offeredAt: row.offered_at,
      expiresAt: row.expires_at,
    } : undefined;
  }

  async setWaitlistOffer(tierId, offer) {
    if (!offer) {
      this.database.prepare(`DELETE FROM waitlist_offers WHERE tier_id = ?`).run(tierId);
      return undefined;
    }
    this.database.prepare(`
      INSERT OR REPLACE INTO waitlist_offers
        (tier_id, user_id, quantity, offered_at, expires_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      tierId,
      offer.userId,
      offer.quantity,
      offer.offeredAt,
      offer.expiresAt,
    );
    return offer;
  }

  async atomicCheckInByReference(reference, checkedInAt) {
    const result = this.database.prepare(`
      UPDATE bookings
      SET status = 'checked_in', checked_in_at = ?
      WHERE reference = ? AND status = 'paid'
    `).run(checkedInAt, reference);
    if (result.changes === 1) {
      return this.getBookingByReference(reference);
    }
    return undefined;
  }

  close() {
    this.database.close();
  }
}

export function createSQLiteRepository(databasePath) {
  return new SQLiteRepository(databasePath);
}
