'use strict';

// Run with node --test rush/test.cjs. No network or browser required.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { create, parse, shift } = require('./engine.js');

const monthly = require('../outputs/model.json').forecast;
const csv = fs.readFileSync(path.join(__dirname, 'schedule.csv'), 'utf8');
const schedule = parse(csv);
const model = create(monthly, schedule);
const base = { demand: 0, gates: 26, rate: 140, share: 90 };
const run = (change = {}, date = '2026-12-18') => model.run(date, { ...base, ...change });
const sum = (rows, key) => rows.reduce((acc, row) => acc + row[key], 0);
function near(x, y, eps = 1e-6) {
  assert.ok(Math.abs(x - y) <= eps, `Expected ${x} to be within ${eps} of ${y}`);
}

test('the two-week timetable retains all 6,032 scheduled departures and empty intervals', () => {
  const dates = Object.keys(schedule).sort();
  assert.equal(dates.length, 14);
  assert.equal(dates[0], '2026-12-14');
  assert.equal(dates.at(-1), '2026-12-27');
  const slots = dates.flatMap(date => {
    assert.equal(schedule[date].length, 96);
    return schedule[date];
  });
  assert.ok(slots.some(([d, i]) => d === 0 && i === 0));
  assert.equal(slots.reduce((n, [d, i]) => n + d + i, 0), 6032);
  assert.deepEqual(schedule[dates[0]][0], [0, 1]);
  assert.deepEqual(schedule[dates.at(-1)][95], [1, 1]);
});

test('reject duplicate bins, missing intervals, invalid counts and malformed local dates', () => {
  const [header, first, ...rest] = csv.trim().split(/\r?\n/);
  const corrupt = row => [header, row, ...rest].join('\n');
  assert.throws(() => parse([header, first, first, ...rest].join('\n')));
  assert.throws(() => parse([header, ...rest].join('\n')));
  assert.throws(() => parse(corrupt('2026-12-14,00:00,-1,1')));
  assert.throws(() => parse(corrupt('2026-12-14,00:00,0,-1')));
  assert.throws(() => parse(corrupt('2026-12-14,00:00,1.5,1')));
  assert.throws(() => parse(corrupt('2026-12-14,00:00,,1')));
  assert.throws(() => parse(corrupt('2026-12-14,00:01,0,1')));
  assert.throws(() => parse(corrupt('2026-12-14,24:00,0,1')));
  assert.throws(() => parse(header));
  assert.throws(() => parse(csv.replace('international', 'other')));
  // Replace the entire date to avoid triggering the incomplete-day check.
  assert.throws(() => parse(csv.replaceAll('2026-12-14', '2026-02-30')));
});

test('imports accept one complete day in any row order, with Windows line endings', () => {
  const [header, ...rows] = csv.trim().split(/\r?\n/);
  const firstDay = rows.slice(0, 96).reverse();
  const data = parse('\uFEFF' + [header, ...firstDay].join('\r\n') + '\r\n');
  assert.deepEqual(Object.keys(data), ['2026-12-14']);
  assert.deepEqual(data['2026-12-14'], schedule['2026-12-14']);
  const allZero = firstDay.map(row => row.split(',').slice(0, 2).join(',') + ',0,0');
  assert.throws(() => parse([header, ...allZero].join('\n')));
});

test('local calendar rolls across midnight, the new year and February', () => {
  assert.equal(shift('2026-12-31', 1), '2027-01-01');
  assert.equal(shift('2027-01-01', -1), '2026-12-31');
  assert.equal(shift('2027-02-28', 1), '2027-03-01');
  assert.equal(shift('2028-02-28', 1), '2028-02-29');
  assert.equal(model.min, '2026-11-01');
  assert.equal(model.max, '2027-12-31');
  assert.throws(() => model.run('2026-10-31'));
  assert.throws(() => model.run('2028-01-01'));
  assert.equal(model.day('2026-12-13').kind, 'weekday');
  assert.equal(model.day('2026-12-14').kind, 'snapshot');
  assert.equal(model.day('2026-12-27').kind, 'snapshot');
  assert.equal(model.day('2026-12-28').kind, 'weekday');
});

test('daily passenger allocations reconcile to both segments in all 14 months', () => {
  assert.equal(monthly.length, 14);
  for (const m of monthly) {
    const [year, month] = m.month.split('-').map(Number);
    const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const actual = Array.from({ length: days }, (_, i) =>
      model.day(`${m.month}-${String(i + 1).padStart(2, '0')}`));
    for (const d of actual) {
      assert.ok(d.domestic > 0 && d.international > 0);
      near(d.total, d.domestic + d.international);
    }
    for (const key of ['domestic', 'international', 'total']) {
      near(sum(actual, key), m[key]);
    }
  }
});

test('96 connected queue intervals conserve passengers, including on boundary dates', () => {
  for (const date of ['2026-11-01', '2026-12-13', '2026-12-14', '2026-12-27',
                      '2026-12-31', '2027-01-01', '2027-12-31']) {
    const result = run({}, date);
    assert.equal(result.capacity, base.gates * base.rate);
    assert.equal(result.slots.length, 96);
    assert.ok(Number.isInteger(result.peak) && result.peak >= 0 && result.peak < 96);
    near(result.slots[result.peak].entries, Math.max(...result.slots.map(s => s.entries)));
    near(result.maxWait, Math.max(60 * result.carry / result.capacity,
                                  ...result.slots.map(s => s.wait)));
    near(sum(result.slots, 'entries'), result.entries);
    near(result.entries + result.carry, result.served + result.closing);
    near(sum(result.slots, 'served'), result.served);
    near(result.hours.reduce((a, b) => a + b, 0), result.entries);
    for (const [i, s] of result.slots.entries()) {
      for (const k of ['entries', 'served', 'queue', 'wait']) {
        assert.ok(Number.isFinite(s[k]) && s[k] >= 0, `${date} interval ${i} invalid ${k}`);
      }
      assert.ok(s.served <= result.capacity / 4 + 1e-6);
      near(s.initial, i ? result.slots[i - 1].queue : result.carry);
      near(s.queue + s.served, s.initial + s.entries);
      near(s.wait, s.queue * 60 / result.capacity);
      near(s.entries, s.domestic + s.international);
    }
  }
});

test('a midnight flight shifts its passengers to the previous local date exactly once', () => {
  const date = '2027-01-01', previous = '2026-12-31';
  const scheduleAt = bin => create(monthly, schedule, {
    [date]: Array.from({ length: 96 }, (_, i) => i === bin ? [10, 3] : [0, 0])
  });
  const atMidnight = scheduleAt(0);
  const atNoon = scheduleAt(48);
  const before = atMidnight.run(previous, { share: 100 });
  const after = atMidnight.run(date, { share: 100 });
  const shifted = before.entries - atNoon.run(previous, { share: 100 }).entries;
  assert.equal(after.kind, 'imported');
  near(shifted, after.departures, 0.5);
  near(atNoon.run(date, { share: 100 }).entries - after.entries, shifted);
  assert.deepEqual(atMidnight.day(date), atNoon.day(date));
  assert.throws(() => create(monthly, schedule, { '2028-01-01': schedule['2026-12-20'] }));
});

test('the staffing recommendation is the smallest whole gate count meeting the ten-minute target', () => {
  for (const demand of [-10, 0, 10]) {
    const { gatesNeeded } = run({ demand });
    assert.ok(Number.isInteger(gatesNeeded) && gatesNeeded > 1);
    assert.ok(run({ gates: gatesNeeded, demand }).maxWait <= 10 + 1e-8);
    assert.ok(run({ gates: gatesNeeded - 1, demand }).maxWait > 10);
  }
});

test('queues roll forward from a warm-up day and do not drop unserved demand at midnight', () => {
  const overloaded = run({ gates: 5 });
  assert.ok(overloaded.overload && overloaded.carry > 0);
  const previous = run({ gates: 5 }, '2026-12-17');
  const warmup = previous.slots.reduce((q, s) =>
    Math.max(0, q + s.entries - previous.capacity / 4), 0);
  near(overloaded.carry, warmup);
  near(overloaded.carry + overloaded.entries - overloaded.served, overloaded.closing);
  const empty = run({ share: 0 });
  assert.equal(empty.entries + empty.carry + empty.served + empty.maxWait, 0);
});

test('additional gates reduce queues without changing the incoming traffic', () => {
  const low = run({ gates: 18 });
  const high = run({ gates: 38 });
  assert.equal(low.capacity, 18 * base.rate);
  assert.equal(high.capacity, 38 * base.rate);
  assert.deepEqual(low.slots.map(s => s.entries), high.slots.map(s => s.entries));
  assert.ok(low.maxWait > high.maxWait);
  assert.ok(low.slots.every((s, i) => s.queue >= high.slots[i].queue));
  assert.ok(run({ rate: 110 }).maxWait > run({ rate: 180 }).maxWait);
});

test('demand and terminal share change the right volumes without mutating the base case', () => {
  const initial = run();
  const busy = run({ demand: 10 });
  const quiet = run({ demand: -10 });
  const partial = run({ share: 75 });
  near(busy.total, initial.total * 1.10, 1);
  near(quiet.total, initial.total * 0.90, 1);
  assert.ok(busy.maxWait > quiet.maxWait);
  assert.ok(busy.gatesNeeded >= quiet.gatesNeeded);
  assert.equal(partial.total, initial.total);
  near(partial.entries, initial.entries * 75 / base.share);
  near(busy.entries, initial.entries * 1.10);
  near(quiet.entries, initial.entries * 0.90);
  assert.deepEqual(run(), initial);
});

test('impossible simulation settings are rejected', () => {
  for (const settings of [{ gates: 0 }, { gates: 2.5 }, { demand: -100 }, { rate: 0 },
                          { rate: NaN }, { share: -1 }, { share: 101 }]) {
    assert.throws(() => run(settings));
  }
});
