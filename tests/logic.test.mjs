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

test('stats file names give the war and date; the CSV is keyed by player name, columns come from its header', async () => {
  const { statsFileInfo, parseStatsCsv, warDayOf } = await import('../public/js/logic.js');
  assert.deepEqual(statsFileInfo('woe_2026-12-17.csv'), { war: 'woe', date: '2026-12-17' });
  assert.deepEqual(statsFileInfo('C:\\Download\\WOC_2026-12-20 (1).csv'), { war: 'woc', date: '2026-12-20' });
  assert.equal(statsFileInfo('woe_2026-02-30.csv'), null);
  assert.equal(statsFileInfo('stats_2026-12-17.csv'), null);
  // A file dated the morning after belongs to the war the night before.
  assert.equal(warDayOf('woc', '2026-12-14'), '2026-12-13'); assert.equal(warDayOf('woc', '2026-12-13'), '2026-12-13');
  assert.equal(warDayOf('woe', '2026-12-17'), '2026-12-17'); assert.equal(warDayOf('woe', '2026-12-18'), '2026-12-17');
  const woe = '\uFEFFRank,Player name,Kill,Assist,Death,Resurrect,Expel,Damage\r\n1,F.TOTTI,216,351,12,1,0,4940505567\r\n'
    + '2,"Ms.Nyx ♡, x",30,280,25,1,0,562572060\r\n3,F.TOTTI,1,1,1,1,1,1\r\n\r\n';
  const r = parseStatsCsv(woe);
  assert.deepEqual(r.missing, []); assert.deepEqual(r.dupes, ['F.TOTTI']);
  assert.deepEqual(r.cols.map((c) => c.label), ['Kill', 'Assist', 'Death', 'Resurrect', 'Expel', 'Damage']);
  assert.deepEqual(r.rows[0], { rank: 1, name: 'F.TOTTI', v: { kill: 216, assist: 351, death: 12, resurrect: 1, expel: 0, damage: 4940505567 } });
  assert.equal(r.rows[1].name, 'Ms.Nyx ♡, x'); assert.equal(r.rows.length, 2);
  const woc = parseStatsCsv('Rank,Player name,Kill,Death,Shards acquired,Capture time,Healing,Resurrect,Emperium Dmg\n28,OoKabukioO,9,,0,37,17992338,2,0\n');
  assert.deepEqual(woc.cols.map((c) => c.key), ['kill', 'death', 'shardsacquired', 'capturetime', 'healing', 'resurrect', 'emperiumdmg']);
  assert.deepEqual(woc.rows[0], { rank: 28, name: 'OoKabukioO', v: { kill: 9, death: null, shardsacquired: 0, capturetime: 37, healing: 17992338, resurrect: 2, emperiumdmg: 0 } });
  assert.deepEqual(parseStatsCsv('Rank,Kill\n1,2').missing, ['Player name']);
});

test('boardJobs reads a war\'s classes from the board only while the board still holds that war', async () => {
  const { boardJobs } = await import('../public/js/logic.js');
  const at = (iso, h = 12) => new Date(`${iso}T${String(h).padStart(2, '0')}:00:00+07:00`).getTime();
  const slots = { '1_1': { no: '1', job: 'Saint' }, '1_2': { no: '2', job: 'Kafra' } };
  const fri = new Date(at('2026-12-18'));
  // Confirmed on war day, still locked the day after: that war's party.
  assert.deepEqual(boardJobs({ slots, done: { t: at('2026-12-17', 18) } }, 'woe', '2026-12-17', fri), { jobs: { 1: 'Saint', 2: 'Kafra' }, from: 'confirmed board' });
  // Confirmed for the previous war: not this one.
  assert.equal(boardJobs({ slots, done: { t: at('2026-12-10', 18) } }, 'woe', '2026-12-17', fri), null);
  // Not confirmed, but posted to Discord that week: the posted party, not later edits.
  const posted = { slots: { '1_1': { no: '9', job: 'Hela' } }, lastPost: { at: at('2026-12-16'), snap: { slots: { '1_1': '1|Oscar' } } } };
  assert.deepEqual(boardJobs(posted, 'woe', '2026-12-17', fri), { jobs: { 1: 'Oscar' }, from: 'image posted to Discord' });
  // A post after the war is for the next one.
  assert.equal(boardJobs({ ...posted, lastPost: { ...posted.lastPost, at: at('2026-12-18') } }, 'woe', '2026-12-17', fri), null);
  // The coming war: the board as it stands.
  assert.deepEqual(boardJobs({ slots }, 'woe', '2026-12-24', fri).from, 'party board');
  assert.equal(boardJobs(null, 'woe', '2026-12-17', fri), null);
});

test('absenceReport drops members removed by hand and logs the removal', () => {
  const recs = [{ war: 'woc', date: '2026-12-06', nos: ['5', '6'], names: { 6: 'Six' }, removed: { 6: { note: 'joined late', by: 'mint', at: 2 } } }];
  const r = absenceReport(recs, { 5: { ign: 'Five' } }, '2026-12');
  assert.deepEqual(r.rows.map((x) => x.no), ['5']);
  assert.deepEqual(r.hand.map((h) => `${h.kind} #${h.no} ${h.name} ${h.note}`), ['remove #6 Six joined late']);
  const code = readFileSync(new URL('../tools/absence-report/Code.js', import.meta.url), 'utf8');
  const gs = vm.runInNewContext(`${code}; ({ absenceReport })`);
  assert.deepEqual(JSON.parse(JSON.stringify(gs.absenceReport(recs, { 5: { ign: 'Five' } }, '2026-12'))), r);
});

test('absenceReport counts points: 1 from the board list, the chosen points for a hand-added leave', () => {
  const recs = [{ war: 'woe', date: '2026-12-03', nos: ['5'], manual: { 9: { note: 'no message', points: 2 } } },
    { war: 'woe', date: '2026-12-10', nos: [], manual: { 5: { note: 'old entry' }, 9: { note: 'late', points: 1 } } }];
  const r = absenceReport(recs, {}, '2026-12');
  const row = (no) => r.rows.find((x) => x.no === no);
  assert.deepEqual([row('9').pts.woe, row('9').x2, row('5').pts.woe], [3, ['2026-12-03'], 2]);
  assert.deepEqual(r.hand.map((h) => h.points), [2, 1, 1]);
  const code = readFileSync(new URL('../tools/absence-report/Code.js', import.meta.url), 'utf8');
  const gs = vm.runInNewContext(`${code}; ({ absenceReport })`);
  assert.deepEqual(JSON.parse(JSON.stringify(gs.absenceReport(recs, {}, '2026-12'))), r);
});

test('aggregateStats joins players across wars by member number and sums each column', async () => {
  const { aggregateStats } = await import('../public/js/logic.js');
  const woe = { war: 'woe', date: '2026-12-17', cols: [{ key: 'kill', label: 'Kill' }, { key: 'damage', label: 'Damage' }],
    rows: [{ rank: 1, name: 'F.TOTTI', no: '1', job: 'Saint', v: { kill: 216, damage: 100 } }, { rank: 2, name: 'Guest', no: '', job: '', v: { kill: 5, damage: null } }] };
  const woc = { war: 'woc', date: '2026-12-13', cols: [{ key: 'kill', label: 'Kills' }, { key: 'healing', label: 'Healing' }],
    rows: [{ rank: 1, name: 'F.T0TTI', no: '1', job: 'Hela', v: { kill: 272, healing: 50 } }] };
  const a = aggregateStats([woe, woc], { 1: { ign: 'F.TOTTI' } });
  assert.deepEqual(a.wars, { woe: 1, woc: 1 });
  assert.deepEqual(a.cols.map((c) => c.label), ['Kills', 'Healing', 'Damage']); // oldest file first
  const p = a.players.find((x) => x.no === '1');
  assert.equal(p.name, 'F.TOTTI'); assert.equal(p.wars, 2); assert.deepEqual([p.woe, p.woc], [1, 1]);
  assert.deepEqual(p.sum, { kill: 488, healing: 50, damage: 100 }); assert.deepEqual(p.n, { kill: 2, healing: 1, damage: 1 });
  assert.equal(p.main, 'Saint'); // one each: the latest war wins
  assert.deepEqual(p.hist.map((h) => h.date), ['2026-12-13', '2026-12-17']);
  const g = a.players.find((x) => x.id === 'n:Guest'); assert.deepEqual([g.sum, g.n], [{ kill: 5 }, { kill: 1 }]);
});

test('shownCols: WoE Kill/Death/Resurrect/Expel, WoC Kill/Death/Resurrect/Emperium Dmg, all columns for an unknown file', async () => {
  const { shownCols } = await import('../public/js/logic.js');
  const c = (...k) => k.map((key) => ({ key, label: key }));
  assert.deepEqual(shownCols(c('kill', 'assist', 'death', 'resurrect', 'expel', 'damage'), 'woe').map((x) => x.key), ['kill', 'death', 'resurrect', 'expel']);
  assert.deepEqual(shownCols(c('kill', 'death', 'shardsacquired', 'capturetime', 'healing', 'resurrect', 'emperiumdmg'), 'woc').map((x) => x.key), ['kill', 'death', 'resurrect', 'emperiumdmg']);
  assert.deepEqual(shownCols(c('kill', 'death', 'resurrect', 'expel', 'emperiumdmg'), 'all').map((x) => x.key), ['kill', 'death', 'resurrect', 'expel']);
  assert.deepEqual(shownCols(c('score', 'mvp'), 'woe').map((x) => x.key), ['score', 'mvp']);
});

test('mergeShots: overlapping screenshots become one ranked list, a player once, empty cells filled', async () => {
  const { mergeShots } = await import('../public/js/logic.js');
  const cols = ['Kill ↓', 'Death', 'Resurrect'];
  const a = { columns: cols, rows: [
    { name: 'F.TOTTI', no: '1', values: [216, 12, 1] },
    { name: 'Emiko★', no: '7', values: [80, null, 26] }, // Death hidden here
    { name: 'veora', no: '11', values: [66, 12, 19] }, // the viewer's own row, pinned at the bottom
  ] };
  const b = { columns: cols, rows: [
    { name: 'Emiko★', no: '7', values: [80, 11, 26] },
    { name: '★RђiпO★', no: null, values: [70, 6, 2] },
    { name: 'veora', no: '11', values: [66, 12, 19] },
  ] };
  const m = mergeShots([b, a]); // pictures in any order
  assert.deepEqual(m.cols, [{ key: 'kill', label: 'Kill' }, { key: 'death', label: 'Death' }, { key: 'resurrect', label: 'Resurrect' }]);
  assert.deepEqual(m.rows.map((r) => [r.rank, r.name, r.no]), [[1, 'F.TOTTI', '1'], [2, 'Emiko★', '7'], [3, '★RђiпO★', ''], [4, 'veora', '11']]);
  assert.deepEqual(m.rows[1].v, { kill: 80, death: 11, resurrect: 26 });
  assert.equal(m.rows[2].read, '★RђiпO★');
  // Non-members are joined by loose name; a cell no picture shows stays empty.
  const c = mergeShots([{ columns: ['Kill', 'Death'], rows: [{ name: '★Rhino★', values: [7, null] }, { name: 'Rhino', values: [7, null] }] }]);
  assert.equal(c.rows.length, 1); assert.equal(c.rows[0].v.death, null);
});

test('sameName: decorated names match their member, look-alike members do not', async () => {
  const { sameName, foldName } = await import('../public/js/logic.js');
  for (const [read, member] of [['★RђiпO★', 'Rhino'], ['ŚmĭⓁĭnG★', 'Smiling'], ['PENŦOR', 'PENTOR'], ['•Stepp¥•', 'SteppY'], ['‧VoLDemoЯТ☆', 'voLDemorT☆'],
    ['斗母Ms.Nyx♡', 'Ms.Nyx ♡'], ['・VoLDemoЯT☆', 'voLDemorT☆'], ['BABYNARD-•★', 'BABYNARD'], ['༄°°BEE°°࿐', 'BEE'], ['PEN†OR', 'PENTOR'], ['MaPlE', 'MaPIE'], ['๐Tiara๐', '๐Tiara๐']]) {
    assert.ok(sameName(read, member), `${read} = ${member} (${foldName(read)} / ${foldName(member)})`);
  }
  for (const [read, member] of [['DUTCHIE♡', 'DUTCHMILL'], ['DUTCHEZZ', 'DUTCHMILL'], ['nOte', 'NiSha'], ['BEE', 'BOBBY'], ['Tez', 'Suzy'], ['★', 'Rhino']]) {
    assert.ok(!sameName(read, member), `${read} ≠ ${member}`);
  }
});
