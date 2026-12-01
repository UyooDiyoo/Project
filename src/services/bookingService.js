import { assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { newId, newReference } from '../domain/ids.js';

const MAX_TICKETS_PER_BOOKING = 10;

function requireUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new DomainError('VALIDATION', 'User id is required');
  }
  return userId.trim();
}

function requireRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('VALIDATION', 'Request body must be a JSON object');
  }
  return value;
}

function requireQuantity(quantity) {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_TICKETS_PER_BOOKING) {
    throw new DomainError('VALIDATION', `quantity must be between 1 and ${MAX_TICKETS_PER_BOOKING}`);
  }
  return quantity;
}

export function createBookingService(repository, paymentGateway) {
  async function getOwnedBooking(reference, userId, hideOtherOwners = false) {
    const booking = await repository.getBookingByReference(reference);
    if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
    if (booking.userId !== userId) {
      if (hideOtherOwners) throw new DomainError('NOT_FOUND', 'Booking not found');
      throw new DomainError('FORBIDDEN', 'You cannot access this booking');
    }
    return booking;
  }

  return {
    async getBooking(reference, userId) {
      return getOwnedBooking(reference, requireUserId(userId), true);
    },

    async listBookings(userId) {
      const attendeeId = requireUserId(userId);
      const bookings = await repository.listBookingsByUser(attendeeId);
      return Promise.all(bookings.map(async (booking) => {
        const tier = await repository.getTier(booking.tierId);
        const event = tier ? await repository.getEvent(tier.eventId) : undefined;
        return {
          ...booking,
          tierName: tier?.name ?? '',
          eventTitle: event?.title ?? '',
          eventStartsAt: event?.startsAt ?? '',
        };
      }));
    },

    async createBooking(input, userId) {
      const body = requireRecord(input);
      const attendeeId = requireUserId(userId);
      const quantity = requireQuantity(body.quantity);
      if (typeof body.tierId !== 'string' || body.tierId.trim() === '') {
        throw new DomainError('VALIDATION', 'tierId is required');
      }
      const tier = await repository.getTier(body.tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      const event = await repository.getEvent(tier.eventId);
      if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
      if (event.status !== 'published') {
        throw new DomainError('INVALID_STATE', 'Tickets can only be booked for published events');
      }

      const amountCents = tier.priceCents * quantity;
      if (!Number.isSafeInteger(amountCents)) {
        throw new DomainError('VALIDATION', 'Booking total must be a safe whole number of cents');
      }
      const booking = {
        id: newId(),
        reference: newReference(),
        userId: attendeeId,
        tierId: tier.id,
        quantity,
        amountCents,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      await repository.reserveTierSeats(tier.id, quantity);
      return repository.createBooking(booking);
    },

    async payBooking(reference, userId, input = {}) {
      const attendeeId = requireUserId(userId);
      const body = input === undefined ? {} : requireRecord(input);
      if (body.decline !== undefined && typeof body.decline !== 'boolean') {
        throw new DomainError('VALIDATION', 'decline must be true or false');
      }
      const booking = await getOwnedBooking(reference, attendeeId);
      assertTransition(booking.status, 'paid');

      const result = await paymentGateway.charge({ decline: body.decline === true });
      if (result.status === 'declined') {
        throw new DomainError('PAYMENT_DECLINED', 'The mock payment was declined');
      }
      return repository.updateBooking({ ...booking, status: 'paid' });
    },

    async cancelBooking(reference, userId) {
      const attendeeId = requireUserId(userId);
      const booking = await getOwnedBooking(reference, attendeeId, true);
      if (booking.status !== 'pending') {
        throw new DomainError('INVALID_STATE', 'Only unpaid bookings can be cancelled');
      }
      assertTransition(booking.status, 'cancelled');

      const tier = await repository.getTier(booking.tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      await repository.releaseTierSeats(tier.id, booking.quantity);
      return repository.updateBooking({ ...booking, status: 'cancelled' });
    },
  };
}
