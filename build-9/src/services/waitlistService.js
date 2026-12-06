import { DomainError } from '../domain/errors.js';
import { createClock } from '../lib/clock.js';

export const DEFAULT_OFFER_TIME_MS = 10 * 60 * 1000;

export function createWaitlistService(repository, options = {}) {
  const clock = options.clock ?? createClock();
  const offerTimeMs = options.offerTimeMs ?? DEFAULT_OFFER_TIME_MS;

  async function expireOffer(tierId) {
    const offer = await repository.getWaitlistOffer(tierId);
    if (!offer) return undefined;
    if (clock.now().getTime() < new Date(offer.expiresAt).getTime()) return offer;
    await repository.setWaitlistOffer(tierId, undefined);
    await repository.releaseTierSeats(tierId, offer.quantity);
    return undefined;
  }

  return {
    async join(tierId, userId, quantity = 1) {
      const tier = await repository.getTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      if (!Number.isInteger(quantity) || quantity < 1) {
        throw new DomainError('VALIDATION', 'quantity must be a positive integer');
      }
      if (tier.capacity - tier.sold > 0) {
        throw new DomainError('NOT_SOLD_OUT', 'Seats are available, so book them instead');
      }
      const result = await repository.addWaitlistEntry(tierId, {
        tierId,
        userId,
        quantity,
        joinedAt: clock.now().toISOString(),
      });
      return { position: result.position };
    },

    async offerNext(tierId) {
      await expireOffer(tierId);
      const existing = await repository.getWaitlistOffer(tierId);
      if (existing) return existing;

      const tier = await repository.getTier(tierId);
      if (!tier) throw new DomainError('NOT_FOUND', 'Ticket tier not found');
      const entries = await repository.getWaitlist(tierId);
      if (!entries.length) return undefined;
      const head = entries[0];
      const seatsLeft = tier.capacity - tier.sold;
      if (seatsLeft < head.quantity) return undefined;

      await repository.reserveTierSeats(tierId, head.quantity);
      await repository.removeWaitlistEntry(tierId, head.userId);
      const offer = {
        tierId,
        userId: head.userId,
        quantity: head.quantity,
        offeredAt: clock.now().toISOString(),
        expiresAt: new Date(clock.now().getTime() + offerTimeMs).toISOString(),
      };
      await repository.setWaitlistOffer(tierId, offer);
      return offer;
    },

    async accept(tierId, userId) {
      const activeOffer = await repository.getWaitlistOffer(tierId);
      let offer = activeOffer;
      if (activeOffer && clock.now().getTime() >= new Date(activeOffer.expiresAt).getTime()) {
        offer = undefined;
        await expireOffer(tierId);
        await this.offerNext(tierId);
      }
      if (!offer || offer.userId !== userId) {
        throw new DomainError('OFFER_EXPIRED', 'This waitlist offer has expired');
      }
      await repository.setWaitlistOffer(tierId, undefined);
      return offer;
    },

    async expireAndPass(tierId) {
      await expireOffer(tierId);
      return this.offerNext(tierId);
    },

    async getOffer(tierId) {
      return expireOffer(tierId);
    },
  };
}

export async function joinWaitlist(repository, tierId, userId, quantity = 1, options) {
  return createWaitlistService(repository, options).join(tierId, userId, quantity);
}

export async function offerNextOnWaitlist(repository, tierId, options) {
  return createWaitlistService(repository, options).offerNext(tierId);
}

export async function acceptWaitlistOffer(repository, tierId, userId, options) {
  return createWaitlistService(repository, options).accept(tierId, userId);
}
