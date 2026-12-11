// contact.js — public contact form: validation, submit, and UI states.
// Posts to the backend (never mailto). The backend decides whether a message
// is a normal submission or the covert admin trigger; this script treats every
// response identically.

import { API_BASE_URL } from './config.js';

const MESSAGE_MAX = 3000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function initContact() {
  const form = document.getElementById('contact-form');
  if (!form) return;

  const nameEl = document.getElementById('contact-name');
  const emailEl = document.getElementById('contact-email');
  const messageEl = document.getElementById('contact-message');
  const counterEl = document.getElementById('contact-counter');
  const submitEl = document.getElementById('contact-submit');
  const statusEl = document.getElementById('contact-status');

  // Live character counter.
  if (counterEl) {
    const updateCount = () => {
      counterEl.textContent = String(messageEl.value.length);
    };
    messageEl.addEventListener('input', updateCount);
    updateCount();
  }

  function setStatus(text, kind) {
    statusEl.textContent = text;
    statusEl.classList.toggle('is-visible', Boolean(text));
    statusEl.classList.toggle('is-success', kind === 'success');
    statusEl.classList.toggle('is-error', kind === 'error');
  }

  function markError(fieldEl, hasError) {
    const wrap = fieldEl.closest('.contact-field');
    if (wrap) wrap.classList.toggle('has-error', hasError);
  }

  /** Returns an error message string, or null if valid. */
  function validate() {
    const name = nameEl.value.trim();
    const email = emailEl.value.trim();
    const message = messageEl.value.trim();

    markError(nameEl, !name);
    markError(emailEl, !email || !EMAIL_RE.test(email));
    markError(messageEl, !message || message.length > MESSAGE_MAX);

    if (!name) return 'Παρακαλώ συμπληρώστε το όνομά σας.';
    if (!email || !EMAIL_RE.test(email)) return 'Παρακαλώ δώστε ένα έγκυρο email.';
    if (!message) return 'Παρακαλώ γράψτε ένα μήνυμα.';
    if (message.length > MESSAGE_MAX) return `Το μήνυμα ξεπερνά τους ${MESSAGE_MAX} χαρακτήρες.`;
    return null;
  }

  let submitting = false;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submitting) return;

    const error = validate();
    if (error) {
      setStatus(error, 'error');
      return;
    }

    submitting = true;
    submitEl.disabled = true;
    setStatus('Αποστολή…', null);

    try {
      const res = await fetch(`${API_BASE_URL}/public/contact`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({
          name: nameEl.value.trim(),
          email: emailEl.value.trim(),
          message: messageEl.value.trim(),
        }),
      });

      if (!res.ok) {
        // 400 = validation, 429 = rate limited, etc.
        let msg = 'Κάτι πήγε στραβά. Δοκιμάστε ξανά.';
        if (res.status === 429) msg = 'Πολλές προσπάθειες. Δοκιμάστε ξανά αργότερα.';
        setStatus(msg, 'error');
        return;
      }

      // Generic success for every accepted submission.
      form.reset();
      if (counterEl) counterEl.textContent = '0';
      setStatus('Ευχαριστώ! Το μήνυμα στάλθηκε.', 'success');
    } catch (err) {
      console.error('[contact] submit failed:', err);
      setStatus('Πρόβλημα σύνδεσης. Δοκιμάστε ξανά.', 'error');
    } finally {
      submitting = false;
      submitEl.disabled = false;
    }
  });
}
