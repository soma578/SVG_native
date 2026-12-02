import assert from 'node:assert/strict'
import test from 'node:test'
import { availabilityStatus, tokyoClock } from './availability.js'

test('AED hours use Japan time and distinguish listed hours from unknown hours', () => {
  const clock = tokyoClock(new Date('2026-12-02T02:00:00Z')) // Wednesday 11:00 JST
  assert.deepEqual(clock, { day: 2, minute: 660 })
  const record = { avail: 1, alwaysAvail: false,
    hours: ['00000000', '00000000', '09001700', '00000000', '00000000', '00000000', '00000000'] }
  assert.equal(availabilityStatus(record, clock), 'open')
  assert.equal(availabilityStatus(record, { ...clock, minute: 18 * 60 }), 'closed')
  assert.equal(availabilityStatus({ ...record, hours: [] }, clock), 'unknown')
  assert.equal(availabilityStatus({ ...record, alwaysAvail: true }, clock), 'open')
})
