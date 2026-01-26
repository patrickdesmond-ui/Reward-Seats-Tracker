// API helpers
async function api(endpoint, options = {}) {
  const response = await fetch(`/api${endpoint}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  return response.json();
}

// Toast notifications
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(100%)';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// State
let airports = [];
let routes = [];
let results = [];
let searchPollingInterval = null;

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
  // Load airports
  const airportsRes = await api('/settings/airports');
  if (airportsRes.success) {
    airports = airportsRes.data;
    populateAirportDropdowns();
  }

  // Set up navigation
  setupNavigation();

  // Set up event listeners
  setupEventListeners();

  // Load initial data
  await loadDashboard();
  await loadRoutes();
  await loadSettings();
});

// Navigation
function setupNavigation() {
  const navLinks = document.querySelectorAll('.nav-link');

  navLinks.forEach(link => {
    link.addEventListener('click', (e) => {
      e.preventDefault();
      const page = link.dataset.page;
      showPage(page);

      // Update active state
      navLinks.forEach(l => l.classList.remove('active'));
      link.classList.add('active');

      // Load page data
      if (page === 'dashboard') loadDashboard();
      if (page === 'routes') loadRoutes();
      if (page === 'results') loadResults();
      if (page === 'settings') loadSettings();
    });
  });

  // Handle hash changes
  window.addEventListener('hashchange', () => {
    const page = window.location.hash.slice(1) || 'dashboard';
    showPage(page);
    document.querySelector(`[data-page="${page}"]`)?.classList.add('active');
  });

  // Initial page from hash
  const initialPage = window.location.hash.slice(1) || 'dashboard';
  showPage(initialPage);
}

function showPage(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(pageId)?.classList.add('active');
}

// Event Listeners
function setupEventListeners() {
  // Run search button
  document.getElementById('run-search-btn').addEventListener('click', runSearch);

  // Add route button
  document.getElementById('add-route-btn').addEventListener('click', () => openRouteModal());

  // Route form
  document.getElementById('route-form').addEventListener('submit', saveRoute);

  // Modal close buttons
  document.querySelectorAll('.modal-close, .modal-cancel, .modal-backdrop').forEach(el => {
    el.addEventListener('click', closeRouteModal);
  });

  // Settings form
  document.getElementById('settings-form').addEventListener('submit', saveSettings);
  document.getElementById('test-login-btn').addEventListener('click', testLogin);
  document.getElementById('test-email-btn').addEventListener('click', testEmail);

  // Schedule interval slider
  document.getElementById('schedule-interval').addEventListener('input', (e) => {
    document.getElementById('interval-value').textContent = `${e.target.value} hours`;
  });

  // Result filters
  document.getElementById('filter-route').addEventListener('change', filterResults);
  document.getElementById('filter-class').addEventListener('change', filterResults);
}

// Dashboard
async function loadDashboard() {
  // Load routes count
  const routesRes = await api('/routes');
  if (routesRes.success) {
    routes = routesRes.data;
    const activeRoutes = routes.filter(r => r.enabled);
    document.getElementById('stat-routes').textContent = activeRoutes.length;
  }

  // Load new availability count
  const newRes = await api('/results/new');
  if (newRes.success) {
    document.getElementById('stat-new').textContent = newRes.data.length;

    // Show recent availability
    const container = document.getElementById('recent-availability');
    if (newRes.data.length > 0) {
      container.innerHTML = newRes.data.slice(0, 5).map(flight => {
        const route = routes.find(r => r.id === flight.routeId);
        return `
          <div class="availability-item">
            <span class="flight-icon">✈️</span>
            <div class="flight-info">
              <div class="flight-route">${route?.origin || '?'} → ${route?.destination || '?'}</div>
              <div class="flight-details">${formatDate(flight.flightDate)} · ${flight.flightNumbers} · ${flight.operatingAirlines}</div>
            </div>
            <span class="flight-class ${flight.cabinClass}">${formatCabinClass(flight.cabinClass)}</span>
          </div>
        `;
      }).join('');
    } else {
      container.innerHTML = '<p class="empty-state">No new availability found yet. Add some routes and run a search!</p>';
    }
  }

  // Load last search run
  const latestRes = await api('/results/latest-run');
  if (latestRes.success && latestRes.data) {
    document.getElementById('stat-last-run').textContent = formatRelativeTime(latestRes.data.startedAt);
  }

  // Load scheduler status
  const schedulerRes = await api('/settings/scheduler-status');
  if (schedulerRes.success) {
    if (schedulerRes.data.nextRun) {
      document.getElementById('stat-next-run').textContent = formatRelativeTime(schedulerRes.data.nextRun);
    } else {
      document.getElementById('stat-next-run').textContent = schedulerRes.data.enabled ? 'Soon' : 'Disabled';
    }
  }

  // Check if search is in progress
  checkSearchStatus();
}

// Routes
async function loadRoutes() {
  const res = await api('/routes');
  if (!res.success) {
    showToast('Failed to load routes', 'error');
    return;
  }

  routes = res.data;
  const container = document.getElementById('routes-list');

  if (routes.length === 0) {
    container.innerHTML = '<p class="empty-state">No routes configured yet. Click "Add Route" to get started!</p>';
    return;
  }

  container.innerHTML = routes.map(route => {
    const cabinClasses = [];
    if (route.cabinEconomy) cabinClasses.push('Economy');
    if (route.cabinPremiumEconomy) cabinClasses.push('Premium Economy');
    if (route.cabinBusiness) cabinClasses.push('Business');
    if (route.cabinFirst) cabinClasses.push('First');

    return `
      <div class="route-card ${route.enabled ? '' : 'disabled'}">
        <span class="route-status">${route.enabled ? '✓' : '○'}</span>
        <div class="route-info">
          <div class="route-name">${escapeHtml(route.name)}</div>
          <div class="route-details">
            ${route.origin} → ${route.destination} · ${formatDateRange(route.dateStart, route.dateEnd)}<br>
            ${cabinClasses.join(', ')} · ${route.directOnly ? 'Direct only' : 'Any connections'}
          </div>
        </div>
        <div class="route-actions">
          <button class="btn btn-secondary btn-small" onclick="duplicateRoute(${route.id})">Duplicate</button>
          <button class="btn btn-secondary btn-small" onclick="openRouteModal(${route.id})">Edit</button>
          <button class="btn btn-danger btn-small" onclick="deleteRoute(${route.id})">Delete</button>
        </div>
      </div>
    `;
  }).join('');

  // Update filter dropdown
  const filterSelect = document.getElementById('filter-route');
  filterSelect.innerHTML = '<option value="">All Routes</option>' +
    routes.map(r => `<option value="${r.id}">${escapeHtml(r.name)}</option>`).join('');
}

function openRouteModal(routeId = null) {
  const modal = document.getElementById('route-modal');
  const form = document.getElementById('route-form');
  const title = document.getElementById('modal-title');

  form.reset();

  if (routeId) {
    const route = routes.find(r => r.id === routeId);
    if (!route) return;

    title.textContent = 'Edit Route';
    document.getElementById('route-id').value = route.id;
    document.getElementById('route-name').value = route.name;
    document.getElementById('route-origin').value = route.origin;
    document.getElementById('route-destination').value = route.destination;
    document.getElementById('route-date-start').value = route.dateStart;
    document.getElementById('route-date-end').value = route.dateEnd;
    document.getElementById('cabin-economy').checked = route.cabinEconomy;
    document.getElementById('cabin-premium').checked = route.cabinPremiumEconomy;
    document.getElementById('cabin-business').checked = route.cabinBusiness;
    document.getElementById('cabin-first').checked = route.cabinFirst;
    document.getElementById('route-direct').checked = route.directOnly;
    document.getElementById('route-enabled').checked = route.enabled;
  } else {
    title.textContent = 'Add New Route';
    document.getElementById('route-id').value = '';
    document.getElementById('cabin-business').checked = true;
    document.getElementById('cabin-first').checked = true;
    document.getElementById('route-enabled').checked = true;

    // Set default dates
    const today = new Date();
    const nextMonth = new Date(today);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    document.getElementById('route-date-start').value = formatDateForInput(today);
    document.getElementById('route-date-end').value = formatDateForInput(nextMonth);
  }

  modal.classList.remove('hidden');
}

function closeRouteModal() {
  document.getElementById('route-modal').classList.add('hidden');
}

async function saveRoute(e) {
  e.preventDefault();

  const routeId = document.getElementById('route-id').value;
  const data = {
    name: document.getElementById('route-name').value,
    origin: document.getElementById('route-origin').value,
    destination: document.getElementById('route-destination').value,
    dateStart: document.getElementById('route-date-start').value,
    dateEnd: document.getElementById('route-date-end').value,
    cabinEconomy: document.getElementById('cabin-economy').checked,
    cabinPremiumEconomy: document.getElementById('cabin-premium').checked,
    cabinBusiness: document.getElementById('cabin-business').checked,
    cabinFirst: document.getElementById('cabin-first').checked,
    directOnly: document.getElementById('route-direct').checked,
    enabled: document.getElementById('route-enabled').checked,
  };

  const res = routeId
    ? await api(`/routes/${routeId}`, { method: 'PUT', body: data })
    : await api('/routes', { method: 'POST', body: data });

  if (res.success) {
    showToast(routeId ? 'Route updated' : 'Route created', 'success');
    closeRouteModal();
    await loadRoutes();
  } else {
    showToast(res.error || 'Failed to save route', 'error');
  }
}

async function deleteRoute(routeId) {
  if (!confirm('Are you sure you want to delete this route?')) return;

  const res = await api(`/routes/${routeId}`, { method: 'DELETE' });
  if (res.success) {
    showToast('Route deleted', 'success');
    await loadRoutes();
  } else {
    showToast(res.error || 'Failed to delete route', 'error');
  }
}

async function duplicateRoute(routeId) {
  const res = await api(`/routes/${routeId}/duplicate`, { method: 'POST' });
  if (res.success) {
    showToast('Route duplicated (with swapped origin/destination)', 'success');
    await loadRoutes();
  } else {
    showToast(res.error || 'Failed to duplicate route', 'error');
  }
}

// Results
async function loadResults() {
  const res = await api('/results?limit=200');
  if (!res.success) {
    showToast('Failed to load results', 'error');
    return;
  }

  results = res.data;
  renderResults(results);
}

function renderResults(data) {
  const tbody = document.getElementById('results-tbody');

  if (data.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="empty-state">No results yet. Run a search to see availability.</td></tr>';
    return;
  }

  tbody.innerHTML = data.map(flight => {
    const route = routes.find(r => r.id === flight.routeId);
    return `
      <tr>
        <td>${formatDate(flight.flightDate)}</td>
        <td>${route?.origin || '?'} → ${route?.destination || '?'}</td>
        <td>${flight.flightNumbers}</td>
        <td>${flight.operatingAirlines}</td>
        <td><span class="badge badge-${flight.cabinClass}">${formatCabinClass(flight.cabinClass)}</span></td>
        <td>${flight.isDirect ? 'Direct' : `${flight.stops} stop${flight.stops > 1 ? 's' : ''}`}</td>
        <td>${flight.durationMinutes ? formatDuration(flight.durationMinutes) : '-'}</td>
        <td>${flight.pointsRequired ? flight.pointsRequired.toLocaleString() : '-'}</td>
        <td><span class="badge ${flight.isNew ? 'badge-new' : 'badge-seen'}">${flight.isNew ? 'New' : 'Seen'}</span></td>
      </tr>
    `;
  }).join('');
}

function filterResults() {
  const routeId = document.getElementById('filter-route').value;
  const cabinClass = document.getElementById('filter-class').value;

  let filtered = results;

  if (routeId) {
    filtered = filtered.filter(r => r.routeId === parseInt(routeId));
  }

  if (cabinClass) {
    filtered = filtered.filter(r => r.cabinClass === cabinClass);
  }

  renderResults(filtered);
}

// Settings
async function loadSettings() {
  const res = await api('/settings');
  if (!res.success) {
    showToast('Failed to load settings', 'error');
    return;
  }

  const settings = res.data;
  document.getElementById('qantas-ff-number').value = settings.qantasFFNumber || '';
  document.getElementById('qantas-last-name').value = settings.qantasLastName || '';
  document.getElementById('qantas-pin').value = settings.qantasPin || '';
  document.getElementById('email-enabled').checked = settings.emailEnabled;
  document.getElementById('email-to').value = settings.emailTo || '';
  document.getElementById('resend-api-key').value = settings.resendApiKey || '';
  document.getElementById('smtp-host').value = settings.smtpHost || '';
  document.getElementById('smtp-port').value = settings.smtpPort || '';
  document.getElementById('smtp-user').value = settings.smtpUser || '';
  document.getElementById('smtp-pass').value = settings.smtpPass || '';
  document.getElementById('schedule-enabled').checked = settings.scheduleEnabled;
  document.getElementById('schedule-interval').value = settings.scheduleIntervalHours || 8;
  document.getElementById('interval-value').textContent = `${settings.scheduleIntervalHours || 8} hours`;
}

async function saveSettings(e) {
  e.preventDefault();

  const data = {
    qantasFFNumber: document.getElementById('qantas-ff-number').value,
    qantasLastName: document.getElementById('qantas-last-name').value,
    qantasPin: document.getElementById('qantas-pin').value,
    emailEnabled: document.getElementById('email-enabled').checked,
    emailTo: document.getElementById('email-to').value,
    resendApiKey: document.getElementById('resend-api-key').value,
    smtpHost: document.getElementById('smtp-host').value,
    smtpPort: parseInt(document.getElementById('smtp-port').value) || 587,
    smtpUser: document.getElementById('smtp-user').value,
    smtpPass: document.getElementById('smtp-pass').value,
    scheduleEnabled: document.getElementById('schedule-enabled').checked,
    scheduleIntervalHours: parseInt(document.getElementById('schedule-interval').value) || 8,
  };

  const res = await api('/settings', { method: 'PUT', body: data });
  if (res.success) {
    showToast('Settings saved', 'success');
    document.getElementById('save-status').textContent = '';
  } else {
    showToast(res.error || 'Failed to save settings', 'error');
    document.getElementById('save-status').textContent = res.error || 'Failed';
    document.getElementById('save-status').className = 'status-text error';
  }
}

async function testLogin() {
  const statusEl = document.getElementById('login-status');
  statusEl.textContent = 'Saving & testing...';
  statusEl.className = 'status-text';

  // Save settings first, then test
  const data = {
    qantasFFNumber: document.getElementById('qantas-ff-number').value,
    qantasLastName: document.getElementById('qantas-last-name').value,
    qantasPin: document.getElementById('qantas-pin').value,
  };

  const saveRes = await api('/settings', { method: 'PUT', body: data });
  if (!saveRes.success) {
    statusEl.textContent = 'Failed to save settings';
    statusEl.className = 'status-text error';
    return;
  }

  const res = await api('/settings/test-login', { method: 'POST' });
  if (res.success) {
    statusEl.textContent = 'Login successful!';
    statusEl.className = 'status-text success';
  } else {
    statusEl.textContent = res.error || 'Login failed';
    statusEl.className = 'status-text error';
  }
}

async function testEmail() {
  const statusEl = document.getElementById('email-status');
  statusEl.textContent = 'Saving & sending...';
  statusEl.className = 'status-text';

  // Save email settings first, then test
  const data = {
    emailEnabled: document.getElementById('email-enabled').checked,
    emailTo: document.getElementById('email-to').value,
    resendApiKey: document.getElementById('resend-api-key').value,
    smtpHost: document.getElementById('smtp-host').value,
    smtpPort: parseInt(document.getElementById('smtp-port').value) || 587,
    smtpUser: document.getElementById('smtp-user').value,
    smtpPass: document.getElementById('smtp-pass').value,
  };

  const saveRes = await api('/settings', { method: 'PUT', body: data });
  if (!saveRes.success) {
    statusEl.textContent = 'Failed to save settings';
    statusEl.className = 'status-text error';
    return;
  }

  const res = await api('/settings/test-email', { method: 'POST' });
  if (res.success) {
    statusEl.textContent = 'Test email sent!';
    statusEl.className = 'status-text success';
  } else {
    statusEl.textContent = res.error || 'Failed to send';
    statusEl.className = 'status-text error';
  }
}

// Search
async function runSearch() {
  const btn = document.getElementById('run-search-btn');
  btn.disabled = true;

  const res = await api('/search/run', { method: 'POST' });
  if (res.success) {
    showToast('Search started', 'info');
    startSearchPolling();
  } else {
    showToast(res.error || 'Failed to start search', 'error');
    btn.disabled = false;
  }
}

function startSearchPolling() {
  document.getElementById('search-status').classList.remove('hidden');

  searchPollingInterval = setInterval(async () => {
    await checkSearchStatus();
  }, 2000);
}

async function checkSearchStatus() {
  const res = await api('/search/status');
  const statusCard = document.getElementById('search-status');
  const btn = document.getElementById('run-search-btn');

  if (!res.success || !res.data) {
    statusCard.classList.add('hidden');
    btn.disabled = false;
    if (searchPollingInterval) {
      clearInterval(searchPollingInterval);
      searchPollingInterval = null;
    }
    return;
  }

  const progress = res.data;

  if (progress.status === 'running') {
    statusCard.classList.remove('hidden');
    btn.disabled = true;

    document.getElementById('status-message').textContent = progress.currentRoute || 'Searching...';
    document.getElementById('status-detail').textContent = `${progress.routesCompleted} of ${progress.routesTotal} routes completed`;

    const percent = progress.routesTotal > 0 ? (progress.routesCompleted / progress.routesTotal) * 100 : 0;
    document.getElementById('progress-fill').style.width = `${percent}%`;
  } else {
    statusCard.classList.add('hidden');
    btn.disabled = false;

    if (searchPollingInterval) {
      clearInterval(searchPollingInterval);
      searchPollingInterval = null;
    }

    if (progress.status === 'completed') {
      showToast(`Search completed! Found ${progress.newAvailabilityCount} new flights.`, 'success');
      await loadDashboard();
      await loadResults();
    } else if (progress.status === 'failed') {
      showToast('Search failed. Check the logs for details.', 'error');
    }
  }
}

// Airport dropdowns
function populateAirportDropdowns() {
  const originSelect = document.getElementById('route-origin');
  const destSelect = document.getElementById('route-destination');

  const options = airports.map(a => `<option value="${a.code}">${a.code} - ${a.city}</option>`).join('');

  originSelect.innerHTML = '<option value="">Select origin...</option>' + options;
  destSelect.innerHTML = '<option value="">Select destination...</option>' + options;
}

// Utility functions
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function formatDate(dateStr) {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short' });
}

function formatDateRange(start, end) {
  const startDate = new Date(start);
  const endDate = new Date(end);
  const startStr = startDate.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
  const endStr = endDate.toLocaleDateString('en-AU', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${startStr} - ${endStr}`;
}

function formatDateForInput(date) {
  return date.toISOString().split('T')[0];
}

function formatDuration(minutes) {
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return `${hours}h ${mins}m`;
}

function formatCabinClass(cabinClass) {
  const map = {
    economy: 'Economy',
    premium_economy: 'Premium Eco',
    business: 'Business',
    first: 'First',
  };
  return map[cabinClass] || cabinClass;
}

function formatRelativeTime(dateStr) {
  const date = new Date(dateStr);
  const now = new Date();
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMs < 0) {
    // Future date
    const futureMins = Math.abs(diffMins);
    const futureHours = Math.floor(futureMins / 60);
    if (futureHours < 1) return `in ${futureMins}m`;
    if (futureHours < 24) return `in ${futureHours}h`;
    return `in ${Math.floor(futureHours / 24)}d`;
  }

  if (diffMins < 1) return 'just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
}
