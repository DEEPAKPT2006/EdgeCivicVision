const http = require('http')
const fs = require('fs')
const path = require('path')

const PORT = process.env.PORT || 8000
const DATA_FILE = path.join(__dirname, 'reports.json')

// In-memory reports store initialized from disk if exists
let reports = []
if (fs.existsSync(DATA_FILE)) {
  try {
    reports = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
  } catch {
    reports = []
  }
}

function saveReportsToDisk() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(reports, null, 2), 'utf8')
  } catch (err) {
    console.error('[Server] Failed to write reports to disk:', err)
  }
}

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, DELETE')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
}

const server = http.createServer((req, res) => {
  setCorsHeaders(res)

  // Handle CORS preflight
  if (req.method === 'OPTIONS') {
    res.writeHead(204)
    res.end()
    return
  }

  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`)

  // Health check endpoint
  if (url.pathname === '/' || url.pathname === '/health' || url.pathname === '/api/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ status: 'online', service: 'Civic Vision Edge Backend', reportsCount: reports.length }))
    return
  }

  // Reports API endpoints
  if (url.pathname === '/api/reports') {
    if (req.method === 'GET') {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ status: 'success', count: reports.length, data: reports }))
      return
    }

    if (req.method === 'POST') {
      let body = ''
      req.on('data', (chunk) => {
        body += chunk
      })

      req.on('end', () => {
        try {
          const report = JSON.parse(body)
          if (!report || !report.id) {
            res.writeHead(400, { 'Content-Type': 'application/json' })
            res.end(JSON.stringify({ status: 'error', message: 'Invalid report payload' }))
            return
          }

          reports.unshift(report)
          saveReportsToDisk()

          console.log(`[Server] Received hazard report: ${report.id} (${report.hazardType}, conf: ${report.confidence}, size: ${report.payloadSizeBytes || body.length}B)`)

          res.writeHead(201, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ status: 'success', id: report.id, message: 'Hazard report registered successfully' }))
        } catch (err) {
          console.error('[Server] Error parsing request body:', err)
          res.writeHead(400, { 'Content-Type': 'application/json' })
          res.end(JSON.stringify({ status: 'error', message: 'Malformed JSON' }))
        }
      })
      return
    }

    if (req.method === 'DELETE') {
      reports = []
      saveReportsToDisk()
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ status: 'success', message: 'All reports cleared' }))
      return
    }
  }

  // 404 Not Found
  res.writeHead(404, { 'Content-Type': 'application/json' })
  res.end(JSON.stringify({ status: 'error', message: 'Endpoint not found' }))
})

server.listen(PORT, () => {
  console.log(`[Server] Edge Civic Vision backend listening on http://localhost:${PORT}`)
})
