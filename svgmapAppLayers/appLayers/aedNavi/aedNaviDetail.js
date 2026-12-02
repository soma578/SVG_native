const SOURCE_URL = 'https://aed-navi.jp/map'

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g,
  (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character]))

export const publicImageUrls = (raw) => String(raw || '').split(',')
  .filter((name) => /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(name))
  .map((name) => `https://aed-navi.jp/files/share/${name.split('/').map(encodeURIComponent).join('/')}`)

export async function renderAedDetail(feature) {
  const id = Number(feature?.properties?.aedId || String(feature?.id || '').replace(/^aed-navi-/, ''))
  let detail = null
  if (Number.isSafeInteger(id) && id > 0) {
    const query = new URLSearchParams({ id: String(id), lat: String(feature.lat), lng: String(feature.lon) })
    try {
      const response = await fetch(`/api/aed-navi-detail?${query}`, { cache: 'no-store' })
      if (response.ok) detail = (await response.json()).record
    } catch (error) { console.warn('[aed-navi] detail unavailable', error) }
  }
  const fields = [
    ['設置場所名', detail?.place_name || feature.title || `AED N@VI #${id}`],
    ['設置場所住所', detail?.place_address || '-'],
    ['設置場所詳細', detail?.place_notes || '-'],
    ['設置場所区分', detail?.place_type_name || '-'],
    ['情報源', detail?.source_name || '-'],
    ['備考', detail?.notes || '-'],
    ['設置管理者の確認', detail?.confirm_name || '-'],
    ['使用の了承', detail?.avail_name || '-'],
    ['AEDの利用補足', detail?.avail_info || '-'],
    ['24時間利用可', detail?.always_avail_name || '-'],
    ['利用時間の補足', detail?.avail_notes || '-'],
  ]
  if (detail && Number(detail.always_avail) !== 1) {
    for (const [label, key] of [
      ['月曜日', 'monday'], ['火曜日', 'tueday'], ['水曜日', 'wedday'], ['木曜日', 'thursday'],
      ['金曜日', 'friday'], ['土曜日', 'satday'], ['日曜日', 'sunday'], ['祝日', 'holiday'],
    ]) {
      const from = detail[`${key}_avail_from`]
      const to = detail[`${key}_avail_to`]
      fields.push([label, from === '00:00' && to === '00:00' ? '不明または補足参照' : `${from || '-'}～${to || '-'}`])
    }
  }
  fields.push(['情報更新日時', detail?.updated_at || '-'], ['出典', 'AED N@VI'])
  const rows = fields.map(([name, value]) =>
    `<div class="svg3-property-row"><dt>${escapeHtml(name)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')
  const photos = publicImageUrls(detail?.imagelist).map((url, index) =>
    `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(url)}" alt="設置画像${index + 1}" loading="lazy" style="max-width:100%;max-height:260px;object-fit:contain"></a>`).join('')
  return `<article class="svg3-property svg3-property-webcam-compact"><header class="svg3-property-header"><h2 class="svg3-property-title">${escapeHtml(detail?.place_name || feature.title || `AED N@VI #${id}`)}</h2></header><div class="svg3-property-body">${photos || '公式データに登録写真はありません'}</div><dl class="svg3-property-body">${rows}</dl><div class="svg3-property-actions svg3-property-actions-padded"><a class="svg3-property-link" href="${SOURCE_URL}" target="_blank" rel="noopener noreferrer">公式地図を開く</a></div></article>`
}
