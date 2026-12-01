import { listEvents } from '../api.js';
import { el, formatEventDate, formatPrice } from '../ui.js';
import { renderSessionNav } from '../session.js';

renderSessionNav();
const filterForm = document.querySelector('#event-filters');
const eventList = document.querySelector('#event-list');
const resultsStatus = document.querySelector('#results-status');

function eventCard(event) {
  const seatsText = event.seatsLeft === 0
    ? 'Sold out'
    : `${event.seatsLeft} ${event.seatsLeft === 1 ? 'seat' : 'seats'} left`;
  const priceText = event.minPriceCents === null
    ? 'No tickets available'
    : `From ${formatPrice(event.minPriceCents)}`;
  const card = el('article', { className: 'event-card' }, [
    el('div', { className: 'event-card-top' }, [
      el('span', { className: 'event-city', textContent: event.city }),
      el('span', {
        className: event.seatsLeft === 0 ? 'availability sold-out' : 'availability',
        textContent: seatsText,
      }),
    ]),
    el('h3', { textContent: event.title }),
    el('p', { className: 'event-venue', textContent: event.venue }),
    el('p', { className: 'event-date', textContent: formatEventDate(event.startsAt) }),
    el('div', { className: 'event-card-bottom' }, [
      el('strong', { textContent: priceText }),
      el('a', {
        className: 'text-link',
        href: `/event.html?id=${encodeURIComponent(event.id)}`,
        'aria-label': `View ${event.title}`,
        textContent: 'View event →',
      }),
    ]),
  ]);
  return card;
}

function readCriteria() {
  const formData = new FormData(filterForm);
  const criteria = {
    q: String(formData.get('q') ?? '').trim(),
    city: String(formData.get('city') ?? '').trim(),
    sort: String(formData.get('sort') ?? 'date'),
  };
  const maximumPrice = String(formData.get('maxPrice') ?? '').trim();
  if (maximumPrice !== '') {
    criteria.maxPriceCents = Math.round(Number(maximumPrice) * 100);
  }
  return criteria;
}

async function renderEvents(criteria = {}) {
  resultsStatus.textContent = 'Finding events…';
  eventList.replaceChildren();

  try {
    const events = await listEvents(criteria);
    eventList.replaceChildren(...events.map(eventCard));
    resultsStatus.textContent = `${events.length} ${events.length === 1 ? 'event' : 'events'} found`;
    if (events.length === 0) {
      eventList.append(el('p', {
        className: 'empty-state',
        textContent: 'No events match those filters. Try changing your search.',
      }));
    }
  } catch (error) {
    resultsStatus.textContent = error.message || 'Events could not be loaded.';
  }
}

filterForm.addEventListener('submit', (event) => {
  event.preventDefault();
  renderEvents(readCriteria());
});

filterForm.addEventListener('reset', () => {
  setTimeout(() => renderEvents(), 0);
});

renderEvents({ sort: 'date' });
