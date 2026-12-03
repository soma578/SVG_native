import { test, expect } from '@playwright/test'

const title = 'AED N@VI 設置情報（全国）'

async function layerFrame(page) {
  await expect.poll(() => page.frames().some((frame) => frame.url().includes('/aedNavi/aedNavi.html')),
    { timeout: 30000 }).toBe(true)
  return page.frames().find((frame) => frame.url().includes('/aedNavi/aedNavi.html'))
}

test('national AEDs use evacuation-style QTCT density and 26px individual pins', async ({ page }) => {
  const failedRequests = new Map()
  page.on('response', (response) => {
    if (response.status() >= 400) failedRequests.set(response.url(), response.status())
  })
  await page.goto('/svgmap.html', { waitUntil: 'domcontentloaded' })
  await expect.poll(() => page.evaluate(() => {
    try { return window.svgMap?.getRootLayersProps?.().length || 0 } catch { return 0 }
  })).toBeGreaterThan(0)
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
  await expect.poll(() => frame.evaluate(() => window.svgImage
    ?.querySelector('use[data-feature-id="aed-navi-47049"]')?.getAttribute('xlink:href')))
    .toBe('#rep-pin-aedNavi-open-detail')
  expect(await frame.evaluate(() => window.svgImage.getElementById('rep-pin-aedNavi-open-detail')
    ?.querySelector('circle')?.getAttribute('fill'))).toBe('#087e63')
  const marker = await frame.evaluate(() => {
    const point = window.svgImage.querySelector('use[data-feature-id^="aed-navi-"]')
    const icon = window.svgImage.getElementById(point?.getAttribute('xlink:href')?.slice(1))
    return {
      id: point?.getAttribute('data-feature-id'),
      href: point?.getAttribute('xlink:href'),
      content: point?.getAttribute('content'),
      title: point?.getAttribute('xlink:title'),
      feature: point?.getAttribute('data-feature'),
      iconRadius: icon?.querySelector('circle')?.getAttribute('r'),
      schema: window.svgImage.documentElement.getAttribute('property'),
    }
  })
  expect(marker.id).toMatch(/^aed-navi-\d+$/)
  expect(marker.href).toMatch(/^#rep-pin-aedNavi-(?:open|closed|unknown)-detail$/)
  expect(marker.iconRadius).toBe('12')
  expect(marker.schema.split(',')).toHaveLength(10)
  expect(marker.content.split(',')).toHaveLength(10)
  expect(marker.title).toBe('AED設置場所')
  expect(marker.content.split(',')[1]).toBe('AED設置場所')
  expect(JSON.parse(marker.feature).properties.aedId).toBeGreaterThan(0)
  expect(marker.content.split(',')[2]).toBe(JSON.parse(marker.feature).status)
  expect(await frame.evaluate(() => Number(window.svgImage.documentElement.getAttribute('data-native-poi-count'))))
    .toBeLessThan(200)
  expect([...failedRequests].filter(([url]) => url.includes('/aedNavi/'))).toEqual([])
})

for (const { name, lat, lon, id } of [
  { name: 'Tokyo', lat: 35.679265, lon: 139.759534, id: 'aed-navi-47298' },
  { name: 'Sapporo', lat: 43.059622, lon: 141.350217, id: 'aed-navi-98296' },
]) {
  test(`national AED pin appears in ${name}`, async ({ page }) => {
    await page.goto('/svgmap.html', { waitUntil: 'domcontentloaded' })
    await expect.poll(() => page.evaluate(() => {
      try { return window.svgMap?.getRootLayersProps?.().length || 0 } catch { return 0 }
    })).toBeGreaterThan(0)
    await page.evaluate((layerTitle) => {
      const layer = window.svgMap.getRootLayersProps().find((entry) => entry.title === layerTitle)
      window.svgMap.setRootLayersProps(layer.id, true, false)
      window.svgMap.refreshScreen()
    }, title)
    const frame = await layerFrame(page)
    await frame.waitForLoadState('domcontentloaded')
    await page.evaluate(({ lat, lon }) => {
      window.svgMap.setGeoViewPort(lat - 0.01, lon - 0.01, 0.02, 0.02)
      window.svgMap.refreshScreen()
    }, { lat, lon })
    await expect.poll(() => frame.evaluate((targetId) => Boolean(
      window.svgImage?.querySelector(`use[data-feature-id="${targetId}"]`)), id),
    { timeout: 30000 }).toBe(true)
  })
}

test('clicking an AED pin with a photo opens the official image', async ({ page }) => {
  const id = 14882
  const lat = 34.666269
  const lon = 133.918584
  let detailRequests = 0
  let releaseDetail
  const pendingDetail = new Promise((resolve) => { releaseDetail = resolve })
  await page.route('**/api/aed-navi-detail?*', async (route) => {
    detailRequests++
    await pendingDetail
    return route.fulfill({
      status: 200, contentType: 'application/json',
      body: JSON.stringify({ record: { id, place_name: '写真ありのAED',
        imagelist: '15/1561d8cac878769b5526bea495f1f1ac.png' } }),
    })
  })
  await page.goto('/svgmap.html', { waitUntil: 'domcontentloaded' })
  await expect.poll(() => page.evaluate(() => {
    try { return window.svgMap?.getRootLayersProps?.().length || 0 } catch { return 0 }
  })).toBeGreaterThan(0)
  await page.evaluate(() => {
    const original = window.svgMap.showModal.bind(window.svgMap)
    window.svgMap.showModal = (content, ...args) => {
      window.__aedModalContent = content
      return original(content, ...args)
    }
  })
  await page.evaluate((layerTitle) => {
    const layer = window.svgMap.getRootLayersProps().find((entry) => entry.title === layerTitle)
    window.svgMap.setRootLayersProps(layer.id, true, false)
    window.svgMap.refreshScreen()
  }, title)
  const frame = await layerFrame(page)
  await frame.waitForLoadState('domcontentloaded')
  await page.evaluate(({ lat, lon }) => {
    window.svgMap.setGeoViewPort(lat - 0.002, lon - 0.002, 0.004, 0.004)
    window.svgMap.refreshScreen()
  }, { lat, lon })
  await expect.poll(() => frame.evaluate((targetId) => Boolean(
    window.svgImage?.querySelector(`use[data-feature-id="aed-navi-${targetId}"]`)), id),
  { timeout: 30000 }).toBe(true)
  expect(await frame.evaluate((targetId) => window.svgImage
    .querySelector(`use[data-feature-id="aed-navi-${targetId}"]`)?.getAttribute('xlink:href'), id))
    .toBe('#rep-pin-aedNavi-unknown-detail')
  expect(await frame.evaluate(() => window.svgImage.getElementById('rep-pin-aedNavi-unknown-detail')
    ?.querySelector('circle')?.getAttribute('fill'))).toBe('#65758b')
  expect(await frame.evaluate((targetId) => window.svgImage
    .querySelector(`use[data-feature-id="aed-navi-${targetId}"]`)?.getAttribute('xlink:title'), id))
    .toBe('AED設置場所')
  const point = await page.evaluate(({ lat, lon }) => window.svgMap.geo2Screen(lat, lon), { lat, lon })
  await page.mouse.click(point.x, point.y)
  await page.locator('#ticker td span').first().dispatchEvent('mousedown')
  await expect.poll(() => detailRequests, { timeout: 15000 }).toBeGreaterThan(0)
  expect(await page.evaluate(() => window.__aedModalContent || null)).toBeNull()
  releaseDetail()
  await expect.poll(() => page.evaluate(() => {
    const image = window.__aedModalContent?.querySelector('img[alt="設置画像1"]')
    return image && { src: image.src, href: image.closest('a')?.href }
  })).toEqual({
    src: 'https://aed-navi.jp/files/share/15/1561d8cac878769b5526bea495f1f1ac.png',
    href: 'https://aed-navi.jp/files/share/15/1561d8cac878769b5526bea495f1f1ac.png',
  })
  expect(await page.evaluate(() => window.__aedModalContent?.textContent)).toContain('写真ありのAED')
  await expect.poll(() => page.evaluate(() => {
    const image = window.__aedModalContent?.querySelector('img[alt="設置画像1"]')
    return Boolean(image?.complete && image.naturalWidth > 0)
  }), { timeout: 15000 }).toBe(true)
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
