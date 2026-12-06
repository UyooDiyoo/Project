import { requireRole, requireUser } from './guards.js';

export function registerApiRoutes(router, {
  eventService,
  bookingService,
  authService,
  waitlistService,
  checkinService,
}) {
  router.get('/api/events/mine', async ({ request }) => {
    const user = requireRole(await requireUser(request, authService), 'organizer');
    return { body: await eventService.listOrganizerEvents(user.id) };
  });
  router.post('/api/events', async ({ request, body }) => {
    const user = requireRole(await requireUser(request, authService), 'organizer');
    return { status: 201, body: await eventService.createEvent(body, user.id) };
  });
  router.post('/api/events/:id/tiers', async ({ request, params, body }) => {
    const user = requireRole(await requireUser(request, authService), 'organizer');
    return { status: 201, body: await eventService.addTier(params.id, body, user.id) };
  });
  router.post('/api/events/:id/publish', async ({ request, params }) => {
    const user = requireRole(await requireUser(request, authService), 'organizer');
    return { body: await eventService.publishEvent(params.id, user.id) };
  });
  router.post('/api/events/:id/unpublish', async ({ request, params }) => {
    const user = requireRole(await requireUser(request, authService), 'organizer');
    return { body: await eventService.unpublishEvent(params.id, user.id) };
  });
  router.get('/api/events', async ({ request }) => {
    const url = new URL(request.url, 'http://localhost');
    const criteria = Object.fromEntries(url.searchParams.entries());
    const sortBy = criteria.sort ?? 'date';
    delete criteria.sort;
    return { body: await eventService.searchEvents(criteria, sortBy) };
  });
  router.get('/api/events/:id', async ({ params }) => ({
    body: await eventService.getPublicEvent(params.id),
  }));

  router.get('/api/bookings', async ({ request }) => {
    const user = requireRole(await requireUser(request, authService), 'attendee');
    return { body: await bookingService.listBookings(user.id) };
  });
  router.get('/api/bookings/:reference', async ({ request, params }) => {
    const user = requireRole(await requireUser(request, authService), 'attendee');
    return { body: await bookingService.getBooking(params.reference, user.id) };
  });
  router.post('/api/bookings', async ({ request, body }) => {
    const user = requireRole(await requireUser(request, authService), 'attendee');
    return { status: 201, body: await bookingService.createBooking(body, user.id) };
  });
  router.post('/api/bookings/:reference/pay', async ({ request, params, body }) => {
    const user = requireRole(await requireUser(request, authService), 'attendee');
    return { body: await bookingService.payBooking(params.reference, user.id, body) };
  });
  router.post('/api/bookings/:reference/cancel', async ({ request, params }) => {
    const user = requireRole(await requireUser(request, authService), 'attendee');
    return { body: await bookingService.cancelBooking(params.reference, user.id) };
  });
  router.get('/api/bookings/:reference/cancel-preview', async ({ request, params }) => {
    const user = requireRole(await requireUser(request, authService), 'attendee');
    return { body: await bookingService.getCancellationPreview(params.reference, user.id) };
  });
  router.post('/api/waitlist', async ({ request, body }) => {
    const user = requireRole(await requireUser(request, authService), 'attendee');
    return {
      status: 201,
      body: await waitlistService.join(body?.tierId, user.id, body?.quantity ?? 1),
    };
  });
  router.post('/api/waitlist/:tierId/accept', async ({ request, params }) => {
    const user = requireRole(await requireUser(request, authService), 'attendee');
    return { body: await waitlistService.accept(params.tierId, user.id) };
  });
  router.post('/api/waitlist/offers/:tierId/accept', async ({ request, params }) => {
    const user = requireRole(await requireUser(request, authService), 'attendee');
    return { body: await waitlistService.accept(params.tierId, user.id) };
  });
  router.get('/api/waitlist/:tierId/offer', async ({ request, params }) => {
    await requireUser(request, authService);
    return { body: await waitlistService.getOffer(params.tierId) ?? null };
  });
  router.post('/api/checkin', async ({ request, body }) => {
    const user = requireRole(await requireUser(request, authService), 'staff');
    return {
      body: await checkinService.checkIn(body?.code, {
        staffUserId: user.id,
        eventId: body?.eventId,
      }),
    };
  });
  return router;
}
