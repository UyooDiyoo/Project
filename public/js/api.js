import { getToken } from './session.js';

export class ApiError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.error = { code, message };
  }
}

async function request(path, { method = 'GET', body, authenticated = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (authenticated) {
    const token = getToken();
    if (token) headers.authorization = `Bearer ${token}`;
  }

  const response = await fetch(path, {
    method,
    headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const payload = await response.json();
  if (!response.ok) {
    throw new ApiError(
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? 'The request could not be completed',
      response.status,
    );
  }
  return payload;
}

export function signUp(input) {
  return request('/api/auth/signup', { method: 'POST', body: input, authenticated: false });
}

export function logIn(input) {
  return request('/api/auth/login', { method: 'POST', body: input, authenticated: false });
}

export function getMe() {
  return request('/api/auth/me');
}

export function listEvents(criteria = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(criteria)) {
    if (value !== undefined && value !== null && value !== '') query.set(key, String(value));
  }
  const suffix = query.size ? `?${query}` : '';
  return request(`/api/events${suffix}`, { authenticated: false });
}

export function getEvent(eventId) {
  return request(`/api/events/${encodeURIComponent(eventId)}`, { authenticated: false });
}

export function createBooking(input) {
  return request('/api/bookings', { method: 'POST', body: input });
}

export function pay(reference, input = {}) {
  return request(`/api/bookings/${encodeURIComponent(reference)}/pay`, {
    method: 'POST',
    body: input,
  });
}

export function listMyBookings() {
  return request('/api/bookings');
}

export function getBooking(reference) {
  return request(`/api/bookings/${encodeURIComponent(reference)}`);
}

export function cancelBooking(reference) {
  return request(`/api/bookings/${encodeURIComponent(reference)}/cancel`, { method: 'POST' });
}

export function previewCancellation(reference) {
  return request(`/api/bookings/${encodeURIComponent(reference)}/cancel-preview`);
}

export function joinWaitlist(tierId, quantity = 1) {
  return request('/api/waitlist', { method: 'POST', body: { tierId, quantity } });
}

export function acceptWaitlistOffer(tierId) {
  return request(`/api/waitlist/${encodeURIComponent(tierId)}/accept`, { method: 'POST' });
}

export function getWaitlistOffer(tierId) {
  return request(`/api/waitlist/${encodeURIComponent(tierId)}/offer`);
}

export function listMyEvents() {
  return request('/api/events/mine');
}

export function createEvent(input) {
  return request('/api/events', { method: 'POST', body: input });
}

export function createTier(eventId, input) {
  return request(`/api/events/${encodeURIComponent(eventId)}/tiers`, {
    method: 'POST',
    body: input,
  });
}

export function publishEvent(eventId) {
  return request(`/api/events/${encodeURIComponent(eventId)}/publish`, { method: 'POST', body: {} });
}

export function unpublishEvent(eventId) {
  return request(`/api/events/${encodeURIComponent(eventId)}/unpublish`, { method: 'POST', body: {} });
}

export function checkInTicket(code, eventId) {
  return request('/api/checkin', { method: 'POST', body: { code, eventId } });
}
