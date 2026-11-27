import { DomainError } from '../domain/errors.js';

export class MemoryRepository {
  #events = new Map();
  #tiers = new Map();
  #bookings = new Map();
  #bookingsByReference = new Map();

  async createEvent(event) {
    this.#events.set(event.id, event);
    return event;
  }

  async getEvent(id) {
    return this.#events.get(id);
  }

  async listEvents() {
    return [...this.#events.values()];
  }

  async updateEvent(event) {
    this.#events.set(event.id, event);
    return event;
  }

  async createTier(tier) {
    this.#tiers.set(tier.id, tier);
    return tier;
  }

  async getTier(id) {
    return this.#tiers.get(id);
  }

  async listTiersForEvent(eventId) {
    return [...this.#tiers.values()].filter((tier) => tier.eventId === eventId);
  }

  async updateTier(tier) {
    this.#tiers.set(tier.id, tier);
    return tier;
  }

  async reserveTierSeats(tierId, quantity) {
    const tier = this.#tiers.get(tierId);
    if (!tier) throw new Error('Ticket tier not found');
    if (tier.sold + quantity > tier.capacity) {
      const seatsLeft = tier.capacity - tier.sold;
      throw new DomainError(
        'SOLD_OUT',
        seatsLeft === 0
          ? `${tier.name} is sold out`
          : `Only ${seatsLeft} ticket(s) left in ${tier.name}`,
        { seatsLeft },
      );
    }
    const updatedTier = { ...tier, sold: tier.sold + quantity };
    this.#tiers.set(tierId, updatedTier);
    return updatedTier;
  }

  async releaseTierSeats(tierId, quantity) {
    const tier = this.#tiers.get(tierId);
    if (!tier) throw new Error('Ticket tier not found');
    const updatedTier = { ...tier, sold: Math.max(0, tier.sold - quantity) };
    this.#tiers.set(tierId, updatedTier);
    return updatedTier;
  }

  async createBooking(booking) {
    this.#bookings.set(booking.id, booking);
    this.#bookingsByReference.set(booking.reference, booking);
    return booking;
  }

  async getBookingByReference(reference) {
    return this.#bookingsByReference.get(reference);
  }

  async updateBooking(booking) {
    this.#bookings.set(booking.id, booking);
    this.#bookingsByReference.set(booking.reference, booking);
    return booking;
  }
}

export function createMemoryRepository() {
  return new MemoryRepository();
}
