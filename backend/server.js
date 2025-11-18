const http = require('http')
const fs = require('fs')
const path = require('path')
const XLSX = require('xlsx')

const isPkg = typeof process.pkg !== 'undefined'
const exeDir = isPkg ? path.dirname(process.execPath) : __dirname
const configPath = path.join(__dirname, 'config.json')
let config = { port: 8080, staticDir: isPkg ? path.join(exeDir, 'frontend') : path.join(__dirname, '..', 'frontend', 'dist') }
if (fs.existsSync(configPath)) {
  try { config = Object.assign(config, JSON.parse(fs.readFileSync(configPath, 'utf-8'))) } catch {}
}
// normalize staticDir to absolute path
if (!path.isAbsolute(config.staticDir)) {
  config.staticDir = isPkg ? path.join(exeDir, config.staticDir) : path.join(__dirname, config.staticDir)
}

function send(res, code, payload, headers = {}) {
  res.writeHead(code, Object.assign({ 'Content-Type': 'application/json' }, headers))
  res.end(typeof payload === 'string' ? payload : JSON.stringify(payload))
}

function serveStatic(req, res) {
  const url = new URL(req.url, `http://${req.headers.host}`)
  const staticRoot = path.resolve(config.staticDir)
  const relPath = url.pathname === '/' ? 'index.html' : url.pathname.replace(/^\/+/, '')
  let filePath = path.resolve(staticRoot, relPath)
  if (!filePath.startsWith(staticRoot)) { return send(res, 403, { error: 'Forbidden' }) }
  if (!fs.existsSync(filePath)) {
    // SPA 路由回退到 index.html
    filePath = path.resolve(staticRoot, 'index.html')
  }
  fs.readFile(filePath, (err, data) => {
    if (err) return send(res, 404, { error: 'Not Found' })
    const ext = path.extname(filePath).toLowerCase()
    const type =
      ext === '.html' ? 'text/html' :
      ext === '.js' ? 'text/javascript' :
      ext === '.css' ? 'text/css' :
      ext === '.svg' ? 'image/svg+xml' :
      ext === '.ico' ? 'image/x-icon' :
      ext === '.map' ? 'application/json' :
      'application/octet-stream'
    res.writeHead(200, { 'Content-Type': type })
    res.end(data)
  })
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = ''
    req.on('data', chunk => { body += chunk; if (body.length > 50 * 1024 * 1024) { reject(new Error('Payload too large')) } })
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')) } catch (e) { reject(e) }
    })
  })
}

function readRaw(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (c) => { chunks.push(c); size += c.length; if (size > 100 * 1024 * 1024) reject(new Error('Payload too large')) })
    req.on('end', () => {
      resolve(Buffer.concat(chunks))
    })
    req.on('error', reject)
  })
}

function aggregate(rows, groupBy) {
  const map = new Map()
  for (const r of rows || []) {
    const k = String(r[groupBy] ?? '')
    map.set(k, (map.get(k) ?? 0) + 1)
  }
  return Array.from(map.entries()).map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count)
}

function readXlsxRows(filePath) {
  const wb = XLSX.readFile(filePath, { cellDates: true })
  const sheetName = wb.SheetNames[0]
  const sheet = wb.Sheets[sheetName]
  const rows = XLSX.utils.sheet_to_json(sheet, { defval: null })
  return rows
}

function normalizeField(obj, nameCandidates) {
  for (const k of Object.keys(obj)) {
    const low = k.toLowerCase()
    for (const cand of nameCandidates) {
      if (low === cand.toLowerCase()) return obj[k]
    }
  }
  return undefined
}

function bucketSeconds(bucket) {
  if (bucket === '10s') return 10
  if (bucket === '30s') return 30
  if (bucket === 'minute') return 60
  if (bucket === 'hour') return 3600
  return 3600
}

function formatLocal(ts) {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  const h = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  const s = String(d.getSeconds()).padStart(2, '0')
  return `${y}-${m}-${day} ${h}:${mi}:${s}`
}

function toBucketMs(ts, bucket, offsetMinutes) {
  const bsec = bucketSeconds(bucket)
  let ms = new Date(ts).getTime()
  if (Number.isNaN(ms)) return null
  ms += (Number(offsetMinutes) || 0) * 60000
  let sec = Math.floor(ms / 1000)
  sec = Math.floor(sec / bsec) * bsec
  const out = sec * 1000
  return out
}

function parseWindow(str) {
  if (!str) return 0
  const s = String(str).trim().toLowerCase()
  if (s.endsWith('m')) return parseInt(s, 10) * 60
  const n = parseInt(s, 10)
  return Number.isNaN(n) ? 0 : n
}

function parseStep(str) {
  if (!str) return 1
  const s = String(str).trim().toLowerCase()
  if (s.endsWith('s')) return parseInt(s, 10) || 1
  if (s.endsWith('m')) return (parseInt(s, 10) || 1) * 60
  if (s.endsWith('h')) return (parseInt(s, 10) || 1) * 3600
  const n = parseInt(s, 10)
  return Number.isNaN(n) ? 1 : Math.max(1, n)
}

function parseListParam(url, name) {
  const raw = url.searchParams.get(name)
  if (!raw) return null
  const list = raw.split(',').map(s => s.trim()).filter(Boolean)
  return list.length ? new Set(list) : null
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  if (req.method === 'POST' && url.pathname === '/api/aggregate') {
    try {
      const payload = await readJson(req)
      const { rows = [], groupBy = '' } = payload || {}
      if (!groupBy) return send(res, 400, { error: 'groupBy required' })
      const result = aggregate(rows, groupBy)
      return send(res, 200, { ok: true, result })
    } catch (e) {
      return send(res, 400, { error: 'Invalid JSON' })
    }
  }
  if (req.method === 'POST' && url.pathname === '/api/upload') {
    const filename = (url.searchParams.get('filename') || 'upload.bin').replace(/[^a-zA-Z0-9._-]/g, '_')
    try {
      const buf = await readRaw(req)
      const savePath = path.join(uploadsDir, filename)
      fs.writeFileSync(savePath, buf)
      return send(res, 200, { ok: true, path: savePath, name: filename, size: buf.length })
    } catch (e) {
      return send(res, 500, { error: 'upload failed' })
    }
  }
  if (req.method === 'GET' && url.pathname === '/api/efficiency') {
    const filePath = url.searchParams.get('path')
    const bucket = url.searchParams.get('bucket') || 'hour'
    const offset = parseInt(url.searchParams.get('offset') || '0', 10)
    const windowSec = parseWindow(url.searchParams.get('window') || '')
    const stepSec = parseStep(url.searchParams.get('step') || '')
    const areaSet = parseListParam(url, 'area')
    const zoneSet = parseListParam(url, 'zone')
    const equipmentSet = parseListParam(url, 'equipment')
    const comboSet = parseListParam(url, 'combo')
    if (!filePath || !fs.existsSync(filePath)) return send(res, 400, { error: 'invalid path' })
    try {
      const rows = readXlsxRows(filePath)
      const msList = []
      for (const r of rows) {
        const area = normalizeField(r, ['AREAID', 'AreaId'])
        const zone = normalizeField(r, ['ZONEID', 'ZoneId'])
        const eq = normalizeField(r, ['EQUIPMENTID', 'EquipmentId'])
        if (comboSet) {
          const combo = `${String(area ?? '')}.${String(zone ?? '')}.${String(eq ?? '')}`
          if (!comboSet.has(combo)) continue
        } else {
          if (areaSet && !areaSet.has(String(area))) continue
          if (zoneSet && !zoneSet.has(String(zone))) continue
          if (equipmentSet && !equipmentSet.has(String(eq))) continue
        }
        const ts = normalizeField(r, ['EVENTTIME', 'eventtime', 'EventTime'])
        if (!ts) continue
        let ms = new Date(ts).getTime()
        if (Number.isNaN(ms)) continue
        ms += offset * 60000
        msList.push(ms)
      }
      msList.sort((a, b) => a - b)
      if (windowSec > 0) {
        const wms = windowSec * 1000
        const step = Math.max(1, stepSec) * 1000
        if (msList.length === 0) return send(res, 200, { ok: true, bucket, offset, windowSec, stepSec, result: [] })
        let start = Math.floor(msList[0] / 1000) * 1000
        const end = msList[msList.length - 1]
        const result = []
        let i = 0
        let j = 0
        while (start <= end) {
          while (i < msList.length && msList[i] < start) i++
          while (j < msList.length && msList[j] < start + wms) j++
          const count = j - i
          const perHour = +(count * (3600 / windowSec)).toFixed(2)
          result.push({ time: formatLocal(start), windowCount: count, windowPerHour: perHour })
          start += step
        }
        return send(res, 200, { ok: true, bucket, offset, windowSec, stepSec, filters: { area: areaSet ? [...areaSet] : null, zone: zoneSet ? [...zoneSet] : null, equipment: equipmentSet ? [...equipmentSet] : null, combo: comboSet ? [...comboSet] : null }, result })
      } else {
        const map = new Map()
        for (const ms of msList) {
          const key = toBucketMs(ms, bucket, 0)
          map.set(key, (map.get(key) ?? 0) + 1)
        }
        const bsec = bucketSeconds(bucket)
        const entries = Array.from(map.entries()).sort((a, b) => a[0] - b[0])
        const result = entries.map(([key, count]) => ({ time: formatLocal(key), count, perHour: +(count * (3600 / bsec)).toFixed(2) }))
        return send(res, 200, { ok: true, bucket, offset, windowSec, stepSec, filters: { area: areaSet ? [...areaSet] : null, zone: zoneSet ? [...zoneSet] : null, equipment: equipmentSet ? [...equipmentSet] : null, combo: comboSet ? [...comboSet] : null }, result })
      }
    } catch (e) {
      return send(res, 500, { error: 'parse failed' })
    }
  }
  if (req.method === 'GET' && url.pathname === '/api/scan-rate') {
    const filePath = url.searchParams.get('path')
    if (!filePath || !fs.existsSync(filePath)) return send(res, 400, { error: 'invalid path' })
    try {
      const rows = readXlsxRows(filePath)
      const stat = new Map()
      for (const r of rows) {
        const resultType = normalizeField(r, ['RESULTTYPE', 'ResultType'])
        if (String(resultType).toLowerCase() !== 'scanresult') continue
        const area = normalizeField(r, ['AREAID', 'AreaId'])
        const zone = normalizeField(r, ['ZONEID', 'ZoneId'])
        const reader = `${area ?? ''}.${zone ?? ''}`
        const status = normalizeField(r, ['RFIDSCANSTATUS', 'RfidScanStatus'])
        const ok = String(status).toLowerCase() === 'successful_read'
        const cur = stat.get(reader) || { reader, total: 0, success: 0 }
        cur.total += 1
        if (ok) cur.success += 1
        stat.set(reader, cur)
      }
      const result = Array.from(stat.values()).map(x => ({ ...x, rate: x.total ? +(x.success * 100 / x.total).toFixed(2) : 0 }))
      result.sort((a, b) => a.reader.localeCompare(b.reader))
      return send(res, 200, { ok: true, result })
    } catch (e) {
      return send(res, 500, { error: 'parse failed' })
    }
  }
  if (req.method === 'GET' && url.pathname === '/api/scan-rate-v2') {
    const filePath = url.searchParams.get('path')
    const comboSet = parseListParam(url, 'combo')
    if (!filePath || !fs.existsSync(filePath)) return send(res, 400, { error: 'invalid path' })
    try {
      const rows = readXlsxRows(filePath)
      const deviceMap = new Map() // readerId -> { events: Map(eventKey->{opt:boolean, rfid:boolean}), seenOpt:boolean, seenRfid:boolean }
      for (const r of rows) {
        const area = normalizeField(r, ['AREAID', 'AreaId'])
        const zone = normalizeField(r, ['ZONEID', 'ZoneId'])
        const readerId = `${area ?? ''}.${zone ?? ''}`
        if (comboSet) {
          // 支持 area.zone 或 area.zone.equipment 传入，匹配到 readerId
          let ok = false
          for (const c of comboSet) { if (String(c).startsWith(readerId)) { ok = true; break } }
          if (!ok) continue
        }
        const birpid = normalizeField(r, ['BIRPID', 'Birpid'])
        const ts = normalizeField(r, ['EVENTTIME', 'eventtime', 'EventTime'])
        let eventKey = birpid ? String(birpid) : null
        if (!eventKey) {
          const ms = new Date(ts || 0).getTime()
          if (!Number.isNaN(ms)) eventKey = String(Math.floor(ms / 1000) * 1000)
          else eventKey = `${readerId}|unknown`
        }
        const bagtagMethod = String(normalizeField(r, ['BAGTAGSCANMETHOD', 'BagTagScanMethod']) || '').toLowerCase()
        const rfidMethod = String(normalizeField(r, ['RFIDSCANMETHOD', 'RfidScanMethod']) || '').toLowerCase()
        if (!bagtagMethod && !rfidMethod) {
          // 非读码消息，过滤不参与统计
          continue
        }
        const bagtagStatus = String(normalizeField(r, ['BAGTAGSCANSTATUS', 'BagTagScanStatus']) || '').toLowerCase()
        const rfidStatus = String(normalizeField(r, ['RFIDSCANSTATUS', 'RfidScanStatus']) || '').toLowerCase()
        const isOptical = bagtagMethod === 'auto_scan' && !rfidMethod
        const isRFID = rfidMethod === 'auto_scan' && !bagtagMethod
        const optSuccess = isOptical && bagtagStatus === 'successful_read'
        const rfidSuccess = isRFID && rfidStatus === 'successful_read'
        let dev = deviceMap.get(readerId)
        if (!dev) { dev = { events: new Map(), seenOpt: false, seenRfid: false }; deviceMap.set(readerId, dev) }
        dev.seenOpt = dev.seenOpt || isOptical
        dev.seenRfid = dev.seenRfid || isRFID
        const ev = dev.events.get(eventKey) || { opt: false, rfid: false }
        ev.opt = ev.opt || !!optSuccess
        ev.rfid = ev.rfid || !!rfidSuccess
        dev.events.set(eventKey, ev)
      }
      const result = []
      for (const [readerId, dev] of deviceMap.entries()) {
        const events = Array.from(dev.events.values())
        const total = events.length
        const successOpt = events.reduce((a, e) => a + (e.opt ? 1 : 0), 0)
        const successRfid = events.reduce((a, e) => a + (e.rfid ? 1 : 0), 0)
        const successCombined = events.reduce((a, e) => a + ((e.opt || e.rfid) ? 1 : 0), 0)
        const rate = (x) => total ? +(x * 100 / total).toFixed(2) : 0
        result.push({
          reader: readerId,
          type: dev.seenOpt && dev.seenRfid ? 'dual' : 'rfid_only',
          total,
          optical: { success: successOpt, rate: rate(successOpt) },
          rfid: { success: successRfid, rate: rate(successRfid) },
          combined: { success: successCombined, rate: rate(successCombined) },
        })
      }
      result.sort((a, b) => a.reader.localeCompare(b.reader))
      return send(res, 200, { ok: true, result })
    } catch (e) {
      return send(res, 500, { error: 'parse failed' })
    }
  }
  if (req.method === 'GET' && url.pathname === '/api/scan-readers') {
    const filePath = url.searchParams.get('path')
    if (!filePath || !fs.existsSync(filePath)) return send(res, 400, { error: 'invalid path' })
    try {
      const rows = readXlsxRows(filePath)
      const stat = new Map()
      for (const r of rows) {
        const bagtagMethod = String(normalizeField(r, ['BAGTAGSCANMETHOD', 'BagTagScanMethod']) || '').toLowerCase()
        const rfidMethod = String(normalizeField(r, ['RFIDSCANMETHOD', 'RfidScanMethod']) || '').toLowerCase()
        if (!bagtagMethod && !rfidMethod) continue
        const area = normalizeField(r, ['AREAID', 'AreaId'])
        const zone = normalizeField(r, ['ZONEID', 'ZoneId'])
        const readerId = `${area ?? ''}.${zone ?? ''}`
        stat.set(readerId, (stat.get(readerId) ?? 0) + 1)
      }
      const result = Array.from(stat.entries()).map(([reader, count]) => ({ reader, count })).sort((a, b) => a.reader.localeCompare(b.reader))
      return send(res, 200, { ok: true, result })
    } catch (e) {
      return send(res, 500, { error: 'parse failed' })
    }
  }
  
  if (req.method === 'GET' && url.pathname === '/api/devices') {
    const filePath = url.searchParams.get('path')
    if (!filePath || !fs.existsSync(filePath)) return send(res, 400, { error: 'invalid path' })
    try {
      const rows = readXlsxRows(filePath)
      const stat = new Map()
      for (const r of rows) {
        const area = normalizeField(r, ['AREAID', 'AreaId'])
        const zone = normalizeField(r, ['ZONEID', 'ZoneId'])
        const eq = normalizeField(r, ['EQUIPMENTID', 'EquipmentId'])
        const combo = `${String(area ?? '')}.${String(zone ?? '')}.${String(eq ?? '')}`
        const cur = stat.get(combo) || { area: String(area ?? ''), zone: String(zone ?? ''), equipment: String(eq ?? ''), combo, count: 0 }
        cur.count += 1
        stat.set(combo, cur)
      }
      const result = Array.from(stat.values()).sort((a, b) => (a.area + a.zone + a.equipment).localeCompare(b.area + b.zone + b.equipment))
      return send(res, 200, { ok: true, result })
    } catch (e) {
      return send(res, 500, { error: 'parse failed' })
    }
  }
  // default: static
  return serveStatic(req, res)
})

server.listen(config.port, '127.0.0.1', () => {
  console.log(`Server listening on http://localhost:${config.port}`)
  console.log(`Serving static from: ${config.staticDir}`)
})
const uploadsDir = path.join(__dirname, 'uploads')
try { if (!fs.existsSync(uploadsDir)) fs.mkdirSync(uploadsDir) } catch {}
