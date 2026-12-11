(() => {
  'use strict';

  const STORAGE_KEY = 'webhub_sites_v2';
  const LEGACY_STORAGE_KEY = 'webhub_sites_v1';
  const THEME_KEY = 'webhub_theme';
  const SORT_KEY = 'webhub_sort';
  const VIEW_KEY = 'webhub_view';

  // DOM Elements
  const profileNameEl = document.getElementById('profileName');
  const profileAvatarEl = document.getElementById('profileAvatar');
  const profileRoleEl = document.getElementById('profileRole');
  const profileBioEl = document.getElementById('profileBio');
  const footerOwnerEl = document.getElementById('footerOwner');
  const siteCounterEl = document.getElementById('siteCounter');

  const searchInput = document.getElementById('searchInput');
  const sortSelect = document.getElementById('sortSelect');
  const viewGridBtn = document.getElementById('viewGridBtn');
  const viewListBtn = document.getElementById('viewListBtn');
  const categoryFiltersEl = document.getElementById('categoryFilters');
  const sitesGridEl = document.getElementById('sitesGrid');
  const emptyStateEl = document.getElementById('emptyState');

  const cmdPaletteBtn = document.getElementById('cmdPaletteBtn');
  const themeToggleBtn = document.getElementById('themeToggle');
  const addSiteBtn = document.getElementById('addSiteBtn');
  const emptyAddBtn = document.getElementById('emptyAddBtn');
  const exportBtn = document.getElementById('exportBtn');
  const resetDemoBtn = document.getElementById('resetDemoBtn');

  // Add/Edit Modal Elements
  const siteModal = document.getElementById('siteModal');
  const modalTitle = document.getElementById('modalTitle');
  const closeModalBtn = document.getElementById('closeModalBtn');
  const cancelModalBtn = document.getElementById('cancelModalBtn');
  const siteForm = document.getElementById('siteForm');

  const siteIdInput = document.getElementById('siteId');
  const siteTitleInput = document.getElementById('siteTitle');
  const siteIconInput = document.getElementById('siteIcon');
  const siteUrlInput = document.getElementById('siteUrl');
  const siteCategoryInput = document.getElementById('siteCategory');
  const siteStatusInput = document.getElementById('siteStatus');
  const siteDescInput = document.getElementById('siteDesc');
  const siteTagsInput = document.getElementById('siteTags');
  const sitePinnedInput = document.getElementById('sitePinned');

  // Confirmation Modal Elements
  const confirmModal = document.getElementById('confirmModal');
  const confirmModalTitle = document.getElementById('confirmModalTitle');
  const confirmModalMessage = document.getElementById('confirmModalMessage');
  const closeConfirmBtn = document.getElementById('closeConfirmBtn');
  const confirmCancelBtn = document.getElementById('confirmCancelBtn');
  const confirmOkBtn = document.getElementById('confirmOkBtn');

  // Command Palette Elements
  const cmdModal = document.getElementById('cmdModal');
  const cmdInput = document.getElementById('cmdInput');
  const cmdResultsEl = document.getElementById('cmdResults');

  const toastEl = document.getElementById('toast');

  // Safe localStorage wrappers
  function safeStorageGet(key, fallback = null) {
    try {
      const value = localStorage.getItem(key);
      return value !== null ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function safeStorageSet(key, value) {
    try {
      localStorage.setItem(key, value);
      return true;
    } catch {
      return false;
    }
  }

  function safeStorageRemove(key) {
    try {
      localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  // State
  let sites = loadSites();
  let activeCategory = 'All';
  let searchQuery = '';
  let sortMode = safeStorageGet(SORT_KEY, 'pinned');
  let viewMode = safeStorageGet(VIEW_KEY, 'grid');
  let toastTimer = null;
  let confirmResolver = null;
  let cmdItems = [];
  let cmdSelectedIndex = 0;

  if (!['pinned', 'name', 'category'].includes(sortMode)) {
    sortMode = 'pinned';
  }
  if (!['grid', 'list'].includes(viewMode)) {
    viewMode = 'grid';
  }

  // Helpers
  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return '#';
    if (/^(https?:\/\/|\/|\.\/|\.\.\/)/i.test(trimmed)) return trimmed;
    return `https://${trimmed}`;
  }

  function getDomain(url) {
    try {
      const parsed = new URL(safeUrl(url));
      return parsed.hostname.replace(/^www\./, '');
    } catch {
      return url;
    }
  }

  function getStatusClass(status) {
    switch ((status || '').toLowerCase()) {
      case 'live': return 'status-live-tag';
      case 'in progress': return 'status-wip-tag';
      case 'beta': return 'status-beta-tag';
      case 'archived': return 'status-archived-tag';
      default: return 'status-live-tag';
    }
  }

  function normalizeSite(site) {
    return {
      ...site,
      pinned: Boolean(site && site.pinned),
      tags: Array.isArray(site && site.tags) ? site.tags : []
    };
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      toastEl.classList.remove('show');
    }, 2600);
  }

  function fuzzyScore(query, text) {
    const q = query.trim().toLowerCase();
    if (!q) return 1;
    const t = String(text || '').toLowerCase();
    const directIdx = t.indexOf(q);
    if (directIdx !== -1) {
      return 1000 - directIdx;
    }
    let qi = 0;
    let score = 0;
    let consecutive = 0;
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
      if (t[ti] === q[qi]) {
        qi++;
        consecutive++;
        score += 10 + consecutive * 5;
      } else {
        consecutive = 0;
      }
    }
    return qi === q.length ? score : -1;
  }

  // Storage
  function loadSites() {
    const saved = safeStorageGet(STORAGE_KEY, null);
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.map(normalizeSite);
        }
      } catch {
        // Fallback to window.MY_WEBSITES
      }
    }
    return Array.isArray(window.MY_WEBSITES)
      ? window.MY_WEBSITES.map(normalizeSite)
      : [];
  }

  function saveSites() {
    if (!safeStorageSet(STORAGE_KEY, JSON.stringify(sites))) {
      showToast('Could not save to browser storage.');
    }
  }

  // Profile Init
  function initProfile() {
    const cfg = window.PROFILE_CONFIG || {};
    if (cfg.name) profileNameEl.textContent = cfg.name;
    if (cfg.initials) profileAvatarEl.textContent = cfg.initials;
    if (cfg.role) profileRoleEl.textContent = cfg.role;
    if (cfg.bio) profileBioEl.textContent = cfg.bio;
    if (cfg.owner) footerOwnerEl.textContent = cfg.owner;
  }

  // Theme
  function initTheme() {
    const saved = safeStorageGet(THEME_KEY, 'dark') || 'dark';
    document.documentElement.setAttribute('data-theme', saved === 'light' ? 'light' : 'dark');
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || 'dark';
    const next = current === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    safeStorageSet(THEME_KEY, next);
    showToast(`Switched to ${next === 'dark' ? 'Dark' : 'Light'} theme`);
  }

  // View & Sort
  function applyViewMode() {
    const isList = viewMode === 'list';
    sitesGridEl.classList.toggle('view-list', isList);
    viewGridBtn.classList.toggle('active', !isList);
    viewListBtn.classList.toggle('active', isList);
    viewGridBtn.setAttribute('aria-pressed', String(!isList));
    viewListBtn.setAttribute('aria-pressed', String(isList));
  }

  function setViewMode(nextMode) {
    viewMode = nextMode === 'list' ? 'list' : 'grid';
    safeStorageSet(VIEW_KEY, viewMode);
    applyViewMode();
  }

  function initControls() {
    sortSelect.value = sortMode;
    applyViewMode();
  }

  // Rendering
  function renderCategories() {
    const counts = new Map();
    let pinnedCount = 0;

    sites.forEach((site) => {
      if (site.pinned) pinnedCount++;
      const cat = (site.category || 'Uncategorized').trim();
      counts.set(cat, (counts.get(cat) || 0) + 1);
    });

    const categories = ['All', 'Pinned', ...Array.from(counts.keys())];
    if (!categories.includes(activeCategory)) {
      activeCategory = 'All';
    }

    categoryFiltersEl.innerHTML = categories
      .map((cat) => {
        const count =
          cat === 'All'
            ? sites.length
            : cat === 'Pinned'
            ? pinnedCount
            : counts.get(cat) || 0;
        const isActive = cat === activeCategory;
        const isPinnedPill = cat === 'Pinned';
        const label = isPinnedPill ? `★ Pinned (${count})` : `${escapeHtml(cat)} (${count})`;
        return `<button class="filter-pill ${isPinnedPill ? 'pill-pinned' : ''} ${isActive ? 'active' : ''}" data-category="${escapeHtml(cat)}" type="button" role="tab" aria-selected="${isActive}">${label}</button>`;
      })
      .join('');
  }

  function getFilteredAndSortedSites() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = sites.filter((site) => {
      const cat = (site.category || 'Uncategorized').trim();
      if (activeCategory === 'Pinned') {
        if (!site.pinned) return false;
      } else if (activeCategory !== 'All' && cat !== activeCategory) {
        return false;
      }

      if (!q) return true;
      const haystack = [
        site.title,
        site.url,
        site.category,
        site.description,
        site.status,
        ...(Array.isArray(site.tags) ? site.tags : [])
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });

    return filtered.slice().sort((a, b) => {
      const titleA = (a.title || '').toLowerCase();
      const titleB = (b.title || '').toLowerCase();
      const catA = (a.category || 'Uncategorized').toLowerCase();
      const catB = (b.category || 'Uncategorized').toLowerCase();

      if (sortMode === 'name') {
        return titleA.localeCompare(titleB);
      }
      if (sortMode === 'category') {
        const cmp = catA.localeCompare(catB);
        return cmp !== 0 ? cmp : titleA.localeCompare(titleB);
      }
      // Default: 'pinned' (Pinned First)
      const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
      if (pinDiff !== 0) return pinDiff;
      return titleA.localeCompare(titleB);
    });
  }

  function renderSites() {
    const filtered = getFilteredAndSortedSites();
    const pinnedTotal = sites.filter((s) => s.pinned).length;
    siteCounterEl.textContent = `${sites.length} ${sites.length === 1 ? 'Website' : 'Websites'} • ${pinnedTotal} Pinned`;

    if (filtered.length === 0) {
      sitesGridEl.innerHTML = '';
      emptyStateEl.classList.remove('hidden');
      return;
    }

    emptyStateEl.classList.add('hidden');
    sitesGridEl.innerHTML = filtered
      .map((site) => {
        const url = safeUrl(site.url);
        const domain = getDomain(url);
        const tags = Array.isArray(site.tags) ? site.tags : [];
        const icon = site.icon && site.icon.trim() ? escapeHtml(site.icon.trim()) : '🌐';
        const status = site.status || 'Live';
        const isPinned = Boolean(site.pinned);

        return `
          <article class="site-card ${isPinned ? 'is-pinned' : ''}" data-id="${escapeHtml(site.id)}">
            <div class="card-main">
              <div class="card-top">
                <div class="card-identity">
                  <div class="site-icon-box" aria-hidden="true">${icon}</div>
                  <div class="card-titles">
                    <h2 class="site-title" title="${escapeHtml(site.title)}">${escapeHtml(site.title)}</h2>
                    <span class="site-category">${escapeHtml(site.category || 'General')}</span>
                  </div>
                </div>
                <div class="card-top-right">
                  <button
                    class="btn-pin ${isPinned ? 'pinned' : ''}"
                    type="button"
                    data-action="pin"
                    data-id="${escapeHtml(site.id)}"
                    title="${isPinned ? 'Unpin website' : 'Pin website'}"
                    aria-label="${isPinned ? 'Unpin website' : 'Pin website'}"
                    aria-pressed="${isPinned}"
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="${isPinned ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                  </button>
                  <span class="card-status ${getStatusClass(status)}">${escapeHtml(status)}</span>
                </div>
              </div>

              <p class="site-desc">${escapeHtml(site.description || 'No description added yet.')}</p>
            </div>

            <div class="card-bottom">
              ${tags.length ? `<div class="site-tags">${tags.map((t) => `<span class="tag-chip">${escapeHtml(t)}</span>`).join('')}</div>` : ''}

              <div class="site-url-row" title="${escapeHtml(url)}">${escapeHtml(domain)} — ${escapeHtml(url)}</div>

              <div class="card-actions">
                <a class="btn btn-visit" href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">
                  <span>Visit Site</span>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
                </a>
                <button class="btn btn-card-icon" type="button" data-action="copy" data-url="${escapeHtml(url)}" title="Copy Link" aria-label="Copy link">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                </button>
                <button class="btn btn-card-icon" type="button" data-action="edit" data-id="${escapeHtml(site.id)}" title="Edit Website" aria-label="Edit website">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                </button>
                <button class="btn btn-card-icon danger" type="button" data-action="delete" data-id="${escapeHtml(site.id)}" title="Delete Website" aria-label="Delete website">
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  function renderAll() {
    renderCategories();
    renderSites();
  }

  // Add / Edit Modal Logic
  function openModal(site = null) {
    if (site) {
      modalTitle.textContent = 'Edit Website';
      siteIdInput.value = site.id;
      siteTitleInput.value = site.title || '';
      siteIconInput.value = site.icon || '';
      siteUrlInput.value = site.url || '';
      siteCategoryInput.value = site.category || '';
      siteStatusInput.value = site.status || 'Live';
      siteDescInput.value = site.description || '';
      siteTagsInput.value = Array.isArray(site.tags) ? site.tags.join(', ') : '';
      sitePinnedInput.checked = Boolean(site.pinned);
    } else {
      modalTitle.textContent = 'Add New Website';
      siteForm.reset();
      siteIdInput.value = '';
      siteStatusInput.value = 'Live';
      sitePinnedInput.checked = false;
    }
    siteModal.classList.remove('hidden');
    siteTitleInput.focus();
  }

  function closeModal() {
    siteModal.classList.add('hidden');
  }

  function handleFormSubmit(e) {
    e.preventDefault();
    const id = siteIdInput.value.trim();
    const title = siteTitleInput.value.trim();
    const url = safeUrl(siteUrlInput.value);
    const icon = siteIconInput.value.trim() || '🌐';
    const category = siteCategoryInput.value.trim() || 'Web Apps';
    const status = siteStatusInput.value;
    const description = siteDescInput.value.trim();
    const pinned = Boolean(sitePinnedInput.checked);
    const tags = siteTagsInput.value
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);

    if (!title || url === '#') {
      showToast('Please enter a valid website name and URL.');
      return;
    }

    if (id) {
      sites = sites.map((s) =>
        s.id === id ? { ...s, title, url, icon, category, status, description, tags, pinned } : s
      );
      showToast(`Updated "${title}"`);
    } else {
      const newSite = {
        id: `site-${Date.now()}`,
        title,
        url,
        icon,
        category,
        status,
        pinned,
        description,
        tags
      };
      sites.unshift(newSite);
      showToast(`Added "${title}"`);
    }

    saveSites();
    renderAll();
    closeModal();
  }

  // In-Page Confirmation Modal
  function openConfirm({ title = 'Confirm Action', message = 'Are you sure?', confirmText = 'Confirm' }) {
    return new Promise((resolve) => {
      confirmResolver = resolve;
      confirmModalTitle.textContent = title;
      confirmModalMessage.textContent = message;
      confirmOkBtn.textContent = confirmText;
      confirmModal.classList.remove('hidden');
      confirmOkBtn.focus();
    });
  }

  function closeConfirm(result) {
    confirmModal.classList.add('hidden');
    if (confirmResolver) {
      const resolver = confirmResolver;
      confirmResolver = null;
      resolver(Boolean(result));
    }
  }

  // Command Palette Logic
  function getCommandEntries(query) {
    const actions = [
      {
        type: 'action',
        id: 'action-toggle-theme',
        title: 'Toggle Theme',
        subtitle: 'Switch between Dark and Light color modes',
        icon: '🌓',
        badge: 'Action',
        searchText: 'toggle theme dark light mode appearance',
        run: () => toggleTheme()
      },
      {
        type: 'action',
        id: 'action-add-website',
        title: 'Add Website',
        subtitle: 'Add a new website card to your launchpad',
        icon: '➕',
        badge: 'Action',
        searchText: 'add website new site create link',
        run: () => openModal()
      },
      {
        type: 'action',
        id: 'action-export-sites',
        title: 'Export sites.js',
        subtitle: 'Download your current websites as sites.js',
        icon: '⬇️',
        badge: 'Action',
        searchText: 'export sites.js download backup json',
        run: () => exportSitesJs()
      }
    ];

    const siteEntries = sites.map((site) => {
      const url = safeUrl(site.url);
      const domain = getDomain(url);
      return {
        type: 'site',
        id: site.id,
        title: site.title || 'Untitled Website',
        subtitle: `${site.category || 'General'} • ${domain}`,
        icon: site.icon && site.icon.trim() ? site.icon.trim() : '🌐',
        badge: site.pinned ? '★ Pinned' : (site.status || 'Live'),
        searchText: [
          site.title,
          site.category,
          site.description,
          site.url,
          ...(Array.isArray(site.tags) ? site.tags : [])
        ].join(' '),
        pinned: Boolean(site.pinned),
        run: () => {
          window.open(url, '_blank', 'noopener,noreferrer');
          showToast(`Opened "${site.title}"`);
        }
      };
    });

    const scoredSites = siteEntries
      .map((entry) => {
        const baseScore = fuzzyScore(query, `${entry.title} ${entry.searchText}`);
        return {
          entry,
          score: baseScore >= 0 ? baseScore + (entry.pinned ? 15 : 0) : -1
        };
      })
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.entry);

    const scoredActions = actions
      .map((entry) => ({
        entry,
        score: fuzzyScore(query, `${entry.title} ${entry.searchText}`)
      }))
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.entry);

    return { sites: scoredSites, actions: scoredActions };
  }

  function renderCommandPalette() {
    const { sites: matchedSites, actions: matchedActions } = getCommandEntries(cmdInput.value);
    cmdItems = [...matchedSites, ...matchedActions];

    if (cmdSelectedIndex >= cmdItems.length) {
      cmdSelectedIndex = 0;
    }

    if (cmdItems.length === 0) {
      cmdResultsEl.innerHTML = `<div class="cmd-empty">No websites or actions matched "${escapeHtml(cmdInput.value.trim())}".</div>`;
      return;
    }

    let globalIdx = 0;
    let html = '';

    if (matchedSites.length > 0) {
      html += `<div class="cmd-group-label">Websites (${matchedSites.length})</div>`;
      html += matchedSites
        .map((item) => {
          const idx = globalIdx++;
          return `
            <button type="button" class="cmd-item ${idx === cmdSelectedIndex ? 'selected' : ''}" data-cmd-index="${idx}" role="option" aria-selected="${idx === cmdSelectedIndex}">
              <div class="cmd-item-left">
                <span class="cmd-item-icon" aria-hidden="true">${escapeHtml(item.icon)}</span>
                <div class="cmd-item-text">
                  <div class="cmd-item-title">${escapeHtml(item.title)}</div>
                  <div class="cmd-item-sub">${escapeHtml(item.subtitle)}</div>
                </div>
              </div>
              <span class="cmd-item-badge">${escapeHtml(item.badge)}</span>
            </button>
          `;
        })
        .join('');
    }

    if (matchedActions.length > 0) {
      html += `<div class="cmd-group-label">Quick Actions</div>`;
      html += matchedActions
        .map((item) => {
          const idx = globalIdx++;
          return `
            <button type="button" class="cmd-item ${idx === cmdSelectedIndex ? 'selected' : ''}" data-cmd-index="${idx}" role="option" aria-selected="${idx === cmdSelectedIndex}">
              <div class="cmd-item-left">
                <span class="cmd-item-icon" aria-hidden="true">${escapeHtml(item.icon)}</span>
                <div class="cmd-item-text">
                  <div class="cmd-item-title">${escapeHtml(item.title)}</div>
                  <div class="cmd-item-sub">${escapeHtml(item.subtitle)}</div>
                </div>
              </div>
              <span class="cmd-item-badge">${escapeHtml(item.badge)}</span>
            </button>
          `;
        })
        .join('');
    }

    cmdResultsEl.innerHTML = html;
  }

  function openCommandPalette() {
    closeModal();
    if (!confirmModal.classList.contains('hidden')) {
      closeConfirm(false);
    }
    cmdInput.value = '';
    cmdSelectedIndex = 0;
    renderCommandPalette();
    cmdModal.classList.remove('hidden');
    cmdInput.focus();
  }

  function closeCommandPalette() {
    cmdModal.classList.add('hidden');
  }

  function executeCommandAt(index) {
    const item = cmdItems[index];
    if (!item) return;
    closeCommandPalette();
    item.run();
  }

  // Export updated sites.js
  function exportSitesJs() {
    const profileJson = JSON.stringify(window.PROFILE_CONFIG || {}, null, 2);
    const sitesJson = JSON.stringify(sites, null, 2);
    const content = `/**\n * MY WEBSITE PROFILES — Data Configuration\n */\n\nwindow.PROFILE_CONFIG = ${profileJson};\n\nwindow.MY_WEBSITES = ${sitesJson};\n`;

    const blob = new Blob([content], { type: 'application/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sites.js';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('Exported sites.js! Replace your local sites.js to save permanently.');
  }

  // Event Listeners
  cmdPaletteBtn.addEventListener('click', openCommandPalette);
  themeToggleBtn.addEventListener('click', toggleTheme);
  addSiteBtn.addEventListener('click', () => openModal());
  emptyAddBtn.addEventListener('click', () => openModal());
  closeModalBtn.addEventListener('click', closeModal);
  cancelModalBtn.addEventListener('click', closeModal);
  exportBtn.addEventListener('click', exportSitesJs);

  sortSelect.addEventListener('change', (e) => {
    sortMode = e.target.value;
    safeStorageSet(SORT_KEY, sortMode);
    renderSites();
  });

  viewGridBtn.addEventListener('click', () => setViewMode('grid'));
  viewListBtn.addEventListener('click', () => setViewMode('list'));

  resetDemoBtn.addEventListener('click', async () => {
    const confirmed = await openConfirm({
      title: 'Reset Local Edits',
      message: 'Restore the default websites from sites.js? Any unsaved local edits or pins in this browser will be reset.',
      confirmText: 'Reset'
    });
    if (!confirmed) return;

    safeStorageRemove(STORAGE_KEY);
    safeStorageRemove(LEGACY_STORAGE_KEY);
    sites = Array.isArray(window.MY_WEBSITES)
      ? window.MY_WEBSITES.map(normalizeSite)
      : [];
    activeCategory = 'All';
    searchQuery = '';
    searchInput.value = '';
    renderAll();
    showToast('Restored sites from sites.js');
  });

  siteModal.addEventListener('click', (e) => {
    if (e.target === siteModal) closeModal();
  });

  confirmModal.addEventListener('click', (e) => {
    if (e.target === confirmModal) closeConfirm(false);
  });
  closeConfirmBtn.addEventListener('click', () => closeConfirm(false));
  confirmCancelBtn.addEventListener('click', () => closeConfirm(false));
  confirmOkBtn.addEventListener('click', () => closeConfirm(true));

  cmdModal.addEventListener('click', (e) => {
    if (e.target === cmdModal) closeCommandPalette();
  });

  cmdInput.addEventListener('input', () => {
    cmdSelectedIndex = 0;
    renderCommandPalette();
  });

  cmdInput.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (cmdItems.length > 0) {
        cmdSelectedIndex = (cmdSelectedIndex + 1) % cmdItems.length;
        renderCommandPalette();
        const activeEl = cmdResultsEl.querySelector('.cmd-item.selected');
        if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (cmdItems.length > 0) {
        cmdSelectedIndex = (cmdSelectedIndex - 1 + cmdItems.length) % cmdItems.length;
        renderCommandPalette();
        const activeEl = cmdResultsEl.querySelector('.cmd-item.selected');
        if (activeEl) activeEl.scrollIntoView({ block: 'nearest' });
      }
    } else if (e.key === 'Enter') {
      e.preventDefault();
      executeCommandAt(cmdSelectedIndex);
    }
  });

  cmdResultsEl.addEventListener('click', (e) => {
    const itemBtn = e.target.closest('[data-cmd-index]');
    if (!itemBtn) return;
    const idx = Number(itemBtn.getAttribute('data-cmd-index'));
    executeCommandAt(idx);
  });

  siteForm.addEventListener('submit', handleFormSubmit);

  searchInput.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderSites();
  });

  categoryFiltersEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-category]');
    if (!btn) return;
    activeCategory = btn.getAttribute('data-category');
    renderAll();
  });

  sitesGridEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;

    const action = btn.getAttribute('data-action');
    if (action === 'pin') {
      const id = btn.getAttribute('data-id');
      let updatedTitle = '';
      let nowPinned = false;
      sites = sites.map((s) => {
        if (s.id === id) {
          nowPinned = !Boolean(s.pinned);
          updatedTitle = s.title;
          return { ...s, pinned: nowPinned };
        }
        return s;
      });
      if (updatedTitle) {
        saveSites();
        renderAll();
        showToast(nowPinned ? `Pinned "${updatedTitle}"` : `Unpinned "${updatedTitle}"`);
      }
    } else if (action === 'copy') {
      const url = btn.getAttribute('data-url');
      try {
        await navigator.clipboard.writeText(url);
        showToast('Link copied to clipboard!');
      } catch {
        showToast('Copy failed — please copy from the card.');
      }
    } else if (action === 'edit') {
      const id = btn.getAttribute('data-id');
      const target = sites.find((s) => s.id === id);
      if (target) openModal(target);
    } else if (action === 'delete') {
      const id = btn.getAttribute('data-id');
      const target = sites.find((s) => s.id === id);
      if (!target) return;

      const confirmed = await openConfirm({
        title: 'Remove Website',
        message: `Remove "${target.title}" from your website list?`,
        confirmText: 'Remove'
      });
      if (confirmed) {
        sites = sites.filter((s) => s.id !== id);
        saveSites();
        renderAll();
        showToast(`Removed "${target.title}"`);
      }
    }
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (cmdModal.classList.contains('hidden')) {
        openCommandPalette();
      } else {
        closeCommandPalette();
      }
      return;
    }

    if (e.key === 'Escape') {
      if (!cmdModal.classList.contains('hidden')) {
        closeCommandPalette();
      } else if (!confirmModal.classList.contains('hidden')) {
        closeConfirm(false);
      } else if (!siteModal.classList.contains('hidden')) {
        closeModal();
      } else if (document.activeElement === searchInput && searchInput.value) {
        searchInput.value = '';
        searchQuery = '';
        renderSites();
      }
      return;
    }

    const anyModalOpen =
      !siteModal.classList.contains('hidden') ||
      !confirmModal.classList.contains('hidden') ||
      !cmdModal.classList.contains('hidden');

    if (e.key === '/' && document.activeElement !== searchInput && !anyModalOpen) {
      const tag = (document.activeElement?.tagName || '').toLowerCase();
      if (tag !== 'input' && tag !== 'textarea' && tag !== 'select') {
        e.preventDefault();
        searchInput.focus();
      }
    }
  });

  // Boot
  initTheme();
  initProfile();
  initControls();
  renderAll();
})();
