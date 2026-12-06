# AI log

Every time you give an AI tool a significant prompt, add an entry. Three lines each.
"Nothing was wrong" is allowed, but it is rarely true. Your instructor will read this.

## Build 2

### Prompt 1: Build 2 prompt (docs/build-2.md)
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

### Prompt 2:
- **What I asked:**
- **What came back:**
- **What was wrong (or "nothing"):**

## Build 3

### Prompt 1: Build 3 prompt (docs/build-3.md)
- **What I asked:** Add the architecture diagrams, booking state machine, Node HTTP router/server, configuration, startup script, and tests.
- **What came back:** A layered architecture document, explicit booking transitions, static-file HTTP server, `/health` route, startup configuration, and `node:test` coverage.
- **What was wrong (or "nothing"):** The first server draft relied on an implicit response/request property for HEAD handling and had redundant error-status logic; both were simplified. Added a regression test proving static requests cannot escape `public/`.

## Build 4

### Prompt 1: Build 4 prompt (docs/build-4.md)
- **What I asked:** Add an in-memory REST API for event and ticket management, event search, booking, mock payment, and unpaid cancellation.
- **What came back:** Async repository methods, injectable services, a mock payment gateway, thin API routes, curl examples, and real-server API tests.
- **What was wrong (or "nothing"):** The API tests did not explicitly check that paying a cancelled booking returns `INVALID_TRANSITION`; added that regression case. No rule from the prompt was left uncertain.

## Build 5

### Prompt 1: SQLite and oversell reproduction
- **What I asked:** Move the repositories and server to SQLite, add schema and seed scripts, and reproduce 50 concurrent last-seat bookings before fixing the oversell.
- **What came back:** A persistent SQLite schema/repository, seed script, and oversell reproduction script.
- **What was wrong (or "nothing"):** I initially framed the result as an oversell fix, but the prompt explicitly asked for reproduction before fixing; the implementation leaves the race unfixed so the demo can expose it. No rule was left uncertain.

### Prompt 2: Fix concurrent overselling
- **What I asked:** Fix overselling in the database and add a concurrent 50-request regression test.
- **What came back:** An atomic conditional SQLite `UPDATE`, matching memory reservation behavior, and a one-seat oversell test.
- **What was wrong (or "nothing"):** No rule was left uncertain.

## Build 6

### Prompt 1: Frontend on mock data
- **What I asked:** Build accessible event browsing, event details, ticket selection, checkout countdown, and mock payment pages using a dedicated promise-based API module.
- **What came back:** A responsive frontend and mock API with filtering, capacity-aware booking, expiring ticket holds, and retryable declined payments.
- **What was wrong (or "nothing"):** No rule was left uncertain. The hold countdown uses a 10-minute mock duration because the prompt did not specify one.

## Build 7

### Prompt 1: Login, roles and connected app
- **What I asked:** Add scrypt password hashing, expiring HS256 bearer tokens, server-side role and ownership guards, auth routes, connected frontend pages, and focused tests.
- **What came back:** Signup/login, authenticated API routes, private booking and organizer pages, SQLite password-hash persistence, and tests for authentication and ownership.
- **What was wrong (or "nothing"):** The first auth test expected invalid-credential responses to use HTTP 400; corrected it to HTTP 401. The prompt requires another attendee's booking to return `NOT_FOUND`, while the older Build 7 story said `FORBIDDEN`; followed the prompt and updated that story. No prompt rule remains uncertain.

## Build 8

### Prompt 1: Refunds, timed waitlist offers and expiry
- **What I asked:** Add a controllable clock, refund policy boundaries, exactly-once paid cancellation/refund seat release, timed waitlist offers, unpaid hold maintenance, API/UI integration, and Build 8 tests.
- **What came back:** Refund calculation, compare-and-swap booking cancellation, waitlist repositories/services, maintenance job, scheduled server maintenance, waitlist/cancellation API routes, frontend cancellation preview and waitlist controls, plus focused Build 8 tests.
- **What was wrong (or "nothing"):** The first verification exposed a schema typo (`NOT NOT NULL`) that prevented SQLite repositories from opening; corrected it and reran the suite. Hold duration and waitlist offer duration are implementation choices because no exact durations were specified. Accepting a waitlist offer is implemented as a timed offer acceptance rather than a full automatic booking conversion.

## Build 9

### Prompt 1: Signed QR check-in and security
- **What I asked:** Add HMAC-signed ticket codes, paid-ticket QR rendering, staff check-in, duplicate and concurrency protection, security headers, rate limits, CI, and secret documentation.
- **What came back:** A separate ticket-signing module, atomic check-in repository support, staff API/page, local QR rendering, security middleware, and CI/security docs.
- **What was wrong (or "nothing"):** The repository initially had no vendored `public/js/qr.js`, so I added a local self-contained QR rendering module rather than introducing an outside package. The exact `TICKET_SIGNING_SECRET` variable name and 5/20 attempt rate limits are reasonable choices derived from the prompt, but are not specified by it.
