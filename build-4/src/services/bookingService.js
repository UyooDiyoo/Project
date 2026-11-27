import { assertTransition } from '../domain/bookingStateMachine.js';
import { DomainError } from '../domain/errors.js';
import { newId, referenceCode } from '../domain/ids.js';

const MAX_TICKETS_PER_BOOKING = 10;

function requireUserId(userId) {
  if (typeof userId !== 'string' || userId.trim() === '') {
    throw new DomainError('VALIDATION', 'x-user-id is required');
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
  async function getOwnedBooking(reference, userId) {
    const booking = await repository.getBookingByReference(reference);
    if (!booking) throw new DomainError('NOT_FOUND', 'Booking not found');
    if (booking.userId !== userId) throw new DomainError('FORBIDDEN', 'You cannot access this booking');
    return booking;
  }

  return {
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

      const seatsLeft = tier.capacity - tier.sold;
      if (seatsLeft < quantity) {
        const message = seatsLeft === 0
          ? `${tier.name} is sold out`
          : `Only ${seatsLeft} ticket(s) left in ${tier.name}`;
        throw new DomainError('SOLD_OUT', message, { seatsLeft });
      }

      const updatedTier = { ...tier, sold: tier.sold + quantity };
      const amountCents = tier.priceCents * quantity;
      if (!Number.isSafeInteger(amountCents)) {
        throw new DomainError('VALIDATION', 'Booking total must be a safe whole number of cents');
      }
      const booking = {
        id: newId(),
        reference: referenceCode(),
        userId: attendeeId,
        tierId: tier.id,
        quantity,
        amountCents,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      await repository.updateTier(updatedTier);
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
      const booking = await getOwnedBooking(reference, attendeeId);
      if (booking.status !== 'pending') {
        throw new DomainError('INVALID_STATE', 'Only unpaid bookings can be cancelled');
      }
      assertTransition(booking.status, 'cancelled');

      const tier = await repository.getTier(booking.tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      await repository.updateTier({ ...tier, sold: tier.sold - booking.quantity });
      return repository.updateBooking({ ...booking, status: 'cancelled' });
    },
  };
}
