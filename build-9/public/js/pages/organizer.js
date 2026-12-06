import {
  createEvent,
  createTier,
  listMyEvents,
  publishEvent,
  unpublishEvent,
} from '../api.js';
import { el, formatEventDate, formatPrice } from '../ui.js';
import { getToken, renderSessionNav } from '../session.js';

renderSessionNav();
const eventForm = document.querySelector('#event-form');
const eventFormStatus = document.querySelector('#event-form-status');
const eventsList = document.querySelector('#organizer-events');
const status = document.querySelector('#organizer-status');
const error = document.querySelector('#organizer-error');

function showError(message) {
  error.textContent = message;
  error.hidden = false;
}

function tierForm(event) {
  const form = el('form', { className: 'form-grid tier-create-form' }, [
    el('div', { className: 'field' }, [
      el('label', { textContent: 'Tier name' }),
      el('input', { name: 'name', required: true }),
    ]),
    el('div', { className: 'field' }, [
      el('label', { textContent: 'Price (in cents)' }),
      el('input', { name: 'priceCents', type: 'number', min: 0, step: 1, required: true }),
    ]),
    el('div', { className: 'field' }, [
      el('label', { textContent: 'Capacity' }),
      el('input', { name: 'capacity', type: 'number', min: 1, step: 1, required: true }),
    ]),
    el('button', { className: 'button button-quiet', type: 'submit', textContent: 'Add ticket tier' }),
  ]);
  form.addEventListener('submit', async (submitEvent) => {
    submitEvent.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      const data = new FormData(form);
      await createTier(event.id, {
        name: data.get('name'),
        priceCents: Number(data.get('priceCents')),
        capacity: Number(data.get('capacity')),
      });
      await loadEvents();
    } catch (requestError) {
      showError(requestError.message || 'Ticket tier could not be added.');
      button.disabled = false;
    }
  });
  return form;
}

function eventCard(event) {
  const card = el('article', { className: 'dashboard-section organizer-event' }, [
    el('div', { className: 'section-heading' }, [
      el('div', {}, [
        el('h2', { textContent: event.title }),
        el('p', { className: 'notice', textContent: `${event.city} · ${event.venue} · ${formatEventDate(event.startsAt)}` }),
      ]),
      el('span', { className: 'availability', textContent: event.status }),
    ]),
    el('div', { className: 'tier-summary' }, event.tiers.map((tier) =>
      el('p', { textContent: `${tier.name} · ${formatPrice(tier.priceCents)} · capacity ${tier.capacity}` }))),
    tierForm(event),
  ]);

  const publishButton = el('button', {
    className: 'button button-primary',
    type: 'button',
    textContent: event.status === 'published' ? 'Unpublish event' : 'Publish event',
    disabled: event.tiers.length === 0 && event.status !== 'published',
  });
  publishButton.addEventListener('click', async () => {
    publishButton.disabled = true;
    try {
      if (event.status === 'published') await unpublishEvent(event.id);
      else await publishEvent(event.id);
      await loadEvents();
    } catch (requestError) {
      showError(requestError.message || 'Event status could not be changed.');
      publishButton.disabled = false;
    }
  });
  card.append(publishButton);
  return card;
}

async function loadEvents() {
  status.textContent = 'Loading your events…';
  eventsList.replaceChildren();
  error.hidden = true;
  try {
    const events = await listMyEvents();
    status.textContent = events.length ? `${events.length} event${events.length === 1 ? '' : 's'}` : 'No events yet.';
    eventsList.replaceChildren(...events.map(eventCard));
  } catch (requestError) {
    status.textContent = '';
    showError(requestError.message || 'Your events could not be loaded.');
  }
}

eventForm.addEventListener('submit', async (submitEvent) => {
  submitEvent.preventDefault();
  eventFormStatus.textContent = 'Creating event…';
  const button = eventForm.querySelector('button');
  button.disabled = true;
  try {
    const data = new FormData(eventForm);
    await createEvent({
      title: data.get('title'),
      city: data.get('city'),
      venue: data.get('venue'),
      startsAt: new Date(data.get('startsAt')).toISOString(),
    });
    eventForm.reset();
    eventFormStatus.textContent = 'Event created.';
    await loadEvents();
  } catch (requestError) {
    eventFormStatus.textContent = '';
    showError(requestError.message || 'Event could not be created.');
  } finally {
    button.disabled = false;
  }
});

if (!getToken()) {
  window.location.assign(`/login.html?next=${encodeURIComponent('/organizer.html')}`);
} else {
  loadEvents();
}
