import { logIn, signUp } from '../api.js';
import { renderSessionNav, saveSession } from '../session.js';

renderSessionNav();
const loginForm = document.querySelector('#login-form');
const signupForm = document.querySelector('#signup-form');
const authError = document.querySelector('#auth-error');

function redirectAfterLogin(user) {
  const next = new URLSearchParams(window.location.search).get('next');
  if (next && next.startsWith('/') && !next.startsWith('//')) {
    window.location.assign(next);
  } else {
    window.location.assign(user.role === 'organizer' ? '/organizer.html' : '/tickets.html');
  }
}

async function submitForm(form, statusElement, operation) {
  authError.hidden = true;
  statusElement.textContent = 'Please wait…';
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const result = await operation(new FormData(form));
    saveSession(result);
    redirectAfterLogin(result.user);
  } catch (error) {
    statusElement.textContent = '';
    authError.textContent = error.message || 'Your request could not be completed.';
    authError.hidden = false;
  } finally {
    button.disabled = false;
  }
}

loginForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitForm(loginForm, document.querySelector('#login-status'), (data) => logIn({
    email: data.get('email'),
    password: data.get('password'),
  }));
});

signupForm.addEventListener('submit', (event) => {
  event.preventDefault();
  submitForm(signupForm, document.querySelector('#signup-status'), (data) => signUp({
    email: data.get('email'),
    password: data.get('password'),
    role: data.get('role'),
  }));
});
