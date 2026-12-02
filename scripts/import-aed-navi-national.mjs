import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseTile } from './aed-navi-data.mjs'
import {
  JAPAN_BOUNDS, makeQtctDensityGrid, makeQtctDocument,
} from '../svgmapAppLayers/appLayers/svg3-bosai/representative-pins/qtctBuilder.mjs'
import { encodeDensityPointDocument } from '../svgmapAppLayers/appLayers/svg3-bosai/representative-pins/densityPointFormat.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = path.join(root, 'svgmapAppLayers/appLayers/aedNavi/data/qtct')
const DISTRICTS = path.join(root, 'map/data/district-indexes')
const LAYER_ID = 'aedNavi'
const LABEL = 'AED N@VI 設置情報（全国）'
const SUMMARY_DEPTH = 3
const DETAIL_DEPTH = 5
const MAX_SUMMARY_RECORDS = 2000
const MAX_DETAIL_RECORDS = 350

function candidatesFromDistricts() {
  const meshes = new Set()
  for (const region of fs.readdirSync(DISTRICTS)) {
    const file = path.join(DISTRICTS, region, 'district-index.json')
    if (!fs.existsSync(file)) continue
    const { districts = [] } = JSON.parse(fs.readFileSync(file, 'utf8'))
    for (const { lat, lon } of districts) {
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue
      meshes.add(`${String(Math.floor(lat * 1.5)).padStart(2, '0')}${String(Math.floor(lon - 100)).padStart(2, '0')}`)
    }
  }
  return [...meshes].sort()
}

async function fetchMeshes(meshes, version) {
  const records = new Map()
  let cursor = 0
  let notFound = 0
  const worker = async () => {
    while (cursor < meshes.length) {
      const mesh = meshes[cursor++]
      const response = await fetch(`https://cdn.aed-navi.jp/data/map/open/${mesh}?v=${version}`, {
        cache: 'no-store', signal: AbortSignal.timeout(20000), headers: { 'Accept-Encoding': 'gzip' },
      })
      if (response.status === 404) { notFound++; continue }
      if (!response.ok) throw new Error(`AED N@VI mesh ${mesh}: HTTP ${response.status}`)
      for (const record of parseTile(await response.text())) {
        if (record.lng < JAPAN_BOUNDS.minLon || record.lng > JAPAN_BOUNDS.maxLon
          || record.lat < JAPAN_BOUNDS.minLat || record.lat > JAPAN_BOUNDS.maxLat) continue
        records.set(record.id, record)
      }
    }
  }
  await Promise.all(Array.from({ length: 3 }, worker))
  return { records: [...records.values()], notFound }
}

function shardPath(record, depth) {
  const side = 2 ** depth
  const x = Math.min(side - 1, Math.max(0, Math.floor((record.lon - JAPAN_BOUNDS.minLon) / (JAPAN_BOUNDS.maxLon - JAPAN_BOUNDS.minLon) * side)))
  const y = Math.min(side - 1, Math.max(0, Math.floor((record.lat - JAPAN_BOUNDS.minLat) / (JAPAN_BOUNDS.maxLat - JAPAN_BOUNDS.minLat) * side)))
  let id = ''
  for (let bit = depth - 1; bit >= 0; bit--) id += String(((x >> bit) & 1) + 2 * ((y >> bit) & 1))
  const width = (JAPAN_BOUNDS.maxLon - JAPAN_BOUNDS.minLon) / side
  const height = (JAPAN_BOUNDS.maxLat - JAPAN_BOUNDS.minLat) / side
  return { id, bounds: {
    minLon: JAPAN_BOUNDS.minLon + x * width, maxLon: JAPAN_BOUNDS.minLon + (x + 1) * width,
    minLat: JAPAN_BOUNDS.minLat + y * height, maxLat: JAPAN_BOUNDS.minLat + (y + 1) * height,
  } }
}

function writeJson(filename, value) {
  fs.mkdirSync(path.dirname(filename), { recursive: true })
  fs.writeFileSync(filename, `${JSON.stringify(value)}\n`)
}

function readExistingRecords() {
  const index = JSON.parse(fs.readFileSync(path.join(output, 'detail-index.json'), 'utf8'))
  const records = []
  const visit = (node) => {
    records.push(...(node.records || []))
    for (const child of node.children || []) visit(child)
  }
  for (const shard of index.shards || []) {
    const document = JSON.parse(fs.readFileSync(path.join(output, shard.url), 'utf8'))
    visit(document.tree)
  }
  if (records.length !== index.total) throw new Error('Existing national QTCT records are incomplete')
  for (const record of records) record.status = 'listed'
  return { records, version: index.mapVersion, retrievedAt: index.retrievedAt }
}

function buildIndex(records, depth, folder, version, retrievedAt, summary) {
  const groups = new Map()
  for (const record of records) {
    const { id, bounds } = shardPath(record, depth)
    if (!groups.has(id)) groups.set(id, { bounds, records: [] })
    groups.get(id).records.push(record)
  }
  const finalGroups = new Map()
  const maxRecords = summary ? MAX_SUMMARY_RECORDS : MAX_DETAIL_RECORDS
  const addGroup = (id, group, level) => {
    if (group.records.length <= maxRecords || level >= 12) {
      finalGroups.set(id, { ...group, depth: level })
      return
    }
    const children = new Map()
    for (const record of group.records) {
      const child = shardPath(record, level + 1)
      if (!children.has(child.id)) children.set(child.id, { bounds: child.bounds, records: [] })
      children.get(child.id).records.push(record)
    }
    for (const [childId, child] of children) addGroup(childId, child, level + 1)
  }
  for (const [id, group] of groups) addGroup(id, group, depth)
  const shards = [...finalGroups.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, group]) => {
    const document = makeQtctDocument({
      layerId: LAYER_ID, regionId: 'all', label: LABEL, records: group.records,
      summary, bounds: group.bounds, rootDepth: group.depth,
    })
    const url = `${folder}/${id}.json`
    writeJson(path.join(output, url), document)
    return { id, url, bounds: group.bounds, count: group.records.length,
      depth: group.depth, representative: document.tree.representative }
  })
  const activeFiles = new Set(shards.map((shard) => `${shard.id}.json`))
  for (const file of fs.readdirSync(path.join(output, folder))) {
    if (/^[0-3]+\.json$/.test(file) && !activeFiles.has(file)) fs.unlinkSync(path.join(output, folder, file))
  }
  const first = records[0]
  return {
    schemaVersion: 2, kind: 'qtct-shard-index', layerId: LAYER_ID,
    regionId: 'all', label: LABEL, bounds: JAPAN_BOUNDS, total: records.length,
    shardDepth: depth, mapVersion: String(version), retrievedAt,
    representative: first && { id: first.id, title: first.title, status: 'listed',
      lat: first.lat, lon: first.lon, representative: true, count: records.length },
    ...(summary ? { densityPointsUrl: 'density-points.json', densityGrid: makeQtctDensityGrid(records) } : {}),
    shards,
  }
}

let records, version, retrievedAt, meshes = [], notFound = 0
if (process.argv.includes('--rebuild')) {
  ;({ records, version, retrievedAt } = readExistingRecords())
} else {
  const versionResponse = await fetch(`https://aed-navi.jp/app.json?aed-import=${Date.now()}`, {
    cache: 'no-store', signal: AbortSignal.timeout(10000), headers: { 'Accept-Encoding': 'gzip' },
  })
  if (!versionResponse.ok) throw new Error(`AED N@VI version HTTP ${versionResponse.status}`)
  version = Number((await versionResponse.json()).map_version)
  if (!Number.isFinite(version)) throw new Error('AED N@VI map version missing')
  meshes = candidatesFromDistricts()
  const result = await fetchMeshes(meshes, version)
  notFound = result.notFound
  if (result.records.length < 10000) throw new Error(`Only ${result.records.length} national AED records; keeping previous files`)
  records = result.records.map((record) => ({
    id: `aed-navi-${record.id}`, title: `AED N@VI #${record.id}`, layerId: LAYER_ID,
    kind: 'poi', status: 'listed', lat: record.lat, lon: record.lng,
    address: '', area: '', operator: '', summary: '', description: '',
    provider: 'AED N@VI', pageUrl: 'https://aed-navi.jp/map',
    properties: { aedId: record.id, hours: record.hours, alwaysAvail: record.alwaysAvail, avail: record.avail },
  }))
  retrievedAt = new Date().toISOString()
}
records.sort((a, b) => a.id.localeCompare(b.id))
const summaryIndex = buildIndex(records, SUMMARY_DEPTH, 'summary', version, retrievedAt, true)
const detailIndex = buildIndex(records, DETAIL_DEPTH, 'detail', version, retrievedAt, false)
const densityPoints = encodeDensityPointDocument({
  layerId: LAYER_ID, records, bounds: JAPAN_BOUNDS,
  encodeBase64: (bytes) => Buffer.from(bytes).toString('base64'),
})
writeJson(path.join(output, 'density-points.json'), densityPoints)
writeJson(path.join(output, 'summary.json'), summaryIndex)
writeJson(path.join(output, 'detail-index.json'), detailIndex)
console.log(`[aed-navi-national] ${records.length} records, ${meshes.length} meshes (${notFound} empty), ${summaryIndex.shards.length} summary shards, ${detailIndex.shards.length} detail shards; version ${version}`)
