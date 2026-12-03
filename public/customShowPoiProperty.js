// Safe host-level POI renderer based on svgMapDemo's customShowPoiProperty.
// Metadata is inserted as DOM text; only validated HTTP(S) URLs become links.
// SPDX-License-Identifier: MPL-2.0
(() => {
  const imagePath = /\.(?:gif|jpe?g|png|svg|webp)$/i
  let propertyRequestId = 0

  function appendCell(row, value, header = false) {
    const cell = document.createElement(header ? 'th' : 'td')
    cell.textContent = value == null || value === '' ? '--' : String(value)
    cell.style.wordBreak = 'break-all'
    row.appendChild(cell)
    return cell
  }

  function parseWebUrl(value) {
    const raw = String(value)
    const localImage = /^\/api\/(?:private-sheet-image|drive-image)\?/.test(raw)
    if (!/^https?:\/\//i.test(raw) && !localImage) return null
    try {
      const url = new URL(raw, window.location.origin)
      if (!['http:', 'https:'].includes(url.protocol)) return null
      if (localImage && url.origin !== window.location.origin) return null
      return url
    } catch {
      return null
    }
  }

  function imageSource(url, fieldName) {
    const imageField = /image|photo|写真|画像|カメラ/i.test(fieldName)
    if (!imageField) return imagePath.test(url.pathname) ? url.href : null
    const riverCamera = url.protocol === 'https:' && url.hostname === 'cam.river.go.jp'
      ? url.pathname.match(/^\/cam\/now\/([A-Za-z0-9_-]{1,80})\.jpg$/) : null
    if (riverCamera) return `/api/river-camera-image?id=${encodeURIComponent(riverCamera[1])}`
    if (url.origin === window.location.origin &&
        ['/api/private-sheet-image', '/api/drive-image'].includes(url.pathname)) return url.href
    if (url.hostname === 'drive.google.com' && url.protocol === 'https:') {
      const id = url.pathname.match(/^\/file\/d\/([A-Za-z0-9_-]+)(?:\/|$)/)?.[1]
        || (url.pathname === '/open' ? url.searchParams.get('id') : null)
      if (!id || !/^[A-Za-z0-9_-]+$/.test(id)) return null
      const preview = new URL('/api/drive-image', window.location.origin)
      preview.searchParams.set('id', id)
      const resourceKey = url.searchParams.get('resourcekey')
      if (resourceKey && /^[A-Za-z0-9_-]+$/.test(resourceKey)) preview.searchParams.set('resourcekey', resourceKey)
      return preview.href
    }
    return imagePath.test(url.pathname) ? url.href : null
  }

  function appendValue(cell, value, fieldName = '') {
    const text = value == null || value === '' ? '--' : String(value)
    const url = parseWebUrl(text)
    if (!url) {
      cell.textContent = text
      return
    }

    const source = imageSource(url, fieldName)
    const link = document.createElement('a')
    link.target = '_blank'
    link.rel = 'noopener noreferrer'

    if (source) {
      const image = document.createElement('img')
      image.alt = fieldName || '画像'
      // A property panel is opened by an explicit click; load its image now.
      image.loading = 'eager'
      image.referrerPolicy = 'no-referrer'
      image.style.cssText = 'display:block;max-width:100%;max-height:360px;object-fit:contain;opacity:1'
      image.addEventListener('error', () => {
        image.remove()
        link.textContent = '画像を開く'
      }, { once: true })
      image.src = source.startsWith('http:') ? window.svgMap.getCORSURL(source) : source
      link.href = image.src
      link.setAttribute('aria-label', `${fieldName || '画像'}を開く`)
      link.style.cssText = 'display:inline-block;max-width:100%'
      link.appendChild(image)
    } else {
      link.href = url.href
      link.textContent = /公式|official/i.test(fieldName) ? '公式ページを開く' : 'リンクを開く'
    }
    cell.appendChild(link)
  }

  function appendRow(table, name, value) {
    const row = document.createElement('tr')
    appendCell(row, name)
    const valueCell = document.createElement('td')
    valueCell.style.wordBreak = 'break-all'
    appendValue(valueCell, value, name)
    row.appendChild(valueCell)
    table.appendChild(row)
  }

  function isOkayamaLayer(layerName) {
    if (!layerName) return false
    try {
      const layer = window.svgMap.getRootLayersProps()
        .find((item) => item.title === layerName)
      return Boolean(layer && window.svgMap.getLayer(layer.id)
        ?.getAttribute('class')?.split(/\s+/).includes('岡山大学'))
    } catch { return false }
  }

  function aedNaviImageUrls(raw) {
    return String(raw || '').split(',')
      .filter((name) => /^(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.(?:jpe?g|png|webp)$/i.test(name))
      .map((name) => `https://aed-navi.jp/files/share/${name.split('/').map(encodeURIComponent).join('/')}`)
  }

  async function fillAedNaviDetails(table, target) {
    let feature = {}
    try { feature = JSON.parse(target.getAttribute('data-feature') || '{}') } catch { /* SVGMap POI copies may omit this attribute. */ }
    const metadata = window.svgMap.parseEscapedCsvLine(target.getAttribute('content') || '')
    const contentId = metadata[0]
    const rawId = feature?.properties?.aedId || feature?.id || contentId
    const id = Number(String(rawId).replace(/^aed-navi-/, ''))
    const coordinate = (value, fallback) => {
      if (fallback != null && fallback !== '' && Number.isFinite(Number(fallback))) return Number(fallback)
      if (!value) return NaN
      const parts = String(value).split(',').map(Number)
      return parts.length > 0 && parts.every(Number.isFinite)
        ? parts.reduce((sum, part) => sum + part, 0) / parts.length : NaN
    }
    const lat = coordinate(target.getAttribute('lat'), feature?.lat)
    const lng = coordinate(target.getAttribute('lng'), feature?.lon)
    if (!Number.isSafeInteger(id) || id < 1 || !Number.isFinite(lat) || !Number.isFinite(lng)) return
    const status = document.createElement('tr')
    appendCell(status, '詳細')
    appendCell(status, '公式情報を取得しています')
    table.appendChild(status)
    try {
      const query = new URLSearchParams({ id: String(id), lat: String(lat), lng: String(lng) })
      const response = await fetch(`/api/aed-navi-detail?${query}`, { cache: 'no-store' })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const { record } = await response.json()
      if (!record || Number(record.id) !== id) throw new Error('AED detail mismatch')
      const heading = table.rows[0]
      const layerRow = [...table.rows].find((row) => row.cells?.[0]?.textContent === 'title/Layer')
      table.replaceChildren(heading, ...(layerRow ? [layerRow] : []))
      const photos = aedNaviImageUrls(record.imagelist)
      if (photos.length) photos.forEach((url, index) => appendRow(table, `設置画像${index + 1}`, url))
      else appendRow(table, '設置画像', '公式データに登録写真はありません')
      for (const [label, key] of [
        ['設置場所名', 'place_name'], ['設置場所住所', 'place_address'],
        ['設置場所詳細', 'place_notes'], ['設置場所区分', 'place_type_name'],
        ['情報源', 'source_name'], ['備考', 'notes'],
        ['設置管理者の確認', 'confirm_name'], ['使用の了承', 'avail_name'],
        ['AEDの利用補足', 'avail_info'], ['24時間利用可', 'always_avail_name'],
        ['利用時間の補足', 'avail_notes'],
      ]) appendRow(table, label, record[key] || '-')
      appendRow(table, '掲載時間の目安', {
        open: '通常の掲載時間内', closed: '通常の掲載時間外', unknown: '時間情報なし',
      }[metadata[2]] || '時間情報なし')
      if (Number(record.always_avail) !== 1) {
        for (const [label, key] of [
          ['月曜日', 'monday'], ['火曜日', 'tueday'], ['水曜日', 'wedday'], ['木曜日', 'thursday'],
          ['金曜日', 'friday'], ['土曜日', 'satday'], ['日曜日', 'sunday'], ['祝日', 'holiday'],
        ]) {
          const from = record[`${key}_avail_from`]
          const to = record[`${key}_avail_to`]
          appendRow(table, label, from === '00:00' && to === '00:00'
            ? '不明または補足参照' : `${from || '-'}～${to || '-'}`)
        }
      }
      appendRow(table, '情報更新日時', record.updated_at || '-')
      appendRow(table, '出典', 'AED N@VI')
      appendRow(table, '出典公式ページ', 'https://aed-navi.jp/map')
    } catch (error) {
      status.cells[1].textContent = '公式詳細を取得できませんでした。公式地図をご確認ください。'
      console.warn('[aed-navi] property detail unavailable', error)
    }
  }

  function customShowPoiProperty(target) {
    const table = document.createElement('table')
    table.style.cssText = 'table-layout:fixed;width:100%;border:solid orange;border-collapse:collapse;font-size:12px'
    table.setAttribute('border', '1')

    const heading = document.createElement('tr')
    const nameHeading = appendCell(heading, 'name', true)
    nameHeading.style.width = '25%'
    appendCell(heading, 'value', true)
    table.appendChild(heading)

    const content = target.getAttribute('content')
    if (content != null) {
      const metadata = window.svgMap.parseEscapedCsvLine(content)
      const schema = target.ownerDocument.documentElement.getAttribute('property')?.split(',') || []
      const title = target.getAttribute('data-title')
      const layerName = target.getAttribute('data-layername')
      if (title || layerName) appendRow(table, 'title/Layer', isOkayamaLayer(layerName) || title === layerName
        ? layerName : [title, layerName].filter(Boolean).join('/'))
      metadata.forEach((value, index) => {
        const field = schema[index] || String(index)
        if ((title?.startsWith('AED N@VI 設置情報') || layerName?.startsWith('AED N@VI 設置情報'))
          && /^設置画像\d+$/.test(field) && (!value || value === '-')) return
        appendRow(table, field, value)
      })
    } else {
      for (const attribute of target.attributes) appendRow(table, attribute.name, attribute.value)
    }

    const hyperlink = window.svgMap.getHyperLink(target)
    if (hyperlink?.href) appendRow(table, 'link', hyperlink.href)
    if (target.hasAttribute('lat')) appendRow(table, 'latitude', target.getAttribute('lat'))
    if (target.hasAttribute('lng')) appendRow(table, 'longitude', target.getAttribute('lng'))

    const requestId = ++propertyRequestId
    if (target.getAttribute('data-title') === 'AED N@VI 設置情報（全国）'
      || target.getAttribute('data-layername') === 'AED N@VI 設置情報（全国）') {
      // SVGMap removes temporary POI attributes after this callback returns.
      // Start the fetch now, then open the completed table only for the latest click.
      void fillAedNaviDetails(table, target).then(() => {
        if (requestId === propertyRequestId) window.svgMap.showModal(table, 400, 600)
      })
      return
    }
    window.svgMap.showModal(table, 400, 600)
  }

  // Imported by svgmap-bootstrap after svgMap exists and before initLoad().
  window.svgMap.setShowPoiProperty(customShowPoiProperty)
})()
