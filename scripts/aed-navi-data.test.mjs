import assert from 'node:assert/strict'
import test from 'node:test'
import { parseTile } from './aed-navi-data.mjs'

test('AED tile parser rejects malformed rows and keeps the published hours', () => {
  const valid = ['123', '6', '10', '34.65', '133.90', '1', '1', '1', '0', '09001700',
    '00000000', '00000000', '00000000', '00000000', '00000000', '00000000', '00000000', '1', '5133', '513365', '51336549'].join('\t')
  const result = parseTile(`${valid}\ninvalid\trow`)
  assert.equal(result.length, 1)
  assert.deepEqual([result[0].id, result[0].lat, result[0].lng, result[0].hours[0]], [123, 34.65, 133.9, '09001700'])
})
