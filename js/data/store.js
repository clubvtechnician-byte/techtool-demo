// Store factory. The UI only ever talks to the object returned here.
import { safeStorage } from './safe-storage.js';
import { createBlobDb } from './blob-db.js';
import { createDemoStore, KEY } from './demo-store.js';

// The localStorage key the demo data lives under, so other tabs' saves can be noticed.
export const DEMO_STORAGE_KEY = KEY;

export function createStore(config = { store: 'demo' }) {
  if (config.store !== 'demo') throw new Error(`Unknown store: ${config.store}`);
  let storage;
  // Only touch localStorage in a browser; on Node it is a warning-emitting getter.
  try { storage = typeof window !== 'undefined' ? window.localStorage : undefined; } catch { storage = undefined; }
  return createDemoStore({ storage: safeStorage(storage), blobs: createBlobDb('techtool-demo') });
}
