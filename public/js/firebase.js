import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-app.js';
import {
  getAuth, GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged, connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-auth.js';
import {
  initializeFirestore, persistentLocalCache, persistentMultipleTabManager, connectFirestoreEmulator,
} from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';
export * from 'https://www.gstatic.com/firebasejs/11.0.2/firebase-firestore.js';

// Local dev (`npm run dev`) talks to the emulators with a demo project; the test site (its own Firebase project, own
// database) is legends-guild-party-test; the live site uses the real one.
const local = ['localhost', '127.0.0.1'].includes(location.hostname);
export const TEST = location.hostname.startsWith('legends-guild-party-test.');
const config = local ? { apiKey: 'demo', authDomain: 'localhost', projectId: 'demo-legends' } : TEST ? {
  apiKey: 'AIzaSyA0-q-VWH2d_PRrBgSibHv4ebhkpV94MVA', authDomain: 'legends-guild-party-test.firebaseapp.com',
  projectId: 'legends-guild-party-test', appId: '1:1054789559701:web:b7d91ba8654fe12f17429c',
} : {
  // Web API keys are public by design; access is enforced by firestore.rules.
  apiKey: 'AIzaSyBQNSZwUo-yJ0G_f3LdWWLejAsLFUX5VAs', authDomain: 'legends-guild-party.firebaseapp.com',
  projectId: 'legends-guild-party', appId: '1:415178743236:web:61c19b41c790977cf19891',
};

export const app = initializeApp(config);
export const auth = getAuth(app);
// Cached in IndexedDB: boards and members paint from the cache at once, then live updates stream in.
export const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });
if (local) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
}
export const signIn = () => {
  const p = new GoogleAuthProvider();
  p.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, p);
};
export { signOut, onAuthStateChanged };
