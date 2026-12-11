import { API_BASE_URL } from '../js/config.js';

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
let csrfTokenPromise = null;

async function getCsrfToken() {
  if (!csrfTokenPromise) {
    csrfTokenPromise = fetch(`${API_BASE_URL}/admin/csrf-token`, {
      credentials: 'include',
      headers: { Accept: 'application/json' },
    })
      .then(async (res) => {
        if (res.status === 401) {
          window.location.reload();
          throw new Error('unauthorized');
        }
        if (!res.ok) throw new Error(`CSRF request failed ${res.status}`);
        const data = await res.json();
        if (!data?.csrfToken) throw new Error('CSRF token missing from response.');
        return data.csrfToken;
      })
      .catch((err) => {
        csrfTokenPromise = null;
        throw err;
      });
  }
  return csrfTokenPromise;
}

function requestMethod(options) {
  return String(options.method || 'GET').toUpperCase();
}

export async function adminApiFetch(path, options = {}) {
  const headers = { Accept: 'application/json', ...(options.headers || {}) };
  const method = requestMethod(options);

  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }
  if (UNSAFE_METHODS.has(method) && !headers['X-CSRF-Token']) {
    headers['X-CSRF-Token'] = await getCsrfToken();
  }

  const res = await fetch(`${API_BASE_URL}${path}`, {
    credentials: 'include',
    ...options,
    headers,
  });

  if (res.status === 401) {
    window.location.reload();
    throw new Error('unauthorized');
  }

  if (!res.ok) {
    let message = `Request failed ${res.status}`;
    try {
      const data = await res.json();
      message = data.error?.message || message;
    } catch {
      // Keep the generic status message if the body is not JSON.
    }
    throw new Error(message);
  }

  return res.status === 204 ? null : res.json();
}

export async function adminApiUpload(path, formData, onProgress) {
  const csrfToken = await getCsrfToken();

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE_URL}${path}`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('X-CSRF-Token', csrfToken);

    xhr.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable && typeof onProgress === 'function') {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    });

    xhr.addEventListener('load', () => {
      if (xhr.status === 401) {
        window.location.reload();
        reject(new Error('unauthorized'));
        return;
      }

      let data = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }

      if (xhr.status < 200 || xhr.status >= 300) {
        reject(new Error(data?.error?.message || `Request failed ${xhr.status}`));
        return;
      }

      resolve(data);
    });

    xhr.addEventListener('error', () => reject(new Error('Upload failed. Check your connection and try again.')));
    xhr.addEventListener('abort', () => reject(new Error('Upload was cancelled.')));
    xhr.send(formData);
  });
}
