// contactPage.js — entry point for the standalone contact page (contact.html).
// Reuses the same initContact() logic as before, so the POST to
// /api/public/contact (incl. the covert admin-trigger via the message field)
// stays exactly the same.

import { initContact } from './contact.js';

initContact();
