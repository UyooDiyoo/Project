import { searchEvents, summarizeEvent } from '../domain/eventSearch.js';
import { DomainError } from '../domain/errors.js';
import { newId } from '../domain/ids.js';

function requireRecord(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new DomainError('VALIDATION', 'Request body must be a JSON object');
  }
  return value;
}

function requireText(value, field) {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DomainError('VALIDATION', `${field} is required`);
  }
  return value.trim();
}

function requireWholeNumber(value, field, minimum) {
  if (!Number.isSafeInteger(value) || value < minimum) {
    throw new DomainError('VALIDATION', `${field} must be a whole number of at least ${minimum}`);
  }
  return value;
}

function parseSearchCriteria(criteria) {
  const parsed = { ...criteria };
  if (parsed.maxPriceCents !== undefined) {
    if (typeof parsed.maxPriceCents === 'string' && /^\d+$/.test(parsed.maxPriceCents)) {
      parsed.maxPriceCents = Number(parsed.maxPriceCents);
    }
    requireWholeNumber(parsed.maxPriceCents, 'maxPriceCents', 0);
  }
  if (parsed.onlyAvailable !== undefined) {
    if (parsed.onlyAvailable === 'true') parsed.onlyAvailable = true;
    else if (parsed.onlyAvailable === 'false') parsed.onlyAvailable = false;
    else if (typeof parsed.onlyAvailable !== 'boolean') {
      throw new DomainError('VALIDATION', 'onlyAvailable must be true or false');
    }
  }
  return parsed;
}

function requireUserId(userId) {
  return requireText(userId, 'Organizer id');
}

async function getOwnedEvent(repository, eventId, userId) {
  const event = await repository.getEvent(eventId);
  if (!event) throw new DomainError('NOT_FOUND', 'Event not found');
  if (event.organizerId !== requireUserId(userId)) {
    throw new DomainError('FORBIDDEN', 'You cannot modify this event');
  }
  return event;
}

export function createEventService(repository) {
  return {
    async createEvent(input, userId) {
      const body = requireRecord(input);
      const organizerId = requireUserId(userId);
      const date = new Date(body.startsAt);
      if (Number.isNaN(date.getTime())) {
        throw new DomainError('VALIDATION', 'startsAt must be a valid date');
      }

      const event = {
        id: newId(),
        organizerId,
        title: requireText(body.title, 'Title'),
        city: requireText(body.city, 'City'),
        venue: body.venue === undefined ? '' : String(body.venue).trim(),
        startsAt: date.toISOString(),
        status: 'draft',
        tierIds: [],
      };
      return repository.createEvent(event);
    },

    async addTier(eventId, input, userId) {
      const body = requireRecord(input);
      const event = await getOwnedEvent(repository, eventId, userId);

      const tier = {
        id: newId(),
        eventId,
        name: requireText(body.name, 'Tier name'),
        priceCents: requireWholeNumber(body.priceCents, 'priceCents', 0),
        capacity: requireWholeNumber(body.capacity, 'capacity', 1),
        sold: 0,
      };
      await repository.createTier(tier);
      await repository.updateEvent({ ...event, tierIds: [...event.tierIds, tier.id] });
      return tier;
    },

    async publishEvent(eventId, userId) {
      const event = await getOwnedEvent(repository, eventId, userId);
      if ((await repository.listTiersForEvent(eventId)).length === 0) {
        throw new DomainError('INVALID_STATE', 'Add at least one ticket tier before publishing');
      }
      return repository.updateEvent({ ...event, status: 'published' });
    },

    async unpublishEvent(eventId, userId) {
      const event = await getOwnedEvent(repository, eventId, userId);
      return repository.updateEvent({ ...event, status: 'draft' });
    },

    async getPublicEvent(eventId) {
      const event = await repository.getEvent(eventId);
      if (!event || event.status !== 'published') {
        throw new DomainError('NOT_FOUND', 'Event not found');
      }
      return { ...event, tiers: await repository.listTiersForEvent(eventId) };
    },

    async listOrganizerEvents(userId) {
      const events = (await repository.listEvents()).filter((event) => event.organizerId === userId);
      return Promise.all(events.map(async (event) => ({
        ...event,
        tiers: await repository.listTiersForEvent(event.id),
      })));
    },

    async searchEvents(criteria = {}, sortBy = 'date') {
      const parsedCriteria = parseSearchCriteria(criteria);
      const events = (await repository.listEvents()).filter((event) => event.status === 'published');
      const summaries = await Promise.all(events.map(async (event) => {
        const tiers = await repository.listTiersForEvent(event.id);
        return summarizeEvent(event, tiers);
      }));
      return searchEvents(summaries, parsedCriteria, sortBy);
    },
  };
}
