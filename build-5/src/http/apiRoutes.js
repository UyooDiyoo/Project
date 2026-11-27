export function registerApiRoutes(router, { eventService, bookingService }) {
  router.post('/api/events', async ({ request, body }) => ({
    status: 201,
    body: await eventService.createEvent(body, request.headers['x-user-id']),
  }));
  router.post('/api/events/:id/tiers', async ({ request, params, body }) => ({
    status: 201,
    body: await eventService.addTier(params.id, body, request.headers['x-user-id']),
  }));
  router.post('/api/events/:id/publish', async ({ request, params }) => ({
    body: await eventService.publishEvent(params.id, request.headers['x-user-id']),
  }));
  router.get('/api/events', async ({ request }) => {
    const url = new URL(request.url, 'http://localhost');
    const criteria = Object.fromEntries(url.searchParams.entries());
    const sortBy = criteria.sort ?? 'date';
    delete criteria.sort;
    return { body: await eventService.searchEvents(criteria, sortBy) };
  });
  router.post('/api/bookings', async ({ request, body }) => ({
    status: 201,
    body: await bookingService.createBooking(body, request.headers['x-user-id']),
  }));
  router.post('/api/bookings/:reference/pay', async ({ request, params, body }) => ({
    body: await bookingService.payBooking(params.reference, request.headers['x-user-id'], body),
  }));
  router.post('/api/bookings/:reference/cancel', async ({ request, params }) => ({
    body: await bookingService.cancelBooking(params.reference, request.headers['x-user-id']),
  }));
  return router;
}
