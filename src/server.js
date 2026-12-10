// Zero-dependency web UI: node src/server.js  ->  http://localhost:3000
const http = require('http');
const fs = require('fs');
const path = require('path');
const { loadListings } = require('./load_listing');
const { handleEnquiry } = require('./agent');
const { setModel } = require('./model');

require('./model'); // loads .env
if (!process.env.GEMINI_API_KEY) {
  setModel(require('../tests/fakemodel')); // demo mode so the UI always works
  console.log('No GEMINI_API_KEY found: running in DEMO mode (offline model).');
}
const listings = loadListings(path.join(__dirname, '..', 'data', 'listing_sample.json'));
const PORT = process.env.PORT || 3000;
const mode = process.env.GEMINI_API_KEY ? 'live' : 'demo';

http.createServer(async (req, res) => {
  const send = (code, type, body) => { res.writeHead(code, { 'Content-Type': type }); res.end(body); };
  if (req.method === 'GET' && req.url === '/') return send(200, 'text/html; charset=utf-8', fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html')));
  if (req.method === 'GET' && req.url === '/api/listings') return send(200, 'application/json', JSON.stringify({ mode, listings }));
  if (req.method === 'POST' && req.url === '/api/enquiry') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 10000) req.destroy(); });
    req.on('end', async () => {
      try {
        const { message } = JSON.parse(body || '{}');
        send(200, 'application/json', JSON.stringify(await handleEnquiry(message, listings)));
      } catch (e) { send(500, 'application/json', JSON.stringify({ error: e.message })); }
    });
    return;
  }
  send(404, 'text/plain', 'Not found');
}).listen(PORT, () => console.log(`Enquiry Agent UI: http://localhost:${PORT} (${mode} mode)`));