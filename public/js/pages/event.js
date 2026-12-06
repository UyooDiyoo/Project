import { ApiError, acceptWaitlistOffer, createBooking, getEvent, getWaitlistOffer, joinWaitlist, pay } from '../api.js';
import { el, formatEventDate, formatPrice } from '../ui.js';
import { getToken, renderSessionNav } from '../session.js';

renderSessionNav();
const pageStatus = document.querySelector('#page-status');
const eventContent = document.querySelector('#event-content');
const eventDetails = document.querySelector('#event-details');
const tierList = document.querySelector('#tier-list');
const checkout = document.querySelector('#checkout');
const checkoutSummary = document.querySelector('#checkout-summary');
const countdown = document.querySelector('#countdown');
const paymentForm = document.querySelector('#payment-form');
const paymentStatus = document.querySelector('#payment-status');
const payButton = document.querySelector('#pay-button');
const eventError = document.querySelector('#event-error');

let currentEvent;
let currentBooking;
let countdownInterval;

function showError(message) {
  eventError.textContent = message;
  eventError.hidden = false;
}

function clearError() {
  eventError.textContent = '';
  eventError.hidden = true;
}

function renderEventDetails(event) {
  eventDetails.replaceChildren(
    el('p', { className: 'eyebrow', textContent: `${event.city} · ${formatEventDate(event.startsAt)}` }),
    el('h1', { textContent: event.title }),
    el('p', { className: 'event-location', textContent: event.venue }),
    el('p', {
      className: 'event-description',
      textContent: `Join us at ${event.venue} for ${event.title}. Choose a ticket below and make a day of it.`,
    }),
  );
}

function renderTiers(tiers) {
  tierList.replaceChildren();

  for (const tier of tiers) {
    const seatsLeft = Math.max(0, tier.capacity - tier.sold);
    const soldOut = seatsLeft === 0;
    const quantityId = `quantity-${tier.id}`;
    const status = soldOut
      ? el('span', { className: 'availability sold-out', textContent: 'Sold out' })
      : el('span', {
        className: 'availability',
        textContent: `${seatsLeft} ${seatsLeft === 1 ? 'seat' : 'seats'} left`,
      });
    const quantityInput = el('input', {
      id: quantityId,
      name: 'quantity',
      type: 'number',
      min: 1,
      max: Math.min(10, seatsLeft),
      step: 1,
      value: 1,
      required: true,
      disabled: soldOut,
      'aria-describedby': `${quantityId}-hint`,
    });
    const form = el('form', { className: 'tier-booking-form' }, [
      el('div', { className: 'field quantity-field' }, [
        el('label', { htmlFor: quantityId, textContent: `Tickets — ${tier.name}` }),
        quantityInput,
        el('span', {
          id: `${quantityId}-hint`,
          className: 'field-hint',
          textContent: `Maximum ${Math.min(10, seatsLeft)} per booking`,
        }),
      ]),
      el('button', {
        className: 'button button-primary',
        type: 'submit',
        textContent: soldOut ? 'Join waitlist' : 'Reserve tickets',
      }),
    ]);

    form.addEventListener('submit', async (submitEvent) => {
      submitEvent.preventDefault();
      clearError();
      if (soldOut) {
        const button = form.querySelector('button');
        button.disabled = true;
        try {
          if (!getToken()) {
            window.location.assign(`/login.html?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
            return;
          }
          await joinWaitlist(tier.id, 1);
          showError('You joined the waitlist.');
          button.textContent = 'Joined waitlist';
        } catch (error) {
          showError(error.message || 'You could not join the waitlist.');
          button.disabled = false;
        }
        return;
      }
      const quantity = Number(quantityInput.value);
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > Math.min(10, seatsLeft)) {
        showError(`Choose between 1 and ${Math.min(10, seatsLeft)} tickets.`);
        quantityInput.focus();
        return;
      }

      const button = form.querySelector('button');
      button.disabled = true;
      try {
        if (!getToken()) {
          const next = `${window.location.pathname}${window.location.search}`;
          window.location.assign(`/login.html?next=${encodeURIComponent(next)}`);
          return;
        }
        currentBooking = await createBooking({ tierId: tier.id, quantity });
        await refreshEvent();
        renderCheckout(currentBooking);
        checkout.scrollIntoView({ behavior: 'smooth', block: 'start' });
      } catch (error) {
        showError(error.message || 'Your tickets could not be reserved.');
        button.disabled = soldOut;
      }
    });

    const offerPanel = el('div', { className: 'waitlist-offer', hidden: true });
    tierList.append(el('article', { className: 'tier-card' }, [
      el('div', { className: 'tier-information' }, [
        el('div', { className: 'tier-heading' }, [
          el('h3', { textContent: tier.name }),
          status,
        ]),
        el('p', { className: 'tier-price', textContent: formatPrice(tier.priceCents) }),
        el('p', { className: 'field-hint', textContent: 'Price per ticket' }),
      ]),
      form,
      offerPanel,
    ]));
    if (soldOut && getToken()) {
      getWaitlistOffer(tier.id).then((offer) => {
        if (!offer) return;
        const countdownText = el('p', { className: 'countdown' });
        const acceptButton = el('button', {
          className: 'button button-primary',
          type: 'button',
          textContent: 'Accept offer',
        });
        acceptButton.addEventListener('click', async () => {
          try {
            await acceptWaitlistOffer(tier.id);
            countdownText.textContent = 'Offer accepted.';
            acceptButton.disabled = true;
          } catch (error) {
            showError(error.message || 'The offer could not be accepted.');
          }
        });
        offerPanel.append(countdownText, acceptButton);
        offerPanel.hidden = false;
        const updateOfferCountdown = () => {
          const remaining = Math.max(0, new Date(offer.expiresAt).getTime() - Date.now());
          countdownText.textContent = remaining > 0
            ? `Seat offer expires in ${Math.ceil(remaining / 1000)} seconds`
            : 'Offer expired';
          if (remaining === 0) acceptButton.disabled = true;
        };
        updateOfferCountdown();
        setInterval(updateOfferCountdown, 1000);
      }).catch(() => {});
    }
  }
}

async function refreshEvent() {
  currentEvent = await getEvent(currentEvent.id);
  renderEventDetails(currentEvent);
  renderTiers(currentEvent.tiers);
}

function renderCheckout(booking) {
  checkout.hidden = false;
  paymentStatus.textContent = '';
  paymentStatus.className = 'notice';
  paymentForm.hidden = false;
  payButton.disabled = false;
  checkoutSummary.replaceChildren(
    el('p', { textContent: `${booking.quantity} ticket${booking.quantity === 1 ? '' : 's'} reserved` }),
    el('p', { className: 'checkout-total', textContent: `Total ${formatPrice(booking.amountCents)}` }),
    el('p', { className: 'reference-code', textContent: `Booking reference: ${booking.reference}` }),
  );
  startCountdown(booking);
}

function startCountdown(booking) {
  if (countdownInterval) clearInterval(countdownInterval);
  if (!booking.holdExpiresAt) {
    countdown.textContent = 'Your tickets are reserved. Complete payment to confirm them.';
    return;
  }

  const update = () => {
    const remaining = Math.max(0, new Date(booking.holdExpiresAt).getTime() - Date.now());
    const seconds = Math.ceil(remaining / 1000);
    const minutesPart = Math.floor(seconds / 60);
    const secondsPart = seconds % 60;
    countdown.textContent = remaining > 0
      ? `Your tickets are held for ${minutesPart}:${String(secondsPart).padStart(2, '0')}.`
      : 'Your ticket hold has expired. Please choose tickets again.';

    if (seconds === 0) {
      clearInterval(countdownInterval);
      countdownInterval = undefined;
      paymentForm.hidden = true;
      payButton.disabled = true;
      refreshEvent().catch((error) => showError(error.message));
    }
  };

  update();
  if (Date.now() < new Date(booking.holdExpiresAt).getTime()) {
    countdownInterval = setInterval(update, 1000);
  }
}

paymentForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (!currentBooking) return;

  clearError();
  paymentStatus.textContent = 'Processing mock payment…';
  paymentStatus.className = 'notice';
  payButton.disabled = true;
  const decline = new FormData(paymentForm).get('cardOutcome') === 'declined';

  try {
    const paidBooking = await pay(currentBooking.reference, { decline });
    currentBooking = paidBooking;
    if (countdownInterval) clearInterval(countdownInterval);
    countdownInterval = undefined;
    countdown.textContent = 'Payment complete. Your tickets are confirmed.';
    paymentStatus.textContent = `Payment successful. Your reference is ${paidBooking.reference}.`;
    paymentStatus.className = 'notice notice-success';
    paymentForm.hidden = true;
  } catch (error) {
    paymentStatus.textContent = error.message || 'Payment could not be completed. Try again.';
    paymentStatus.className = 'notice notice-error';
    payButton.disabled = false;
    if (error instanceof ApiError && error.code === 'HOLD_EXPIRED') {
      paymentForm.hidden = true;
      refreshEvent().catch((refreshError) => showError(refreshError.message));
    }
  }
});

async function init() {
  const eventId = new URLSearchParams(window.location.search).get('id');
  if (!eventId) {
    pageStatus.textContent = '';
    showError('Choose an event from the events page to see ticket details.');
    return;
  }

  try {
    currentEvent = await getEvent(eventId);
    renderEventDetails(currentEvent);
    renderTiers(currentEvent.tiers);
    eventContent.hidden = false;
    pageStatus.hidden = true;
  } catch (error) {
    pageStatus.hidden = true;
    showError(error.message || 'Event details could not be loaded.');
  }
}

init();
