import { mockEvents, mockTiers } from './mockData.js';

const HOLD_DURATION_MS = 10 * 60 * 1000;
const bookings = new Map();
const holdTimers = new Map();
let nextBookingNumber = 1;

export class ApiError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.error = { code, message };
  }
}

function requireInteger(value, field, minimum) {
  const parsed = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  if (!Number.isSafeInteger(parsed) || parsed < minimum) {
    throw new ApiError('VALIDATION', `${field} must be a whole number of at least ${minimum}`);
  }
  return parsed;
}

function summarizeEvent(event) {
  const tiers = mockTiers.filter((tier) => tier.eventId === event.id);
  return {
    id: event.id,
    title: event.title,
    city: event.city,
    venue: event.venue,
    startsAt: event.startsAt,
    status: event.status,
    tierCount: tiers.length,
    minPriceCents: tiers.length ? Math.min(...tiers.map((tier) => tier.priceCents)) : null,
    seatsLeft: tiers.reduce((total, tier) => total + tier.capacity - tier.sold, 0),
  };
}

function compareText(first, second) {
  return first < second ? -1 : first > second ? 1 : 0;
}

function parseBoundDate(value, field, endOfDay = false) {
  const timestamp = new Date(value).getTime();
  if (Number.isNaN(timestamp)) {
    throw new ApiError('VALIDATION', `${field} must be a valid date`);
  }
  return endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(String(value))
    ? timestamp + 24 * 60 * 60 * 1000 - 1
    : timestamp;
}

export async function listEvents(criteria = {}) {
  const {
    q,
    city,
    from,
    to,
    maxPriceCents,
    onlyAvailable,
    sort = 'date',
  } = criteria;
  const searchText = typeof q === 'string' ? q.trim().toLowerCase() : '';
  const wantedCity = typeof city === 'string' ? city.trim().toLowerCase() : '';
  const maxPrice = maxPriceCents === undefined || maxPriceCents === ''
    ? undefined
    : requireInteger(maxPriceCents, 'maxPriceCents', 0);
  const fromTime = from ? parseBoundDate(from, 'from') : undefined;
  const toTime = to ? parseBoundDate(to, 'to', true) : undefined;

  if (!['date', 'price', 'availability'].includes(sort)) {
    throw new ApiError('VALIDATION', 'sort must be one of: date, price, availability');
  }
  let availableFilter = onlyAvailable;
  if (availableFilter === 'true') availableFilter = true;
  if (availableFilter === 'false') availableFilter = false;
  if (availableFilter !== undefined && typeof availableFilter !== 'boolean') {
    throw new ApiError('VALIDATION', 'onlyAvailable must be true or false');
  }

  const events = mockEvents
    .filter((event) => event.status === 'published')
    .map(summarizeEvent)
    .filter((event) => {
      if (searchText && !`${event.title} ${event.venue}`.toLowerCase().includes(searchText)) return false;
      if (wantedCity && event.city.toLowerCase() !== wantedCity) return false;

      const eventTime = new Date(event.startsAt).getTime();
      if (fromTime !== undefined && eventTime < fromTime) return false;
      if (toTime !== undefined && eventTime > toTime) return false;
      if (maxPrice !== undefined && (event.minPriceCents === null || event.minPriceCents > maxPrice)) {
        return false;
      }
      if (availableFilter === true && event.seatsLeft <= 0) return false;
      return true;
    });

  const byTitle = (first, second) =>
    compareText(first.title.toLowerCase(), second.title.toLowerCase()) ||
    compareText(first.id, second.id);

  if (sort === 'date') {
    events.sort((first, second) => compareText(first.startsAt, second.startsAt) || byTitle(first, second));
  } else if (sort === 'price') {
    events.sort((first, second) =>
      (first.minPriceCents ?? Infinity) - (second.minPriceCents ?? Infinity) || byTitle(first, second));
  } else {
    events.sort((first, second) => second.seatsLeft - first.seatsLeft || byTitle(first, second));
  }

  return events;
}

export async function getEvent(eventId) {
  const event = mockEvents.find((item) => item.id === eventId && item.status === 'published');
  if (!event) throw new ApiError('NOT_FOUND', 'Event not found', 404);
  return {
    ...event,
    tiers: mockTiers
      .filter((tier) => tier.eventId === eventId)
      .map((tier) => ({ ...tier })),
  };
}

function clearHold(reference) {
  const timer = holdTimers.get(reference);
  if (timer !== undefined) clearTimeout(timer);
  holdTimers.delete(reference);
}

function releaseHold(booking) {
  if (booking.status !== 'pending') return;
  const tier = mockTiers.find((item) => item.id === booking.tierId);
  if (tier) tier.sold = Math.max(0, tier.sold - booking.quantity);
  booking.status = 'cancelled';
  booking.holdExpired = true;
  clearHold(booking.reference);
}

export async function createBooking(input, userId = 'attendee-1') {
  const tierId = typeof input?.tierId === 'string' ? input.tierId.trim() : '';
  if (!tierId) throw new ApiError('VALIDATION', 'tierId is required');
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new ApiError('VALIDATION', 'x-user-id is required');
  }

  const quantity = requireInteger(input.quantity, 'quantity', 1);
  if (quantity > 10) {
    throw new ApiError('VALIDATION', 'quantity must be no more than 10');
  }

  const tier = mockTiers.find((item) => item.id === tierId);
  if (!tier) throw new ApiError('NOT_FOUND', 'Ticket tier not found', 404);
  const event = mockEvents.find((item) => item.id === tier.eventId && item.status === 'published');
  if (!event) throw new ApiError('INVALID_STATE', 'Tickets can only be booked for published events', 409);

  const seatsLeft = tier.capacity - tier.sold;
  if (seatsLeft < quantity) {
    const message = seatsLeft === 0
      ? `${tier.name} is sold out`
      : `Only ${seatsLeft} ticket(s) left in ${tier.name}`;
    throw new ApiError('SOLD_OUT', message, 409);
  }

  const amountCents = tier.priceCents * quantity;
  if (!Number.isSafeInteger(amountCents)) {
    throw new ApiError('VALIDATION', 'Booking total must be a safe whole number of cents');
  }

  tier.sold += quantity;
  const booking = {
    id: `mock-booking-${nextBookingNumber}`,
    reference: `GTHR${String(nextBookingNumber).padStart(6, '0')}`,
    userId: userId.trim(),
    tierId,
    quantity,
    amountCents,
    status: 'pending',
    createdAt: new Date().toISOString(),
    holdExpiresAt: new Date(Date.now() + HOLD_DURATION_MS).toISOString(),
  };
  nextBookingNumber += 1;
  bookings.set(booking.reference, booking);

  const timer = setTimeout(() => releaseHold(booking), HOLD_DURATION_MS);
  if (typeof timer.unref === 'function') timer.unref();
  holdTimers.set(booking.reference, timer);

  return { ...booking };
}

export async function pay(reference, { decline = false } = {}) {
  const booking = bookings.get(reference);
  if (!booking) throw new ApiError('NOT_FOUND', 'Booking not found', 404);
  if (booking.status !== 'pending') {
    throw new ApiError(
      booking.holdExpired ? 'HOLD_EXPIRED' : 'INVALID_TRANSITION',
      booking.holdExpired ? 'The ticket hold has expired' : 'Booking cannot be paid in its current state',
      409,
    );
  }
  if (typeof decline !== 'boolean') {
    throw new ApiError('VALIDATION', 'decline must be true or false');
  }
  if (Date.now() >= new Date(booking.holdExpiresAt).getTime()) {
    releaseHold(booking);
    throw new ApiError('HOLD_EXPIRED', 'The ticket hold has expired', 409);
  }
  if (decline) {
    throw new ApiError('PAYMENT_DECLINED', 'The mock payment was declined', 402);
  }

  booking.status = 'paid';
  clearHold(reference);
  return { ...booking };
}
