import { test, expect } from '@playwright/test'

const title = 'AED N@VI 設置情報（全国）'

async function layerFrame(page) {
  await expect.poll(() => page.frames().some((frame) => frame.url().includes('/aedNavi/aedNavi.html'))).toBe(true)
  return page.frames().find((frame) => frame.url().includes('/aedNavi/aedNavi.html'))
}

test('national AEDs use evacuation-style QTCT density and 26px individual pins', async ({ page }) => {
  const failedRequests = new Map()
  page.on('response', (response) => {
    if (response.status() >= 400) failedRequests.set(response.url(), response.status())
  })
  await page.goto('/svgmap.html', { waitUntil: 'domcontentloaded' })
  await expect.poll(() => page.evaluate(() => window.svgMap?.getRootLayersProps?.().length || 0)).toBeGreaterThan(0)
  await page.evaluate((name) => {
    const layer = window.svgMap.getRootLayersProps().find((entry) => entry.title === name)
    if (!layer) throw new Error('AED layer missing')
    window.svgMap.setRootLayersProps(layer.id, true, false)
    window.svgMap.refreshScreen()
  }, title)
  const frame = await layerFrame(page)
  await frame.waitForLoadState('domcontentloaded')
  await page.evaluate(() => {
    window.svgMap.setGeoViewPort(34, 132, 3, 4)
    window.svgMap.refreshScreen()
  })
  await expect.poll(() => frame.evaluate(() =>
    window.svgImage?.querySelector('[data-density-layer="aedNavi"]')?.getAttribute('data-density-shape')),
    { timeout: 30000 })
    .toBe('pixel-raster')
  expect(await frame.evaluate(() => Number(window.svgImage.documentElement.getAttribute('data-native-poi-count'))))
    .toBeLessThan(200)

  await page.evaluate(() => {
    window.svgMap.setGeoViewPort(34.644, 133.898, 0.02, 0.02)
    window.svgMap.refreshScreen()
  })
  await expect.poll(() => frame.evaluate(() => Number(window.svgImage?.documentElement?.getAttribute('data-native-poi-count'))),
    { timeout: 30000 }).toBeGreaterThan(0)
  const marker = await frame.evaluate(() => {
    const point = window.svgImage.querySelector('use[data-feature-id^="aed-navi-"]')
    const icon = window.svgImage.getElementById('rep-pin-aedNavi-listed-detail')
    return {
      id: point?.getAttribute('data-feature-id'),
      href: point?.getAttribute('xlink:href'),
      content: point?.getAttribute('content'),
      feature: point?.getAttribute('data-feature'),
      iconRadius: icon?.querySelector('circle')?.getAttribute('r'),
      schema: window.svgImage.documentElement.getAttribute('property'),
    }
  })
  expect(marker.id).toMatch(/^aed-navi-\d+$/)
  expect(marker.href).toBe('#rep-pin-aedNavi-listed-detail')
  expect(marker.iconRadius).toBe('12')
  expect(marker.schema.split(',')).toHaveLength(10)
  expect(marker.content.split(',')).toHaveLength(10)
  expect(JSON.parse(marker.feature).properties.aedId).toBeGreaterThan(0)
  expect(await frame.evaluate(() => Number(window.svgImage.documentElement.getAttribute('data-native-poi-count'))))
    .toBeLessThan(200)
  expect([...failedRequests].filter(([url]) => url.includes('/aedNavi/'))).toEqual([])
})

test('AED property image itself opens the official photo', async ({ page }) => {
  await page.route('**/api/aed-navi-detail?*', (route) => route.fulfill({
    status: 200, contentType: 'application/json',
    body: JSON.stringify({ record: { id: 41329, place_name: '試験用AED',
      place_address: '岡山県岡山市', imagelist: 'photos/example.jpg', updated_at: '2026-11-30' } }),
  }))
  await page.goto('/svgmap.html', { waitUntil: 'domcontentloaded' })
  await expect.poll(() => page.evaluate(() => Boolean(window.svgMap?.setShowPoiProperty))).toBe(true)
  await page.evaluate(() => {
    window.svgMap.setShowPoiProperty = (fn) => { window.__aedPropertyHandler = fn }
  })
  await page.addScriptTag({ url: '/customShowPoiProperty.js' })
  await page.evaluate((name) => {
    const doc = document.implementation.createDocument('http://www.w3.org/2000/svg', 'svg')
    doc.documentElement.setAttribute('property', 'ID,名称,状態,住所,地域,管理者,概要,自治体コード,出典,出典公式ページ')
    const point = doc.createElementNS('http://www.w3.org/2000/svg', 'use')
    point.setAttribute('data-title', name)
    point.setAttribute('data-feature', JSON.stringify({ id: 'aed-navi-41329', lat: 34.65, lon: 133.90, properties: { aedId: 41329 } }))
    point.setAttribute('content', 'aed-navi-41329,AED,listed,,,,,,AED N@VI,https://aed-navi.jp/map')
    doc.documentElement.appendChild(point)
    window.svgMap.showModal = (table) => { window.__aedPropertyTable = table }
    window.__aedPropertyHandler(point)
  }, title)
  await expect.poll(() => page.evaluate(() => window.__aedPropertyTable?.textContent || '')).toContain('試験用AED')
  const photo = await page.evaluate(() => {
    const image = window.__aedPropertyTable.querySelector('img[alt="設置画像1"]')
    return { src: image?.src, href: image?.closest('a')?.href }
  })
  expect(photo.src).toBe('https://aed-navi.jp/files/share/photos/example.jpg')
  expect(photo.href).toBe(photo.src)
})
