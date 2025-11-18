import { useEffect, useRef, useState } from 'react'
import './App.css'

//

//

function formatNumber(n: number) {
  return new Intl.NumberFormat().format(n)
}
function toTokens(s: string) {
  return String(s || '').trim().toLowerCase().split(/\s+/).filter(Boolean)
}
function includesAll(haystack: string, tokens: string[]) {
  const s = String(haystack || '').toLowerCase()
  return tokens.every(t => s.includes(t))
}

function App() {
  const [effPath, setEffPath] = useState<string>('d:/trae_project/Analysis_Tool/.trae/BPI_Deregisterpackage.xlsx')
  const [effBucket] = useState<'hour'|'minute'|'30s'|'10s'>('10s')
  const [effData, setEffData] = useState<{ time: string; count: number; perHour: number; windowCount?: number; windowPerHour?: number }[]>([])
  const [effWindow, setEffWindow] = useState<'none'|'1m'|'3m'|'5m'>('5m')
  const [effOffset, setEffOffset] = useState<number>(0)
  const [deviceOptions, setDeviceOptions] = useState<{ combo: string; area: string; zone: string; equipment: string; count: number }[]>([])
  const [selectedCombos, setSelectedCombos] = useState<string[]>([])
  const [showEffTable, setShowEffTable] = useState<boolean>(false)
  const [showDevicePanel, setShowDevicePanel] = useState<boolean>(false)
  const [scanPath, setScanPath] = useState<string>('d:/trae_project/Analysis_Tool/.trae/BPI_Packagereport.xlsx')
  const [scanData, setScanData] = useState<{ reader: string; type: 'dual'|'rfid_only'; total: number; optical: { success: number; rate: number }; rfid: { success: number; rate: number }; combined: { success: number; rate: number } }[]>([])
  const [showCombined, setShowCombined] = useState<boolean>(true)
  const [showOptical, setShowOptical] = useState<boolean>(false)
  const [showRFID, setShowRFID] = useState<boolean>(false)
  // 设备选择列表改由计算结果 scanData 驱动，不再单独维护
  const [selectedScanReaders, setSelectedScanReaders] = useState<string[]>([])
  const [showScanDevicePanel, setShowScanDevicePanel] = useState<boolean>(false)
  const [deviceFilter, setDeviceFilter] = useState<string>('')
  const [scanFilter, setScanFilter] = useState<string>('')
  const scanChartRef = useRef<SVGSVGElement | null>(null)
  const [scanHover, setScanHover] = useState<{ idx: number; series: 'combined'|'rfid'|'optical' | null } | null>(null)
  const [max1m, setMax1m] = useState<number | null>(null)
  const [max3m, setMax3m] = useState<number | null>(null)
  const [max5m, setMax5m] = useState<number | null>(null)
  const chartRef = useRef<SVGSVGElement | null>(null)
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const [effWindowSec, setEffWindowSec] = useState<number | null>(null)
  const [effStepSec, setEffStepSec] = useState<number | null>(null)

  

  const loadEfficiency = async () => {
    const qs = new URLSearchParams()
    qs.set('path', effPath)
    qs.set('bucket', effBucket)
    qs.set('offset', String(effOffset))
    if (effWindow !== 'none') qs.set('window', effWindow)
    if (selectedCombos.length) qs.set('combo', selectedCombos.join(','))
    const url = `/api/efficiency?${qs.toString()}`
    const res = await fetch(url)
    const json = await res.json()
    if (json.ok) {
      setEffData(json.result)
      setEffWindowSec(json.windowSec ?? null)
      setEffStepSec(json.stepSec ?? null)
    }
    try {
      const mk = (w: '1m'|'3m'|'5m') => {
        const qs2 = new URLSearchParams(qs)
        qs2.set('window', w)
        return fetch(`/api/efficiency?${qs2.toString()}`).then(r=>r.json())
      }
      const [r1, r3, r5] = await Promise.all([mk('1m'), mk('3m'), mk('5m')])
      const m1 = r1.ok ? Math.max(...(r1.result || []).map((x:any)=>x.windowPerHour||0)) : null
      const m3 = r3.ok ? Math.max(...(r3.result || []).map((x:any)=>x.windowPerHour||0)) : null
      const m5 = r5.ok ? Math.max(...(r5.result || []).map((x:any)=>x.windowPerHour||0)) : null
      setMax1m(m1 ?? null)
      setMax3m(m3 ?? null)
      setMax5m(m5 ?? null)
    } catch {}
  }

  const loadScanRate = async () => {
    const qs = new URLSearchParams()
    qs.set('path', scanPath)
    if (selectedScanReaders.length) {
      qs.set('combo', selectedScanReaders.join(','))
    }
    const url = `/api/scan-rate-v2?${qs.toString()}`
    const res = await fetch(url)
    const json = await res.json()
    if (json.ok) setScanData(json.result)
  }
  // 设备选择列表来源：scanData 中的 reader 去重

  
  const loadDevices = async () => {
    const res = await fetch(`/api/devices?path=${encodeURIComponent(effPath)}`)
    const json = await res.json()
    if (json.ok) setDeviceOptions(json.result)
  }

  useEffect(() => {
    // 尝试预载默认路径（存在则显示）
    loadEfficiency().catch(() => {})
    loadScanRate().catch(() => {})
  }, [])

  return (
    <div className="container">
      <h1>行李系统测试数据分析工具</h1>
      

      

      <div className="card">
        <div className="card-title">效率统计</div>
        <div className="filters">
        <label>
          效率数据：
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={async (e)=>{
            const f = e.target.files?.[0]
            if (!f) return
            const res = await fetch(`/api/upload?filename=${encodeURIComponent(f.name)}`, { method: 'POST', body: f })
            const json = await res.json()
            if (json.ok) setEffPath(json.path)
          }} />
        </label>
        <label>
          连续窗口：
          <select value={effWindow} onChange={(e) => setEffWindow(e.target.value as any)}>
            <option value="none">无</option>
            <option value="1m">1分钟</option>
            <option value="3m">3分钟</option>
            <option value="5m">5分钟</option>
          </select>
        </label>
        <label>
          偏移(分钟)：
          <input type="number" value={effOffset} onChange={(e) => setEffOffset(parseInt(e.target.value || '0',10))} />
        </label>
        <button onClick={async ()=>{
          if (!showDevicePanel && deviceOptions.length === 0) {
            await loadDevices().catch(()=>{})
          }
          setShowDevicePanel(s=>!s)
        }}>设备选择</button>
        {!!selectedCombos.length && <span className="hint">已选择 {selectedCombos.length} 个设备组合</span>}
        <button onClick={()=>setShowEffTable(s=>!s)}>{showEffTable ? '隐藏表格' : '显示表格'}</button>
        <button className="btn-calc" onClick={loadEfficiency}>计算</button>
        <button onClick={()=>{ setSelectedCombos([]); setEffOffset(0); setDeviceFilter(''); }}>重置</button>
        </div>
      {showDevicePanel && deviceOptions.length > 0 && (
        <div className="device-select">
          <div className="device-toolbar">
            <input type="text" placeholder="搜索设备…" value={deviceFilter} onChange={(e)=>setDeviceFilter(e.target.value)} />
            <button onClick={()=>{
              const tokens = toTokens(deviceFilter)
              const filtered = deviceOptions.filter(d=>includesAll(d.combo, tokens))
              setSelectedCombos(filtered.map(d=>d.combo))
            }}>全选</button>
            <button onClick={()=>setSelectedCombos([])}>清空</button>
          </div>
          <div className="device-list">
            {deviceOptions.filter(d=>includesAll(d.combo, toTokens(deviceFilter))).map(d => (
              <label key={d.combo} className="device-item">
                <input
                  type="checkbox"
                  checked={selectedCombos.includes(d.combo)}
                  onChange={(e)=>{
                    const v = e.target.checked
                    setSelectedCombos(prev => v ? [...prev, d.combo] : prev.filter(x=>x!==d.combo))
                  }}
                />
                <span>{d.combo}</span>
                <span className="device-count">{d.count}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {(max1m !== null || max3m !== null || max5m !== null) && (
        <div className="summary">
          <div className="card"><div className="label">连续1分钟最大小时处理量</div><div className="value">{max1m ?? '-'}</div></div>
          <div className="card"><div className="label">连续3分钟最大小时处理量</div><div className="value">{max3m ?? '-'}</div></div>
          <div className="card"><div className="label">连续5分钟最大小时处理量</div><div className="value">{max5m ?? '-'}</div></div>
        </div>
      )}
      {effData.length > 0 && (
        <>
          <div className="chart">
            <svg ref={chartRef} width={800} height={240}
              onMouseMove={(e) => {
                const rect = (chartRef.current as any).getBoundingClientRect()
                const x = e.clientX - rect.left - 40
                const spacing = 720 / Math.max(1, effData.length - 1)
                const idx = Math.max(0, Math.min(effData.length - 1, Math.round(x / spacing)))
                setHoverIdx(idx)
              }}
              onMouseLeave={() => setHoverIdx(null)}
            >
              <g transform="translate(40,20)">
                <defs>
                  <filter id="ds" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur in="SourceAlpha" stdDeviation="2"/>
                    <feOffset dx="0" dy="1" result="offsetblur"/>
                    <feMerge>
                      <feMergeNode/>
                      <feMergeNode in="offsetblur"/>
                    </feMerge>
                  </filter>
                </defs>
                {(() => {
                  const values = effData.map(d => d.windowPerHour ?? d.perHour)
                  const max = Math.max(...values) || 1
                  const spacing = 720 / Math.max(1, effData.length - 1)
                  const pts = values.map((val, i) => {
                    const x = i * spacing
                    const y = 200 - (val / max) * 180
                    return `${x},${y}`
                  }).join(' ')
                  const yTicks = Array.from({length:5}).map((_,i)=>{
                    const v = Math.round((max * i)/4)
                    const y = 200 - (v / max) * 180
                    return {y, v}
                  })
                  const xTicksCount = Math.min(6, effData.length)
                  const xTickIdx = Array.from({length:xTicksCount}).map((_,i)=>Math.round((effData.length-1) * i/(xTicksCount-1)))
                  const winSec = effWindowSec || 0
                  const stepSec = effStepSec || 1
                  const winPoints = Math.max(1, Math.round(winSec / stepSec))
                  const maxIdx = values.reduce((mi, v, i) => (v > values[mi] ? i : mi), 0)
                  const rectX = maxIdx * spacing
                  const rectW = Math.min(720, winPoints * spacing)
                  return (
                    <>
                      <line x1={0} y1={200} x2={720} y2={200} stroke="#ccc" />
                      <line x1={0} y1={0} x2={0} y2={200} stroke="#ccc" />
                      {yTicks.map((t,i)=>(<g key={i}><line x1={0} y1={t.y} x2={720} y2={t.y} stroke="#eee" /><text x={-6} y={t.y+4} textAnchor="end" fontSize={10}>{t.v}</text></g>))}
                      {xTickIdx.map((idx,i)=>{
                        const x = idx * spacing
                        return <g key={i}><line x1={x} y1={200} x2={x} y2={200} stroke="#ccc" /><text x={x} y={214} textAnchor="middle" fontSize={10}>{effData[idx].time.slice(11,19)}</text></g>
                      })}
                      {winSec > 0 && <rect x={rectX} y={0} width={rectW} height={200} fill="#ffd54f" opacity={0.25} />}
                      <polyline points={pts} fill="none" stroke="#646cff" strokeWidth={2} />
                      {hoverIdx !== null && (()=>{
                        const val = values[hoverIdx]
                        const x = hoverIdx * spacing
                        const y = 200 - (val / max) * 180
                        const tipW = 168
                        const tipH = 26
                        let tipX = x + 8
                        let tipY = y - 28
                        if (tipX + tipW > 720) tipX = Math.max(0, x - tipW - 8)
                        if (tipY < 4) tipY = Math.min(200 - tipH - 4, y + 8)
                        return (
                          <g>
                            <line x1={x} y1={0} x2={x} y2={200} stroke="#999" strokeDasharray="3,3" opacity={0.35} />
                            <circle cx={x} cy={y} r={3} fill="#ff6" stroke="#333" />
                            <rect x={tipX} y={tipY} width={tipW} height={tipH} rx={8} fill="#fff" stroke="#ddd" />
                            <text x={tipX+8} y={tipY+14} fontSize={12} fill="#333">{effData[hoverIdx].time}  {(val||0).toFixed(2)}</text>
                          </g>
                        )
                      })()}
                      <g transform="translate(0,-10)">
                        <rect x={0} y={0} width={10} height={10} fill="#646cff" />
                        <text x={14} y={10} fontSize={12} fill="#333">{effWindow==='none' ? '小时折算' : '连续窗口小时折算'}</text>
                      </g>
                    </>
                  )
                })()}
              </g>
            </svg>
          </div>
          {showEffTable && (
            <table className="simple-table">
              <thead>
                <tr><th>时间</th><th>连续窗口计数</th><th>连续窗口小时折算</th></tr>
              </thead>
              <tbody>
                {effData.map((r) => (
                  <tr key={r.time}><td>{r.time}</td><td>{r.windowCount ?? '-'}</td><td>{r.windowPerHour ?? '-'}</td></tr>
                ))}
              </tbody>
            </table>
          )}
          
        </>
      )}
      </div>

      <div className="card">
        <div className="card-title">条码识别率</div>
      <div className="filters">
        <label>
          识别率数据：
          <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={async (e)=>{
            const f = e.target.files?.[0]
            if (!f) return
            const res = await fetch(`/api/upload?filename=${encodeURIComponent(f.name)}`, { method: 'POST', body: f })
            const json = await res.json()
            if (json.ok) setScanPath(json.path)
          }} />
        </label>
        <button className="btn-calc" onClick={loadScanRate}>计算</button>
        <button onClick={()=>{ setSelectedScanReaders([]); setScanFilter(''); setShowCombined(true); setShowOptical(false); setShowRFID(false); }}>重置</button>
        <button onClick={()=>setShowScanDevicePanel(s=>!s)}>设备选择</button>
        {!!selectedScanReaders.length && <span className="hint">已选择 {selectedScanReaders.length} 个设备</span>}
        <label>
          综合
          <input type="checkbox" checked={showCombined} onChange={(e)=>setShowCombined(e.target.checked)} />
        </label>
        <label>
          光学
          <input type="checkbox" checked={showOptical} onChange={(e)=>setShowOptical(e.target.checked)} />
        </label>
        <label>
          RFID
          <input type="checkbox" checked={showRFID} onChange={(e)=>setShowRFID(e.target.checked)} />
        </label>
      </div>
      {showScanDevicePanel && (
        <div className="device-select">
          <div className="device-toolbar">
            <input type="text" placeholder="搜索设备…" value={scanFilter} onChange={(e)=>setScanFilter(e.target.value)} />
            <button onClick={()=>{
              const readers = Array.from(new Set(scanData.map(d=>d.reader)))
              const tokens = toTokens(scanFilter)
              const filtered = readers.filter(r=>includesAll(String(r), tokens))
              setSelectedScanReaders(filtered)
            }}>全选</button>
            <button onClick={()=>setSelectedScanReaders([])}>清空</button>
          </div>
          <div className="device-list">
            {scanData.length === 0 && (
              <span className="hint">请先点击“计算”以生成有效设备列表</span>
            )}
            {Array.from(new Set(scanData.map(d=>d.reader))).filter(reader=>includesAll(String(reader), toTokens(scanFilter))).map(reader => (
              <label key={reader} className="device-item">
                <input
                  type="checkbox"
                  checked={selectedScanReaders.includes(reader)}
                  onChange={(e)=>{
                    const v = e.target.checked
                    setSelectedScanReaders(prev => v ? [...prev, reader] : prev.filter(x=>x!==reader))
                  }}
                />
                <span>{reader}</span>
              </label>
            ))}
          </div>
        </div>
      )}
      {scanData.length > 0 && (showCombined || showOptical || showRFID) && (
        <>
          <div className="chart">
            {(() => {
              const filteredScan = selectedScanReaders.length ? scanData.filter(d=>selectedScanReaders.includes(d.reader)) : scanData
              const top = [...filteredScan].slice(0,20)
              const width = 800
              const height = 300
              const plotW = 720
              const plotH = 220
              const left = 60
              const topPad = 20
              const seriesCount = (showCombined?1:0) + (showOptical?1:0) + (showRFID?1:0)
              const xSpacing = plotW / Math.max(1, top.length)
              return (
                <svg ref={scanChartRef} width={width} height={height}
                  onMouseMove={(e)=>{
                    if (!scanChartRef.current) return
                    const rect = (scanChartRef.current as any).getBoundingClientRect()
                    const xabs = e.clientX - rect.left - left
                    const minSpacing = 70
                    const spacing = Math.max(xSpacing, minSpacing)
                    const idx = Math.max(0, Math.min(top.length-1, Math.floor(xabs / spacing)))
                    const x0 = idx * spacing + spacing*0.1
                    const barW = (spacing*0.8) / Math.max(1, seriesCount)
                    const rel = xabs - x0
                    let s: 'combined'|'rfid'|'optical' | null = null
                    let order: ('combined'|'rfid'|'optical')[] = []
                    if (showCombined) order.push('combined')
                    if (showRFID) order.push('rfid')
                    if (showOptical) order.push('optical')
                    const si = Math.max(0, Math.min(order.length-1, Math.floor(rel / barW)))
                    s = order[si] || null
                    setScanHover({ idx, series: s })
                  }}
                  onMouseLeave={()=>setScanHover(null)}
                >
                  <g transform={`translate(${left},${topPad})`}>
                    <line x1={0} y1={plotH} x2={plotW} y2={plotH} stroke="#ccc" />
                    <line x1={0} y1={0} x2={0} y2={plotH} stroke="#ccc" />
                    {[0,25,50,75,100].map((v,i)=>{
                      const y = plotH - (v/100)*plotH
                      const ty = v === 100 ? y + 12 : y + 6
                      return <g key={i}><line x1={0} y1={y} x2={plotW} y2={y} stroke="#eee" /><text x={-6} y={ty} textAnchor="end" fontSize={10}>{v}%</text></g>
                    })}
                    {top.map((r,i)=>{
                      const minSpacing = 70
                      const spacing = Math.max(xSpacing, minSpacing)
                      const x0 = i * spacing + spacing*0.1
                      const barW = (spacing*0.8) / Math.max(1, seriesCount)
                      const bars = [] as any[]
                      let idx = 0
                      const drawBar = (val:number, color:string) => {
                        const h = (val/100)*plotH
                        const y = plotH - h
                        const x = x0 + idx*barW
                        idx++
                        const inside = h > 20
                        const vy = inside ? (y + 14) : Math.max(12, y - 6)
                        const vf = inside ? '#fff' : '#333'
                        bars.push(<g key={`${r.reader}-${color}`}>
                          <rect className="bar-anim" x={x} y={y} width={barW} height={h} fill={color} stroke="#333" strokeWidth={0.3} />
                          <text x={x + barW/2} y={vy} textAnchor="middle" fontSize={10} fill={vf}>{val.toFixed(2)}%</text>
                        </g>)
                      }
                      if (showCombined) drawBar(r.combined.rate, '#3b82f6')
                      if (showRFID) drawBar(r.rfid.rate, '#10b981')
                      if (showOptical) drawBar(r.optical.rate, '#f59e0b')
                      return (
                        <g key={r.reader}>
                          {bars}
                          <text x={x0 + spacing*0.4} y={plotH + 22} textAnchor="end" fontSize={10} transform={`rotate(-40 ${x0 + spacing*0.4} ${plotH + 22})`}>{r.reader}</text>
                        </g>
                      )
                    })}
                      {scanHover && (()=>{
                      const i = scanHover.idx
                      const r = top[i]
                      if (!r) return null
                      const minSpacing = 70
                      const spacing = Math.max(xSpacing, minSpacing)
                      const x0 = i * spacing + spacing*0.1
                      const barW = (spacing*0.8) / Math.max(1, seriesCount)
                      let order: ('combined'|'rfid'|'optical')[] = []
                      if (showCombined) order.push('combined')
                      if (showRFID) order.push('rfid')
                      if (showOptical) order.push('optical')
                      const si = Math.max(0, order.indexOf(scanHover.series || order[0]))
                      const x = x0 + si*barW
                      const tipW = 168
                      const tipH = 26
                      let tipX = x + 8
                      let tipY = 0
                      if (tipX + tipW > plotW) tipX = Math.max(0, x - tipW - 8)
                      const val = scanHover.series === 'combined' ? r.combined.rate : scanHover.series === 'rfid' ? r.rfid.rate : r.optical.rate
                      const label = scanHover.series === 'combined' ? '综合' : scanHover.series === 'rfid' ? 'RFID' : '光学'
                      return (
                        <g>
                          <rect x={tipX} y={tipY} width={tipW} height={tipH} rx={8} fill="#fff" stroke="#ddd" />
                          <text x={tipX+8} y={tipY+16} fontSize={12} fill="#333">{r.reader} · {label} · {val.toFixed(2)}%</text>
                        </g>
                      )
                    })()}
                  </g>
                  <g transform="translate(10,0)" className="legend">
                    <g onClick={()=>setShowCombined(v=>!v)}>
                      <rect x={0} y={4} width={10} height={10} fill="#3b82f6" />
                      <text x={14} y={14} fontSize={12} fill="#333">综合</text>
                    </g>
                    <g onClick={()=>setShowOptical(v=>!v)}>
                      <rect x={80} y={4} width={10} height={10} fill="#f59e0b" />
                      <text x={94} y={14} fontSize={12} fill="#333">光学</text>
                    </g>
                    <g onClick={()=>setShowRFID(v=>!v)}>
                      <rect x={150} y={4} width={10} height={10} fill="#10b981" />
                      <text x={164} y={14} fontSize={12} fill="#333">RFID</text>
                    </g>
                  </g>
                </svg>
              )
            })()}
          </div>
          <table className="simple-table">
            <thead>
              <tr><th>读码器</th><th>类型</th><th>总数</th><th>综合(%)</th><th>光学(%)</th><th>RFID(%)</th></tr>
            </thead>
            <tbody>
              {(selectedScanReaders.length ? scanData.filter(d=>selectedScanReaders.includes(d.reader)) : scanData).map((r) => (
                <tr key={r.reader}><td>{r.reader}</td><td>{r.type}</td><td>{formatNumber(r.total)}</td><td>{r.combined.rate}</td><td>{r.optical.rate}</td><td>{r.rfid.rate}</td></tr>
              ))}
            </tbody>
          </table>
          
        </>
      )}
      </div>
    </div>
  )
}

export default App
