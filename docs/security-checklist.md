# Security checklist

- Login passwords are hashed with scrypt and login tokens are signed with `JWT_SECRET`.
- Ticket QR codes contain only a booking reference and issued-at time, signed with the separate `TICKET_SIGNING_SECRET`.
- HMAC signatures use constant-time comparison.
- Forged, cancelled, refunded, duplicate, and wrong-event tickets are rejected.
- Duplicate check-in uses an atomic database update.
- Staff-only routes require the `staff` role.
- Login and check-in attempts are rate-limited per IP.
- HTTP responses use restrictive CSP, `X-Content-Type-Options`, and `Referrer-Policy` headers.
- Secrets stay in environment variables and are excluded from Git.
