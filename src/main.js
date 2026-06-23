import './style.css'

const API_BASE = window.location.hostname === 'localhost' ? 'http://localhost:3001' : '';
let currentPage = 1;
let totalPages = 1;
let totalItems = 0;
let allBatches = [];
let searchQuery = '';

// ===== RENDER SHELL =====
function renderShell() {
  document.querySelector('#app').innerHTML = `
    <header class="header">
      <div class="logo">
        <div class="logo-icon">PW</div>
        <span class="logo-text">PW Batches Explorer</span>
      </div>
      <div class="header-stats">
        <div class="stat-badge">
          📚 Total Batches: <span class="value" id="total-count">—</span>
        </div>
        <div class="stat-badge">
          📄 Page: <span class="value" id="page-info">—</span>
        </div>
      </div>
    </header>

    <section class="search-section">
      <div class="search-container">
        <span class="search-icon">🔍</span>
        <input 
          type="text" 
          class="search-input" 
          id="search-input"
          placeholder="Search batches by name, language, description..."
        />
      </div>
    </section>

    <main class="main-content">
      <div id="content-area"></div>
      <div id="pagination-area"></div>
    </main>
  `;

  // Search listener
  document.getElementById('search-input').addEventListener('input', (e) => {
    searchQuery = e.target.value.toLowerCase().trim();
    renderBatches();
  });
}

// ===== RENDER LOADING SKELETONS =====
function renderLoading() {
  const area = document.getElementById('content-area');
  let skeletons = '';
  for (let i = 0; i < 6; i++) {
    skeletons += `
      <div class="skeleton-card">
        <div class="skeleton-image"></div>
        <div class="skeleton-body">
          <div class="skeleton-line"></div>
          <div class="skeleton-line"></div>
          <div class="skeleton-line"></div>
        </div>
      </div>
    `;
  }
  area.innerHTML = `<div class="batch-grid">${skeletons}</div>`;
  document.getElementById('pagination-area').innerHTML = '';
}

// ===== RENDER ERROR =====
function renderError(msg) {
  document.getElementById('content-area').innerHTML = `
    <div class="error-container">
      <div class="error-icon">⚠️</div>
      <div class="error-title">Failed to Load Data</div>
      <div class="error-msg">${msg}</div>
      <button class="retry-btn" onclick="window.__retryFetch()">🔄 Try Again</button>
    </div>
  `;
  document.getElementById('pagination-area').innerHTML = '';
}

// ===== FETCH DATA =====
async function fetchBatches(page = 1) {
  renderLoading();
  
  try {
    let data;
    try {
      const response = await fetch(`${API_BASE}/api/AllBatches?page=${page}`);
      
      if (!response.ok) {
        throw new Error(`Server responded with status ${response.status}`);
      }
      
      data = await response.json();
    } catch (err) {
      console.log("Primary backend failed, trying AllOrigins fallback proxy...", err);
      // Fallback to AllOrigins public proxy which might have better luck with Cloudflare
      const fallbackUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(`https://pwthor.live/api/AllBatches?page=${page}`)}`;
      const fbResponse = await fetch(fallbackUrl);
      if (!fbResponse.ok) throw new Error(`Fallback also failed with status ${fbResponse.status}`);
      data = await fbResponse.json();
      data.success = true; // AllOrigins returns raw data
    } catch (err2) {
      console.log("All proxies failed. Using static offline fallback data...", err2);
      // Absolute last resort: use static data we saved in public folder
      const offlineRes = await fetch('/fallback-data.json');
      if (!offlineRes.ok) throw new Error('Complete failure.');
      data = await offlineRes.json();
    }
    
    if (!data || !data.data) {
      throw new Error(data?.error || 'API returned empty or invalid response');
    }

    currentPage = data.currentPage || page;
    totalPages = data.totalPages || 1;
    totalItems = data.totalItems || data.data.length || 0;
    allBatches = data.data || [];

    // Update header stats
    document.getElementById('total-count').textContent = totalItems.toLocaleString();
    document.getElementById('page-info').textContent = `${currentPage} / ${totalPages.toLocaleString()}`;

    renderBatches();
    renderPagination();

  } catch (error) {
    console.error('Fetch error:', error);
    let errorMsg = error.message;
    if (errorMsg.includes('Failed to fetch') || errorMsg.includes('NetworkError')) {
      errorMsg = `Cannot connect to backend server. Make sure the backend is running at <strong>${API_BASE}</strong>`;
    }
    renderError(`Render Server IP is blocked by Cloudflare (403/500). Fallback proxy also failed.<br><br><b>Error:</b> ${errorMsg}`);
  }
}

// ===== FORMAT DATE =====
function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

// ===== RENDER BATCH CARDS =====
function renderBatches() {
  const area = document.getElementById('content-area');
  
  let filtered = allBatches;
  if (searchQuery) {
    filtered = allBatches.filter(b => 
      (b.batchName || '').toLowerCase().includes(searchQuery) ||
      (b.byName || '').toLowerCase().includes(searchQuery) ||
      (b.language || '').toLowerCase().includes(searchQuery)
    );
  }

  if (filtered.length === 0) {
    area.innerHTML = `
      <div class="error-container">
        <div class="error-icon">📭</div>
        <div class="error-title" style="color: var(--text-secondary);">No Batches Found</div>
        <div class="error-msg">${searchQuery ? 'Try a different search term.' : 'No data available for this page.'}</div>
      </div>
    `;
    return;
  }

  const cards = filtered.map((batch, index) => {
    const price = batch.batchPrice > 0 ? `₹${batch.batchPrice.toLocaleString()}` : 'FREE';
    const priceClass = batch.batchPrice > 0 ? 'price-tag paid' : 'price-tag';
    
    return `
      <div class="batch-card" style="animation-delay: ${index * 0.06}s">
        <div class="card-image-wrapper">
          <img 
            class="card-image" 
            src="${batch.batchImage}" 
            alt="${batch.batchName}"
            loading="lazy"
            onerror="this.src='data:image/svg+xml,<svg xmlns=%22http://www.w3.org/2000/svg%22 width=%22400%22 height=%22200%22><rect fill=%22%231a1a2e%22 width=%22400%22 height=%22200%22/><text fill=%22%236366f1%22 font-family=%22sans-serif%22 font-size=%2220%22 x=%2250%25%22 y=%2250%25%22 text-anchor=%22middle%22 dy=%22.3em%22>PW Batch</text></svg>'"
          />
          <div class="card-image-overlay"></div>
          <span class="language-badge">${batch.language || 'N/A'}</span>
        </div>
        <div class="card-body">
          <div class="batch-name">${batch.batchName}</div>
          <div class="batch-desc">${batch.byName || 'No description available'}</div>
          <div class="card-meta">
            <span class="meta-tag"><span class="icon">📅</span> ${formatDate(batch.startDate)}</span>
            <span class="meta-tag"><span class="icon">🏁</span> ${formatDate(batch.endDate)}</span>
          </div>
          <div class="card-footer">
            <span class="${priceClass}">${price}</span>
            <button class="view-btn">Explore →</button>
          </div>
        </div>
      </div>
    `;
  }).join('');

  area.innerHTML = `<div class="batch-grid">${cards}</div>`;
}

// ===== RENDER PAGINATION =====
function renderPagination() {
  const area = document.getElementById('pagination-area');
  
  if (totalPages <= 1) {
    area.innerHTML = '';
    return;
  }

  let buttons = '';

  // Previous button
  buttons += `<button class="page-btn" ${currentPage <= 1 ? 'disabled' : ''} onclick="window.__goToPage(${currentPage - 1})">← Prev</button>`;

  // Page numbers
  const range = getPageRange(currentPage, totalPages);
  
  if (range[0] > 1) {
    buttons += `<button class="page-btn" onclick="window.__goToPage(1)">1</button>`;
    if (range[0] > 2) buttons += `<span class="page-info">...</span>`;
  }

  for (const p of range) {
    buttons += `<button class="page-btn ${p === currentPage ? 'active' : ''}" onclick="window.__goToPage(${p})">${p}</button>`;
  }

  if (range[range.length - 1] < totalPages) {
    if (range[range.length - 1] < totalPages - 1) buttons += `<span class="page-info">...</span>`;
    buttons += `<button class="page-btn" onclick="window.__goToPage(${totalPages})">${totalPages}</button>`;
  }

  // Next button
  buttons += `<button class="page-btn" ${currentPage >= totalPages ? 'disabled' : ''} onclick="window.__goToPage(${currentPage + 1})">Next →</button>`;

  area.innerHTML = `<div class="pagination">${buttons}</div>`;
}

function getPageRange(current, total) {
  const delta = 2;
  const range = [];
  const start = Math.max(1, current - delta);
  const end = Math.min(total, current + delta);
  for (let i = start; i <= end; i++) {
    range.push(i);
  }
  return range;
}

// ===== GLOBAL FUNCTIONS =====
window.__goToPage = (page) => {
  if (page < 1 || page > totalPages) return;
  window.scrollTo({ top: 0, behavior: 'smooth' });
  fetchBatches(page);
};

window.__retryFetch = () => {
  fetchBatches(currentPage);
};

// ===== INIT =====
renderShell();
fetchBatches(1);
