import { initRepresentativePinsLayer } from '../svg3-bosai/representative-pins/representativePinsCore.js'
import { renderAedDetail } from './aedNaviDetail.js'

let started = false
function start() {
  if (started) return
  started = true
  initRepresentativePinsLayer({ mode: 'portable', renderFeatureDetail: renderAedDetail })
  window.setInterval(() => window.svgMap?.refreshScreen?.(), 60_000)
}

window.addEventListener('layerWebAppReady', start, { once: true })
if (window.svgMap && window.svgImage) queueMicrotask(start)
