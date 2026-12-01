# API examples

Start the server with `JWT_SECRET` set, then run `npm start`. The examples use
`http://localhost:3000`. Sign up or log in to receive a bearer token; replace
`TOKEN` with that value and the resource placeholders with response values.

## Sign up and log in

```sh
curl -X POST http://localhost:3000/api/auth/signup \
  -H "content-type: application/json" \
  -d '{"email":"organizer@example.com","password":"a-long-password","role":"organizer"}'

curl -X POST http://localhost:3000/api/auth/login \
  -H "content-type: application/json" \
  -d '{"email":"organizer@example.com","password":"a-long-password"}'
```

## Create an event

```sh
curl -X POST http://localhost:3000/api/events \
  -H "content-type: application/json" \
  -H "Authorization: Bearer TOKEN" \
  -d '{"title":"Lagos Tech Meetup","city":"Lagos","venue":"Civic Centre","startsAt":"2027-02-10T17:00:00Z"}'
```

## Add a ticket tier

```sh
curl -X POST http://localhost:3000/api/events/EVENT_ID/tiers \
  -H "content-type: application/json" \
  -H "Authorization: Bearer TOKEN" \
  -d '{"name":"General","priceCents":5000,"capacity":100}'
```

## Publish or unpublish the event

```sh
curl -X POST http://localhost:3000/api/events/EVENT_ID/publish \
  -H "Authorization: Bearer TOKEN"

curl -X POST http://localhost:3000/api/events/EVENT_ID/unpublish \
  -H "Authorization: Bearer TOKEN"
```

## Search published events

```sh
curl "http://localhost:3000/api/events?q=meetup&city=lagos&maxPriceCents=5000&sort=date"
```

Supported search parameters are `q`, `city`, `from`, `to`, `maxPriceCents`,
`onlyAvailable` (`true` or `false`), and `sort` (`date`, `price`, or
`availability`).

## Book and manage tickets

Use an attendee token for booking and attendee-only booking requests.

```sh
curl -X POST http://localhost:3000/api/bookings \
  -H "content-type: application/json" \
  -H "Authorization: Bearer TOKEN" \
  -d '{"tierId":"TIER_ID","quantity":2}'

curl http://localhost:3000/api/bookings \
  -H "Authorization: Bearer TOKEN"

curl -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/pay \
  -H "content-type: application/json" \
  -H "Authorization: Bearer TOKEN" \
  -d '{}'
```

To simulate a declined payment, send `{"decline":true}`. The booking stays
pending and can be paid for on a later attempt. Only the attendee who owns a
booking can read or cancel it; requests for another attendee's booking return
`NOT_FOUND`.

```sh
curl -X POST http://localhost:3000/api/bookings/BOOKING_REFERENCE/cancel \
  -H "Authorization: Bearer TOKEN"
```
