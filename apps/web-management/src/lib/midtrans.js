const DEFAULT_SNAP_URL = 'https://app.sandbox.midtrans.com/snap/snap.js';

let snapLoadPromise = null;

/**
 * Dynamically injects Midtrans Snap.js once (singleton Promise) and resolves with `window.snap`.
 * Rejects cleanly if `VITE_MIDTRANS_CLIENT_KEY` is missing or the script fails to load.
 *
 * @returns {Promise<{ pay: (token: string, callbacks?: object) => void }>}
 */
export function loadMidtransSnap() {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('Midtrans Snap can only be loaded in a browser environment.'));
  }

  if (window.snap && typeof window.snap.pay === 'function') {
    return Promise.resolve(window.snap);
  }

  const clientKey = (import.meta.env.VITE_MIDTRANS_CLIENT_KEY || '').trim();
  if (!clientKey) {
    return Promise.reject(new Error('Midtrans client key is not configured.'));
  }

  if (snapLoadPromise) {
    return snapLoadPromise;
  }

  const snapUrl = (import.meta.env.VITE_MIDTRANS_SNAP_URL || DEFAULT_SNAP_URL).trim();

  snapLoadPromise = new Promise((resolve, reject) => {
    const existingScript = document.querySelector('script[data-midtrans-snap="true"]');
    if (existingScript) {
      existingScript.addEventListener(
        'load',
        () => {
          if (window.snap && typeof window.snap.pay === 'function') {
            resolve(window.snap);
          } else {
            snapLoadPromise = null;
            reject(new Error('Midtrans Snap failed to initialize.'));
          }
        },
        { once: true }
      );
      existingScript.addEventListener(
        'error',
        () => {
          existingScript.remove();
          snapLoadPromise = null;
          reject(new Error('Unable to load Midtrans Snap script.'));
        },
        { once: true }
      );
      return;
    }

    const script = document.createElement('script');
    script.src = snapUrl;
    script.async = true;
    script.setAttribute('data-client-key', clientKey);
    script.setAttribute('data-midtrans-snap', 'true');

    script.onload = () => {
      if (window.snap && typeof window.snap.pay === 'function') {
        resolve(window.snap);
      } else {
        script.remove();
        snapLoadPromise = null;
        reject(new Error('Midtrans Snap failed to initialize.'));
      }
    };

    script.onerror = () => {
      script.remove();
      snapLoadPromise = null;
      reject(new Error('Unable to load Midtrans Snap script.'));
    };

    document.head.appendChild(script);
  });

  return snapLoadPromise;
}
