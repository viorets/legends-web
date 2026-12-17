import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { nameKey, partyMap, snapshot, changes, issues, freeNos, noSupport, absenceReport, warDays, nextWar, currentAbsent, isoDate } from '../public/js/logic.js';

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

test('absenceReport gives one row per member with WoE and WoC dates, most absent first', () => {
  const recs = [
    { war: 'woe', date: '2026-12-10', nos: ['5', '101'], names: { 5: 'Old5', 101: 'Eng' } },
    { war: 'woe', date: '2026-12-03', nos: ['9'] },
    { war: 'woe', date: '2026-11-26', nos: ['7'] }, // other month
    { war: 'woc', date: '2026-12-06', nos: ['5', '9'] },
    { war: 'woe', date: '2026-12-17', nos: ['M2', '5'] },
  ];
  const r = absenceReport(recs, { 5: { ign: 'Five' } }, '2026-12');
  assert.deepEqual(r.woe.days, ['2026-12-03', '2026-12-10', '2026-12-17', '2026-12-24', '2026-12-31']);
  assert.deepEqual(r.woe.recorded, ['2026-12-03', '2026-12-10', '2026-12-17']);
  assert.deepEqual(r.woc.recorded, ['2026-12-06']);
  assert.deepEqual(r.rows.map((x) => [x.no, x.name, x.woe.join(), x.woc.join(), x.total]), [
    ['5', 'Five', '2026-12-10,2026-12-17', '2026-12-06', 3], ['9', '#9', '2026-12-03', '2026-12-06', 2],
    ['101', 'Eng', '2026-12-10', '', 1], ['M2', '#M2', '2026-12-17', '', 1]]);
  assert.deepEqual(warDays('2026-12', 'woc'), ['2026-12-06', '2026-12-13', '2026-12-20', '2026-12-27']);
});

test('the monthly email script counts absences the same way as the app', () => {
  const code = readFileSync(new URL('../tools/absence-report/Code.js', import.meta.url), 'utf8');
  const gs = vm.runInNewContext(`${code}; ({ absenceReport, warDays })`);
  const recs = [{ war: 'woc', date: '2026-11-01', nos: ['3', 'M1'], names: { 3: 'Three' } }, { war: 'woc', date: '2026-11-08', nos: ['3'] },
    { war: 'woe', date: '2026-11-05', nos: ['3'], manual: { 7: { note: 'no show', name: 'Seven', by: 'mint', at: 5 } } }];
  assert.deepEqual(JSON.parse(JSON.stringify(gs.absenceReport(recs, { M1: { ign: 'Merc' } }, '2026-11'))), absenceReport(recs, { M1: { ign: 'Merc' } }, '2026-11'));
});

test('war dates follow Bangkok time, and last war\'s absent list no longer counts', () => {
  // Sunday 27 Dec 2026 13:00 in New York is already Monday 01:00 in Bangkok: WoC is over, the next one is 3 Jan.
  const nyAfternoon = new Date('2026-12-27T18:00:00Z');
  assert.equal(isoDate(nextWar('woc', nyAfternoon)), '2027-01-03');
  assert.equal(isoDate(nextWar('woe', nyAfternoon)), '2026-12-31');
  const thu = new Date('2026-12-17T03:00:00Z'); // Thursday 10:00 in Bangkok: today's WoE
  assert.equal(isoDate(nextWar('woe', thu)), '2026-12-17');
  assert.deepEqual(currentAbsent({ absent: ['115'], absentFor: '2026-12-17' }, 'woe', thu), ['115']);
  assert.deepEqual(currentAbsent({ absent: ['115'], absentFor: '2026-12-10' }, 'woe', thu), []); // kept from last week
  assert.deepEqual(currentAbsent({ absent: ['115'] }, 'woe', thu), []); // saved before lists had a date
  assert.deepEqual(currentAbsent(undefined, 'woe', thu), []);
});

test('LEAVE BOT summaries are read by member number', () => {
  const code = readFileSync(new URL('../tools/absence-report/Code.js', import.meta.url), 'utf8');
  const { parseLeave } = vm.runInNewContext(`${code}; ({ parseLeave })`);
  const woe = parseLeave('📋 สรุปการลา WOE / WOE Leave Summary', '**WOE** – วันพฤหัสที่ 10 ธ.ค. / Thu 10 Dec\nลาทั้งหมด / Total on leave: **7 คน** / people\n\n'
    + '1. `013` PENTOR – **ป่วย**\n2. `032` ꜰ0rfuηѳѳ – ꜰ0rfuηѳѳ ลาwoe10/12/2026\n3. `119` RealPITCHA★ (Riane) – working late\n4. `125` edwpro – i have work in office from 6pm to 2am');
  assert.deepEqual(JSON.parse(JSON.stringify(woe)), { war: 'woe', nos: ['13', '32', '119', '125'],
    names: { 13: 'PENTOR', 32: 'ꜰ0rfuηѳѳ', 119: 'RealPITCHA★ (Riane)', 125: 'edwpro' } });
  assert.equal(parseLeave('📋 สรุปการลา WOC / WOC Leave Summary', '1. `002` Zephiroz – ..').nos[0], '2');
  assert.equal(parseLeave('Some other post', '1. `002` Zephiroz – ..'), null);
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

test('memberMatch: fields combine with AND, ticks in one field with OR, tiers ignored', async () => {
  const { memberMatch } = await import('../public/js/logic.js');
  const F = (o) => ({ classes: [], skills: [], types: [], ...o });
  const m = { jobs: ['Ellinia', 'Saint'], inherit: ['Heal II', 'Bless'], type: 'SUP' };
  assert.ok(memberMatch(F({}), m) && memberMatch(F({}), undefined));
  assert.ok(memberMatch(F({ classes: ['Saint', 'Rogue'] }), m));
  assert.ok(!memberMatch(F({ classes: ['Saint'] }), m, 'Ellinia')); // slot plays Ellinia
  assert.ok(memberMatch(F({ skills: ['Heal'], types: ['SUP'] }), m));
  assert.ok(!memberMatch(F({ skills: ['Heal'], types: ['DPS'] }), m));
  assert.ok(memberMatch(F({ types: [''] }), { jobs: [] }) && !memberMatch(F({ types: ['SUP'] }), undefined));
});

test('absenceReport counts hand-added absences once, with their notes', () => {
  const recs = [{ war: 'woe', date: '2026-12-03', nos: ['5'], manual: { 5: { note: 'also on list' }, 9: { note: 'no show, no message', name: 'Nine', by: 'mint', at: 1 } } },
    { war: 'woe', date: '2026-12-10', nos: [], manual: { 9: { note: 'again' } } }];
  const r = absenceReport(recs, { 5: { ign: 'Five' } }, '2026-12');
  const row = (no) => r.rows.find((x) => x.no === no);
  assert.deepEqual(row('5').woe, ['2026-12-03']); // on the list and added by hand: counted once
  assert.deepEqual(row('9').woe, ['2026-12-03', '2026-12-10']); assert.equal(row('9').name, 'Nine');
  assert.deepEqual(r.hand.map((h) => `${h.date} #${h.no} ${h.note}`), ['2026-12-03 #5 also on list', '2026-12-03 #9 no show, no message', '2026-12-10 #9 again']);
});
