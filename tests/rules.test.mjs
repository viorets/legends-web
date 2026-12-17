// Firestore rules: run with `npm run test:rules` (starts the emulator, needs Java).
import { test, before, after } from 'node:test';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, getDoc, getDocs, setDoc, deleteDoc, collection, updateDoc, deleteField } from 'firebase/firestore';

let env;
const as = (email) => env.authenticatedContext(email, { email, email_verified: true }).firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-legends',
    firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 },
  });
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'users/editor@gmail.com'), { username: 'ed', role: 'editor' });
    await setDoc(doc(db, 'users/admin2@gmail.com'), { username: 'ad', role: 'admin' });
    await setDoc(doc(db, 'members/1'), { ign: 'DUTCHMILL' });
  });
});
after(() => env.cleanup());

test('strangers and unverified emails are denied', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'members/1')));
  await assertFails(getDoc(doc(as('stranger@gmail.com'), 'members/1')));
  const unverified = env.authenticatedContext('x', { email: 'editor@gmail.com', email_verified: false }).firestore();
  await assertFails(getDoc(doc(unverified, 'members/1')));
});

test('editor edits members and boards but not users or config', async () => {
  const db = as('editor@gmail.com');
  await assertSucceeds(setDoc(doc(db, 'members/2'), { ign: 'TRYA' }));
  await assertSucceeds(setDoc(doc(db, 'boards/woe'), { slots: {} }));
  await assertFails(setDoc(doc(db, 'boards/other'), { slots: {} }));
  await assertSucceeds(getDoc(doc(db, 'config/discord')));
  await assertFails(setDoc(doc(db, 'config/discord'), { webhookUrl: 'x' }));
  await assertFails(setDoc(doc(db, 'users/editor@gmail.com'), { role: 'admin' }));
});

test('admins (bootstrap and listed) manage users and config', async () => {
  await assertSucceeds(setDoc(doc(as('minimint4321@gmail.com'), 'users/new@gmail.com'), { username: 'n', role: 'editor' }));
  await assertSucceeds(setDoc(doc(as('Minimint4321@gmail.com'), 'config/discord'), { webhookUrl: 'x' }));
  await assertSucceeds(deleteDoc(doc(as('admin2@gmail.com'), 'users/new@gmail.com')));
});

test('a confirmed board is locked until the confirmation is cancelled', async () => {
  const db = as('editor@gmail.com');
  await assertSucceeds(setDoc(doc(db, 'boards/woc'), { slots: {}, absent: [] }));
  await assertSucceeds(updateDoc(doc(db, 'boards/woc'), { done: { by: 'x', t: 1 } }));
  await assertFails(updateDoc(doc(db, 'boards/woc'), { 'slots.1_1': { no: '2', job: 'Saint' } }));
  await assertFails(setDoc(doc(db, 'boards/woc'), { slots: { '1_1': { no: '2' } } }));
  await assertSucceeds(updateDoc(doc(db, 'boards/woc'), { absent: ['3'], absentFor: '2026-12-20' }));
  await assertSucceeds(updateDoc(doc(db, 'boards/woc'), { done: deleteField() }));
  await assertSucceeds(updateDoc(doc(db, 'boards/woc'), { 'slots.1_1': { no: '2', job: 'Saint' } }));
  await assertSucceeds(setDoc(doc(db, 'confirmed/woc'), { parts: 1 }));
});

test('pictures over the size limit are refused', async () => {
  const db = as('editor@gmail.com');
  await assertSucceeds(setDoc(doc(db, 'pictures/1_Saint_runes'), { no: '1', thumb: 'data:,ok' }));
  await assertFails(setDoc(doc(db, 'pictures/1_Saint_big'), { no: '1', thumb: 'x'.repeat(100001) }));
  await assertSucceeds(setDoc(doc(db, 'pictureFull/1_Saint_runes'), { no: '1', dataUrl: 'data:,ok' }));
  await assertFails(setDoc(doc(db, 'pictureFull/1_Saint_big'), { no: '1', dataUrl: 'x'.repeat(1000001) }));
});

test('bot exports: anyone with the key can get, nobody can list, only members write', async () => {
  const anon = env.unauthenticatedContext().firestore();
  await assertSucceeds(setDoc(doc(as('editor@gmail.com'), 'botExports/k123_woe'), { parts: 1 }));
  await assertSucceeds(getDoc(doc(anon, 'botExports/k123_woe')));
  await assertFails(getDocs(collection(anon, 'botExports')));
  await assertFails(setDoc(doc(anon, 'botExports/k123_woe'), { parts: 9 }));
});

test('absence history: officers record per war date, only admins delete, strangers see nothing', async () => {
  const db = as('editor@gmail.com');
  await assertSucceeds(setDoc(doc(db, 'absences/woe_2026-12-17'), { war: 'woe', date: '2026-12-17', nos: ['1'] }));
  await assertFails(setDoc(doc(db, 'absences/raid_2026-12-17'), { nos: [] }));
  await assertFails(setDoc(doc(db, 'absences/woc_2026-12-20'), { nos: 'x' }));
  await assertFails(deleteDoc(doc(db, 'absences/woe_2026-12-17')));
  await assertFails(getDoc(doc(as('stranger@gmail.com'), 'absences/woe_2026-12-17')));
  await assertSucceeds(deleteDoc(doc(as('admin2@gmail.com'), 'absences/woe_2026-12-17')));
});

test('editors read only their own access entry', async () => {
  const db = as('editor@gmail.com');
  await assertSucceeds(getDoc(doc(db, 'users/editor@gmail.com')));
  await assertFails(getDoc(doc(db, 'users/admin2@gmail.com')));
  await assertSucceeds(getDoc(doc(as('admin2@gmail.com'), 'users/editor@gmail.com')));
});

test('war statistics: officers upload per war date, only admins delete; lineups per war date', async () => {
  const db = as('editor@gmail.com');
  await assertSucceeds(setDoc(doc(db, 'stats/woe_2026-12-17'), { war: 'woe', date: '2026-12-17', rows: [{ name: 'F.TOTTI', kill: 216 }] }));
  await assertFails(setDoc(doc(db, 'stats/woe_17-12-2026'), { rows: [] }));
  await assertFails(setDoc(doc(db, 'stats/woc_2026-12-20'), { rows: 'x' }));
  await assertFails(getDoc(doc(as('stranger@gmail.com'), 'stats/woe_2026-12-17')));
  await assertFails(deleteDoc(doc(db, 'stats/woe_2026-12-17')));
  await assertSucceeds(deleteDoc(doc(as('admin2@gmail.com'), 'stats/woe_2026-12-17')));
  await assertSucceeds(setDoc(doc(db, 'lineups/woe_2026-12-17'), { jobs: { 1: 'Saint' } }));
  await assertFails(setDoc(doc(db, 'lineups/raid_2026-12-17'), { jobs: {} }));
});
