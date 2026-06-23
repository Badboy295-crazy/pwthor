import express from 'express';
import cors from 'cors';
import https from 'https';

const app = express();
const PORT = 3001;

app.use(cors());

let sessionCookies = '';
let isAuthenticated = false;

function httpsGet(url, cookies = '', acceptJson = false) {
  return new Promise((resolve, reject) => {
    const parsedUrl = new URL(url);
    
    const headers = {
      'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
      'Accept-Language': 'en-US,en;q=0.9,hi;q=0.8',
      'Accept-Encoding': 'identity',
      'Connection': 'keep-alive',
    };

    if (acceptJson) {
      headers['Accept'] = 'application/json, text/plain, */*';
      headers['Sec-Fetch-Dest'] = 'empty';
      headers['Sec-Fetch-Mode'] = 'cors';
      headers['Sec-Fetch-Site'] = 'same-origin';
      headers['Referer'] = 'https://pwthor.live/study/batches';
      headers['X-Requested-With'] = 'XMLHttpRequest';
    } else {
      headers['Accept'] = 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8';
      headers['Sec-Fetch-Dest'] = 'document';
      headers['Sec-Fetch-Mode'] = 'navigate';
      headers['Sec-Fetch-Site'] = 'none';
      headers['Sec-Fetch-User'] = '?1';
      headers['Upgrade-Insecure-Requests'] = '1';
    }

    if (cookies) {
      headers['Cookie'] = cookies;
    }

    const options = {
      hostname: parsedUrl.hostname,
      port: 443,
      path: parsedUrl.pathname + parsedUrl.search,
      method: 'GET',
      headers
    };

    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        const setCookies = res.headers['set-cookie'] || [];
        resolve({ status: res.statusCode, headers: res.headers, body: data, cookies: setCookies });
      });
    });

    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('Timeout')));
    req.end();
  });
}

function mergeCookies(existing, newCookies) {
  const map = {};
  if (existing) {
    existing.split('; ').forEach(c => {
      const idx = c.indexOf('=');
      if (idx > 0) map[c.substring(0, idx).trim()] = c;
    });
  }
  newCookies.forEach(sc => {
    const cookiePart = sc.split(';')[0];
    const idx = cookiePart.indexOf('=');
    if (idx > 0) map[cookiePart.substring(0, idx).trim()] = cookiePart;
  });
  return Object.values(map).join('; ');
}

// Perform auth flow: follow redirects, collect cookies
async function doAuth() {
  console.log('\n🔐 Starting authentication flow...');
  let url = 'https://pwthor.live/api/AllBatches?page=1';
  let cookies = sessionCookies;

  for (let i = 0; i < 10; i++) {
    console.log(`  [${i+1}] GET ${url}`);
    const res = await httpsGet(url, cookies, false);
    
    if (res.cookies.length > 0) {
      cookies = mergeCookies(cookies, res.cookies);
      console.log(`      Cookies collected: ${res.cookies.length}`);
    }
    
    console.log(`      Status: ${res.status}`);

    if (res.status >= 300 && res.status < 400 && res.headers.location) {
      url = new URL(res.headers.location, url).href;
      console.log(`      → Redirect: ${url}`);
      continue;
    }

    // We've reached the end of the redirect chain
    break;
  }

  sessionCookies = cookies;
  isAuthenticated = true;
  console.log(`🔐 Auth complete. Cookies: ${cookies.substring(0, 100)}...`);
  return cookies;
}

// Fetch API data with existing cookies (as an AJAX/XHR request)
async function fetchAPI(page) {
  const url = `https://pwthor.live/api/AllBatches?page=${page}`;
  console.log(`\n📡 Fetching page ${page} with session cookies...`);
  
  const res = await httpsGet(url, sessionCookies, true);
  
  if (res.cookies.length > 0) {
    sessionCookies = mergeCookies(sessionCookies, res.cookies);
  }
  
  console.log(`  Status: ${res.status}`);
  
  // If we get redirected (auth expired), re-auth and retry
  if (res.status >= 300 && res.status < 400) {
    console.log('  ⚠ Session expired, re-authenticating...');
    await doAuth();
    return fetchAPI(page); // Retry once
  }
  
  return res;
}

// Initial auth on startup
(async () => {
  try {
    await doAuth();
  } catch (e) {
    console.error('Initial auth failed:', e.message);
  }
})();

// Proxy endpoint
app.get('/api/AllBatches', async (req, res) => {
  try {
    const page = req.query.page || 1;
    
    // Authenticate if not yet
    if (!isAuthenticated) {
      await doAuth();
    }
    
    const response = await fetchAPI(page);
    
    if (response.status === 403) {
      throw new Error('Cloudflare blocked the request (403).');
    }
    
    let data;
    try {
      data = JSON.parse(response.body);
    } catch(e) {
      if (response.body.includes('<!DOCTYPE') || response.body.includes('<html')) {
        // Maybe session expired, try re-auth
        console.log('  Got HTML, trying re-auth...');
        await doAuth();
        const retry = await fetchAPI(page);
        try {
          data = JSON.parse(retry.body);
        } catch(e2) {
          throw new Error('API keeps returning HTML. Auth may not be sufficient.');
        }
      } else {
        throw new Error('Invalid JSON response');
      }
    }
    
    console.log(`  ✅ Success! ${data.data?.length || 0} batches`);
    res.json(data);
    
  } catch (error) {
    console.error(`  ❌ ${error.message}`);
    res.status(500).json({ success: false, error: error.message });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', authenticated: isAuthenticated, hasCookies: !!sessionCookies });
});

import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Serve frontend static files in production
app.use(express.static(path.join(__dirname, 'dist')));

// Catch-all route to serve index.html for SPA routing
app.use((req, res) => {
  res.sendFile(path.join(__dirname, 'dist', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`\n🚀 Backend running at http://localhost:${PORT}`);
  console.log(`📡 http://localhost:${PORT}/api/AllBatches?page=1\n`);
});

