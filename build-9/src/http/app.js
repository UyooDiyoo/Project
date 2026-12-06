import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DomainError } from '../domain/errors.js';
import { charge, refund } from '../lib/mockPaymentGateway.js';
import { createSQLiteRepository } from '../repositories/sqlite.js';
import { createBookingService } from '../services/bookingService.js';
import { createEventService } from '../services/eventService.js';
import { createAuthService } from '../services/authService.js';
import { registerAuthRoutes } from '../routes/auth.js';
import { registerApiRoutes } from './apiRoutes.js';
import { Router } from './router.js';
import { createClock } from '../lib/clock.js';
import { createWaitlistService } from '../services/waitlistService.js';
import { createSeatService } from '../services/seatService.js';
import { createCheckinService } from '../services/checkinService.js';
import { createRateLimiter } from '../lib/rateLimit.js';
import { applySecurityHeaders } from './securityHeaders.js';

const DEFAULT_PUBLIC_DIRECTORY = fileURLToPath(new URL('../../public/', import.meta.url));
const CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
};

function sendJson(response, status, body) {
  applySecurityHeaders(response);
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function sendError(response, status, code, message, details) {
  const error = details && Object.keys(details).length ? { code, message, details } : { code, message };
  sendJson(response, status, { error });
}

async function readJsonBody(request) {
  const contentType = request.headers['content-type']?.split(';', 1)[0].trim().toLowerCase();
  if (contentType !== 'application/json') return undefined;

  let text = '';
  for await (const chunk of request) text += chunk;
  if (!text) return undefined;

  try {
    return JSON.parse(text);
  } catch {
    throw new DomainError('INVALID_JSON', 'Request body must contain valid JSON');
  }
}

async function servePublicFile(response, pathname, publicDirectory, method) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    sendError(response, 400, 'INVALID_PATH', 'The request path is invalid');
    return;
  }

  const root = resolve(publicDirectory);
  const requestedPath = resolve(root, `.${decodedPath === '/' ? '/index.html' : decodedPath}`);
  const relativePath = relative(root, requestedPath);
  if (isAbsolute(relativePath) || relativePath === '..' || relativePath.startsWith(`..${sep}`)) {
    sendError(response, 404, 'NOT_FOUND', 'File not found');
    return;
  }

  try {
    const [realRoot, realFile] = await Promise.all([realpath(root), realpath(requestedPath)]);
    const actualRelativePath = relative(realRoot, realFile);
    if (
      isAbsolute(actualRelativePath) ||
      actualRelativePath === '..' ||
      actualRelativePath.startsWith(`..${sep}`)
    ) {
      sendError(response, 404, 'NOT_FOUND', 'File not found');
      return;
    }

    const fileStats = await stat(realFile);
    if (!fileStats.isFile()) {
      sendError(response, 404, 'NOT_FOUND', 'File not found');
      return;
    }
    applySecurityHeaders(response);
    response.writeHead(200, {
      'content-length': fileStats.size,
      'content-type': CONTENT_TYPES[extname(realFile).toLowerCase()] ?? 'application/octet-stream',
    });
    if (method === 'HEAD') {
      response.end();
      return;
    }
    const stream = createReadStream(realFile);
    stream.on('error', () => {
      if (response.headersSent) response.destroy();
      else sendError(response, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    });
    stream.pipe(response);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') {
      sendError(response, 404, 'NOT_FOUND', 'File not found');
      return;
    }
    throw error;
  }
}

export function createAppServer({
  router = new Router(),
  publicDirectory = DEFAULT_PUBLIC_DIRECTORY,
  repository = createSQLiteRepository(),
  paymentGateway = { charge, refund },
  clock = createClock(),
  holdTimeMs,
  offerTimeMs,
} = {}) {
  const eventService = createEventService(repository);
  const waitlistService = createWaitlistService(repository, { clock, offerTimeMs });
  const seatService = createSeatService(repository, waitlistService);
  const bookingService = createBookingService(repository, paymentGateway, {
    clock,
    holdTimeMs,
    seatService,
  });
  const authService = createAuthService(repository);
  const checkinService = createCheckinService(repository, { clock });
  const loginLimiter = createRateLimiter({ limit: 5, windowMs: 60 * 1000 });
  const checkinLimiter = createRateLimiter({ limit: 20, windowMs: 60 * 1000 });
  registerAuthRoutes(router, authService);
  registerApiRoutes(router, {
    eventService,
    bookingService,
    authService,
    waitlistService,
    checkinService,
  });

  if (!router.match('GET', '/health')) {
    router.get('/health', () => ({ status: 200, body: { status: 'ok' } }));
  }

  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://localhost');
      const route = router.match(request.method ?? 'GET', url.pathname);
      const body = await readJsonBody(request);

      if (route) {
        const ip = request.headers['x-forwarded-for']?.split(',')[0].trim()
          ?? request.socket?.remoteAddress
          ?? 'unknown';
        if (url.pathname === '/api/auth/login' &&
            !loginLimiter.consume(ip, 'login')) {
          sendJson(response, 429, {
            error: { code: 'RATE_LIMITED', message: 'Too many login attempts' },
          });
          return;
        }
        if (url.pathname === '/api/checkin' &&
            !checkinLimiter.consume(ip, 'checkin')) {
          sendJson(response, 429, {
            error: { code: 'RATE_LIMITED', message: 'Too many check-in attempts' },
          });
          return;
        }
        const result = await route.handler({ request, params: route.params, body });
        sendJson(response, result?.status ?? 200, result?.body ?? result ?? null);
      } else if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
        sendError(response, 404, 'NOT_FOUND', 'API route not found');
      } else if (request.method === 'GET' || request.method === 'HEAD') {
        await servePublicFile(response, url.pathname, publicDirectory, request.method);
      } else {
        sendError(response, 404, 'NOT_FOUND', 'Route not found');
      }
    } catch (error) {
      if (response.headersSent) {
        response.destroy(error);
        return;
      }
      if (error instanceof DomainError) {
        const statusByCode = {
          EMAIL_TAKEN: 409,
          FORBIDDEN: 403,
          BOOKING_EXPIRED: 409,
          EVENT_STARTED: 409,
          OFFER_EXPIRED: 410,
          NOT_SOLD_OUT: 409,
          ALREADY_ON_WAITLIST: 409,
          INVALID: 400,
          DUPLICATE_SCAN: 409,
          WRONG_EVENT: 409,
          INVALID_CREDENTIALS: 401,
          INVALID_STATE: 409,
          INVALID_TRANSITION: 409,
          NOT_FOUND: 404,
          PAYMENT_DECLINED: 402,
          SOLD_OUT: 409,
          UNAUTHENTICATED: 401,
        };
        sendError(response, statusByCode[error.code] ?? 400, error.code, error.message, error.details);
        return;
      }
      sendError(response, 500, 'INTERNAL_ERROR', 'An unexpected error occurred');
    }
  });
  server.maintenanceRepository = repository;
  server.maintenanceSeatService = seatService;
  server.maintenanceClock = clock;
  server.maintenanceHoldTimeMs = holdTimeMs;
  return server;
}
