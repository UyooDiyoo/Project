export function createSeatService(repository, waitlistService) {
  return {
    async releaseSeats(tierId, quantity) {
      await repository.releaseTierSeats(tierId, quantity);
      if (waitlistService) return waitlistService.offerNext(tierId);
      return undefined;
    },
  };
}

export async function releaseSeats(repository, tierId, quantity, waitlistService) {
  return createSeatService(repository, waitlistService).releaseSeats(tierId, quantity);
}
