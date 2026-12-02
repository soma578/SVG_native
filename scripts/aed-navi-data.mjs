export function parseTile(tsv) {
  return tsv.split(/\r?\n/).flatMap((line) => {
    if (!line.trim()) return []
    const fields = line.split('\t')
    const id = Number(fields[0])
    const lat = Number(fields[3])
    const lng = Number(fields[4])
    if (fields.length < 18 || !Number.isSafeInteger(id) || id < 1 || !Number.isFinite(lat) || !Number.isFinite(lng)) return []
    return [{ id, lat, lng, confirm: Number(fields[5]), diversion: Number(fields[6]), avail: Number(fields[7]),
      alwaysAvail: fields[8] === '1', hours: fields.slice(9, 17).map((value) => /^\d{8}$/.test(value) ? value : '00000000') }]
  })
}
