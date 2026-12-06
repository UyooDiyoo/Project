import { createClock } from '../lib/clock.js';
import { DEFAULT_HOLD_TIME_MS } from '../services/bookingService.js';

export async function runMaintenance(repository, options = {}) {
  const clock = options.clock ?? createClock();
  const holdTimeMs = options.holdTimeMs ?? DEFAULT_HOLD_TIME_MS;
  const seatService = options.seatService;
  const waitlistService = options.waitlistService;
  const cutoff = clock.now().getTime() - holdTimeMs;
  const bookings = await repository.listBookings();
  let cancelled = 0;

  for (const booking of bookings) {
    if (booking.status !== 'pending') continue;
    const created = new Date(booking.createdAt).getTime();
    if (!Number.isFinite(created) || created > cutoff) continue;

    const updated = await repository.compareAndSwapBookingStatus(
      booking.id,
      'pending',
      'cancelled',
    );
    if (!updated) continue;
    if (seatService) {
      await seatService.releaseSeats(booking.tierId, booking.quantity);
    } else {
      await repository.releaseTierSeats(booking.tierId, booking.quantity);
      if (waitlistService) await waitlistService.offerNext(booking.tierId);
    }
    cancelled += 1;
  }
  return { cancelled };
}

export const runMaintenanceJob = runMaintenance;
