import { cancelBooking, listMyBookings, previewCancellation } from '../api.js';
import { el, formatEventDate, formatPrice } from '../ui.js';
import { getToken, renderSessionNav } from '../session.js';
import { renderQRCode } from '../qr.js';

renderSessionNav();
const status = document.querySelector('#tickets-status');
const error = document.querySelector('#tickets-error');
const list = document.querySelector('#ticket-list');

function showError(message) {
  error.textContent = message;
  error.hidden = false;
}

function bookingCard(booking) {
  const details = [
    el('h2', { textContent: booking.eventTitle || 'Event booking' }),
    el('p', { textContent: `${booking.tierName} · ${booking.quantity} ticket${booking.quantity === 1 ? '' : 's'}` }),
    el('p', { textContent: `Event date: ${booking.eventStartsAt ? formatEventDate(booking.eventStartsAt) : 'Not available'}` }),
    el('p', { textContent: `Total: ${formatPrice(booking.amountCents)}` }),
    el('p', { textContent: `Reference: ${booking.reference} · Status: ${booking.status}` }),
  ];
  const card = el('article', { className: 'dashboard-section booking-card' }, details);
  if (booking.status === 'paid' && booking.ticketToken) {
    const qrTarget = el('div', { className: 'ticket-qr', 'aria-label': 'Ticket QR code' });
    card.append(qrTarget);
    renderQRCode(qrTarget, booking.ticketToken);
  }
  if (booking.status === 'pending' || booking.status === 'paid') {
    const cancelButton = el('button', {
      className: 'button button-quiet',
      type: 'button',
      textContent: 'Cancel booking',
    });
    cancelButton.addEventListener('click', async () => {
      cancelButton.disabled = true;
      try {
        const preview = await previewCancellation(booking.reference);
        const refundText = preview.refundCents > 0
          ? `You will receive ${formatPrice(preview.refundCents)}.`
          : 'You will receive no refund.';
        if (!window.confirm(`Cancel this booking? ${refundText}`)) {
          cancelButton.disabled = false;
          return;
        }
        await cancelBooking(booking.reference);
        await loadBookings();
      } catch (requestError) {
        showError(requestError.message || 'Booking could not be cancelled.');
        cancelButton.disabled = false;
      }
    });
    card.append(cancelButton);
  }
  return card;
}

async function loadBookings() {
  status.textContent = 'Loading your tickets…';
  list.replaceChildren();
  error.hidden = true;
  try {
    const bookings = await listMyBookings();
    status.textContent = bookings.length
      ? `${bookings.length} booking${bookings.length === 1 ? '' : 's'}`
      : 'You do not have any bookings yet.';
    list.replaceChildren(...bookings.map(bookingCard));
  } catch (requestError) {
    status.textContent = '';
    showError(requestError.message || 'Your tickets could not be loaded.');
  }
}

if (!getToken()) {
  window.location.assign(`/login.html?next=${encodeURIComponent('/tickets.html')}`);
} else {
  loadBookings();
}
