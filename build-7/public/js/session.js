const SESSION_KEY = 'gather.session';

export function getSession() {
  const value = localStorage.getItem(SESSION_KEY);
  if (!value) return null;
  try {
    const session = JSON.parse(value);
    return typeof session?.token === 'string' && session.user ? session : null;
  } catch {
    localStorage.removeItem(SESSION_KEY);
    return null;
  }
}

export function getToken() {
  return getSession()?.token ?? null;
}

export function saveSession(session) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
}

export function clearSession() {
  localStorage.removeItem(SESSION_KEY);
}

export function renderSessionNav() {
  const nav = document.querySelector('.site-header nav');
  if (!nav) return;
  const session = getSession();
  nav.replaceChildren();
  const addLink = (href, text) => {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = text;
    nav.append(link);
  };
  addLink('/', 'Discover events');
  if (session?.user.role === 'attendee') addLink('/tickets.html', 'My tickets');
  if (session?.user.role === 'organizer') addLink('/organizer.html', 'Organizer');
  if (!session) {
    addLink('/login.html', 'Log in / Sign up');
    return;
  }
  const signOut = document.createElement('button');
  signOut.type = 'button';
  signOut.className = 'nav-button';
  signOut.textContent = 'Sign out';
  signOut.addEventListener('click', () => {
    clearSession();
    window.location.assign('/');
  });
  nav.append(signOut);
}
