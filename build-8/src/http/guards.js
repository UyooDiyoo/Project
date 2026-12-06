import { DomainError } from '../domain/errors.js';
import { verifyToken } from '../lib/token.js';

export async function requireUser(request, authService) {
  const authorization = request.headers.authorization;
  const match = typeof authorization === 'string' ? /^Bearer ([^\s]+)$/i.exec(authorization) : null;
  if (!match) throw new DomainError('UNAUTHENTICATED', 'Authentication required');

  const claims = verifyToken(match[1]);
  const user = await authService.getUserById(claims.sub);
  if (!user) throw new DomainError('UNAUTHENTICATED', 'Authentication required');
  return user;
}

export function requireRole(user, ...roles) {
  if (!roles.includes(user.role)) {
    throw new DomainError('FORBIDDEN', 'You do not have permission to perform this action');
  }
  return user;
}
