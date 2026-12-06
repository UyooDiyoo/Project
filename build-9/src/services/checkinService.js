import { DomainError } from '../domain/errors.js';
import { verifyTicketToken } from '../lib/ticketToken.js';

export function createCheckinService(repository, options = {}) {
  const clock = options.clock ?? { now: () => new Date() };

  return {
    async checkIn(code, { staffUserId, eventId } = {}) {
      if (typeof staffUserId !== 'string' || staffUserId.trim() === '') {
        throw new DomainError('VALIDATION', 'staffUserId is required');
      }
      const payload = verifyTicketToken(code);
      const booking = await repository.getBookingByReference(payload.bookingReference);
      if (!booking) {
        throw new DomainError('INVALID', 'Ticket code is invalid');
      }

      if (booking.status === 'checked_in') {
        throw new DomainError(
          'DUPLICATE_SCAN',
          'This ticket has already been scanned',
          { firstUsedAt: booking.checkedInAt },
        );
      }
      if (booking.status === 'cancelled' || booking.status === 'refunded') {
        throw new DomainError('INVALID_STATE', 'This ticket can no longer be used');
      }
      if (booking.status !== 'paid') {
        throw new DomainError('INVALID_STATE', 'Only paid tickets can be checked in');
      }

      const tier = await repository.getTier(booking.tierId);
      if (!tier) throw new DomainError('INVALID', 'Ticket code is invalid');
      if (eventId && tier.eventId !== eventId) {
        throw new DomainError('WRONG_EVENT', 'This ticket belongs to a different event');
      }

      const checkedInAt = clock.now().toISOString();
      const updated = await repository.atomicCheckInByReference(booking.reference, checkedInAt);
      if (!updated) {
        const current = await repository.getBookingByReference(booking.reference);
        throw new DomainError(
          'DUPLICATE_SCAN',
          'This ticket has already been scanned',
          { firstUsedAt: current?.checkedInAt },
        );
      }
      return {
        reference: updated.reference,
        status: updated.status,
        checkedInAt,
        eventId: tier.eventId,
      };
    },
  };
}
