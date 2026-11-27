# API examples

Start the server with `npm start`. The examples use `http://localhost:3000` and
the temporary `x-user-id` header used until Build 7. Replace the event, tier,
and booking reference placeholders with values from the preceding response.

## Create an event

```sh
curl -X POST http://localhost:3000/api/events \
  -H "content-type: application/json" \
  -H "x-user-id: organizer-1" \
  -d '{"title":"Lagos Tech Meetup","city":"Lagos","venue":"Civic Centre","startsAt":"2027-02-10T17:00:00Z"}'
```

## Add a ticket tier

```sh
curl -X POST http://localhost:3000/api/events/EVENT_ID/tiers \
  -H "content-type: application/json" \
  -H "x-user-id: organizer-1" \
  -d '{"name":"General","priceCents":5000,"capacity":100}'
```

## Publish the event

```sh
curl -X POST http://localhost:3000/api/events/EVENT_ID/publish \
  -H "x-user-id: organizer-1"
```

## Search published events

```sh
curl "http://localhost:3000/api/events?q=meetup&city=lagos&maxPriceCents=5000&sort=date"
```

Supported search parameters are `q`, `city`, `from`, `to`, `maxPriceCents`,
`onlyAvailable` (`true` or `false`), and `sort` (`date`, `price`, or
`availability`).

## Book tickets

```sh
curl -X POST http://localhost:3000/api/bookings \
  -H "content-type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{"tierId":"TIER_ID","quantity":2}'
```

## Pay for a booking

```sh
curl -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/pay \
  -H "content-type: application/json" \
  -H "x-user-id: attendee-1" \
  -d '{}'
```

To simulate a decline, send `{"decline":true}`. The booking stays pending and
can be paid for on a later attempt.

## Cancel an unpaid booking

```sh
curl -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/cancel \
  -H "content-type: application/json" \
  -H "x-user-id: attendee-1"
```
