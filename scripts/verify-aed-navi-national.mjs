import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'

const root = path.resolve('svgmapAppLayers/appLayers/aedNavi/data/qtct')
const summary = JSON.parse(fs.readFileSync(path.join(root, 'summary.json')))
const detail = JSON.parse(fs.readFileSync(path.join(root, 'detail-index.json')))
const density = JSON.parse(fs.readFileSync(path.join(root, 'density-points.json')))
assert.equal(summary.layerId, 'aedNavi')
assert.equal(detail.layerId, 'aedNavi')
assert.equal(summary.total, detail.total)
assert.ok(detail.total > 10000)
assert.equal(density.count, detail.total)

const ids = new Set()
for (const [name, index, maxRecords] of [['summary', summary, 2000], ['detail', detail, 350]]) {
  let count = 0
  for (const shard of index.shards) {
    const file = path.join(root, shard.url)
    const size = fs.statSync(file).size
    assert.ok(size <= 400 * 1024, `${name} shard too large: ${shard.url} (${size})`)
    assert.ok(shard.count <= maxRecords, `${name} shard has too many records: ${shard.url}`)
    const document = JSON.parse(fs.readFileSync(file))
    assert.equal(document.layerId, 'aedNavi')
    let found = 0
    const visit = (node) => {
      for (const record of node.records || []) {
        found++
        assert.ok(Number.isFinite(record.lat) && Number.isFinite(record.lon))
        if (name === 'detail') {
          assert.ok(!ids.has(record.id), `duplicate AED ${record.id}`)
          ids.add(record.id)
        }
      }
      for (const child of node.children || []) visit(child)
    }
    visit(document.tree)
    if (name === 'detail') assert.equal(found, shard.count, `shard count mismatch: ${shard.url}`)
    else assert.equal(document.total, shard.count, `summary count mismatch: ${shard.url}`)
    count += shard.count
  }
  assert.equal(count, index.total, `${name} total mismatch`)
}
assert.equal(ids.size, detail.total)
console.log(`[aed-navi-national] verified ${detail.total} unique AEDs; ${summary.shards.length} summary and ${detail.shards.length} detail shards`)
