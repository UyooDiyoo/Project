import { ApiError, checkInTicket } from '../api.js';
import { el } from '../ui.js';
import { getToken, renderSessionNav } from '../session.js';

renderSessionNav();
const form = document.querySelector('#checkin-form');
const status = document.querySelector('#checkin-status');

if (!getToken()) {
  window.location.assign(`/login.html?next=${encodeURIComponent('/checkin.html')}`);
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  status.textContent = '';
  const data = new FormData(form);
  try {
    const result = await checkInTicket(
      String(data.get('code')).trim(),
      String(data.get('eventId')).trim() || undefined,
    );
    status.textContent = `Admitted ${result.reference} at ${result.checkedInAt}`;
    status.className = 'notice notice-success';
  } catch (error) {
    const details = error instanceof ApiError && error.error?.details?.firstUsedAt
      ? ` First used ${error.error.details.firstUsedAt}.`
      : '';
    status.textContent = `${error.message || 'Check-in failed.'}${details}`;
    status.className = 'notice notice-error';
  }
});
