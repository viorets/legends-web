import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nameKey, partyMap, snapshot, changes, issues, freeNos, noSupport } from '../public/js/logic.js';

test('freeNos keeps Thai 1-100, English 101+, mercenaries M', () => {
  const m = { 1: {}, 3: {}, 100: {}, 101: {}, 105: {}, M2: {} };
  const th = freeNos(m, 'th');
  assert.equal(th[0], '2'); assert.ok(!th.includes('3') && !th.includes('100') && th.at(-1) === '99');
  const en = freeNos(m, 'en');
  assert.deepEqual([en[0], en.at(-1)], ['102', '125']); assert.ok(!en.includes('105'));
  assert.deepEqual(freeNos(m, 'merc').slice(0, 2), ['M1', 'M3']);
  assert.equal(freeNos({}, 'en')[0], '101');
});

test('changes counts removals, swaps, labels and marks since the last post', () => {
  const posted = { slots: { '1_1': { no: '1', job: 'Ellinia' }, '1_2': { no: '2', job: 'Blade soul' } }, labels: { 1: 'A1' }, noMark: {} };
  const b = { ...posted, lastPost: { at: 5, snap: snapshot(posted) } };
  assert.equal(changes(b).keys.size + changes(b).parties.size, 0);
  const edited = { ...b, slots: { '1_1': { no: '1', job: 'Himmel' } }, labels: { 1: 'A2' }, noMark: { 1: true } };
  assert.deepEqual([...changes(edited).keys].sort(), ['1_1', '1_2']); // class change + removal
  assert.deepEqual([...changes(edited).parties], ['1']);
  assert.deepEqual([...changes({ slots: { '1_1': { t: 9 }, '1_2': { t: 3 } }, lastPost: { at: 5 } }).keys], ['1_1']); // old posts without a snapshot
});

test('issues lists what would be wrong in the posted image', () => {
  const members = { 1: { ign: 'Ann', jobs: ['Ellinia'] }, M2: { ign: 'Merc', jobs: ['Ellinia'] } };
  const b = { absent: ['1'], slots: { '2_1': { no: '1', job: 'Ellinia' }, '1_3': { no: '1', job: 'Himmel' }, '1_1': { no: 'M2', job: 'Ellinia' }, '1_2': { no: '9', job: 'Ellinia' } } };
  assert.deepEqual(issues(b, members, 'woc'), [
    'Party 1 slot 1: Merc is a mercenary and cannot join WoC.',
    'Party 1 slot 2: #9 is no longer in Members.',
    'Party 1 slot 3: Ann does not list Himmel as a class.',
    'Party 1 slot 3: Ann is marked absent.',
    'Party 2 slot 1: Ann is marked absent.',
    'Party 2 slot 1: Ann is also in Party 1 slot 3.',
    'Party 1: no Liu Mao Xing or Saint.',
    'Party 2: no Liu Mao Xing or Saint.',
  ]);
  assert.deepEqual(issues(b, members, 'woe').filter((x) => x.includes('mercenary')), []);
});

test('noSupport flags filled parties without Liu Mao Xing or Saint, in number order', () => {
  const slots = { '10_1': { job: 'Ellinia' }, '2_4': { job: 'Saint' }, '2_1': { job: 'Hela' }, '3_2': { job: 'Liu Mao Xing' }, '9_1': { job: '' } };
  assert.deepEqual(noSupport({ slots }), ['9', '10']);
  assert.deepEqual(noSupport({}), []);
});

const Z = [{ count: 2 }, { count: 3 }, { count: 1 }]; // parties 1-2, 3-5, 6
const keep = (zs) => zs.map((z, i) => ({ ...z, _old: i }));

test('partyMap renumbers parties across zones', () => {
  assert.deepEqual(partyMap(Z, keep(Z)), { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 });
  assert.deepEqual(partyMap(Z, keep(Z).filter((_, i) => i !== 1)), { 1: 1, 2: 2, 6: 3 }); // remove middle zone
  assert.deepEqual(partyMap(Z, keep(Z).map((z, i) => (i === 0 ? { ...z, count: 3 } : z))), { 1: 1, 2: 2, 3: 4, 4: 5, 5: 6, 6: 7 }); // add a party
  assert.deepEqual(partyMap(Z, keep(Z).map((z, i) => (i === 0 ? { ...z, count: 1 } : z))), { 1: 1, 3: 2, 4: 3, 5: 4, 6: 5 }); // drop last party of zone A
  assert.deepEqual(partyMap(Z, [...keep(Z), { count: 2 }]), { 1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 6 }); // new zone at the end
});

test('nameKey matches decorated names and never matches pure symbols', () => {
  assert.equal(nameKey('⊙ⓑⓞⓑⓑⓨ⊙'), 'bobby');
  assert.equal(nameKey('•Stepp¥•'), 'stepp');
  assert.equal(nameKey('ไอดีไก่★'), 'ไอดีไก่');
  assert.equal(nameKey('♡'), '');
});
