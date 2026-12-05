import admin from 'firebase-admin';
import { readFileSync, existsSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

let adminInitialized = false;

export function ensureFirebaseAdmin() {
  if (adminInitialized || admin.apps.length > 0) {
    adminInitialized = true;
    return true;
  }

  // Option 1: Service account file path
  const saPath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH || './serviceAccountKey.json';
  if (saPath) {
    const resolvedPath = resolve(__dirname, '../../', saPath);
    if (existsSync(resolvedPath)) {
      const serviceAccount = JSON.parse(readFileSync(resolvedPath, 'utf8'));
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
      });
      adminInitialized = true;
      return true;
    }
  }

  // Option 2: Service account JSON string from env
  const saJson = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (saJson) {
    try {
      const serviceAccount = JSON.parse(saJson);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
      });
      adminInitialized = true;
      return true;
    } catch (err) {
      console.error('Failed to parse FIREBASE_SERVICE_ACCOUNT_JSON:', err.message);
    }
  }

  return false;
}

export function getAdminFirestore() {
  const ready = ensureFirebaseAdmin();
  if (!ready) {
    throw new Error('Firebase Admin SDK is not initialized.');
  }
  return admin.firestore();
}
