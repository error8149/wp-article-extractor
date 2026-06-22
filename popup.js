// popup.js — site selector, one-click extract+post, and local-only site settings.
// No passwords are ever stored or sent. Posting happens through your own
// logged-in WordPress session inside the editor tab.

// Default labels (URLs left blank — you paste your own New Post links in Settings).
const DEFAULT_SITES = [
  { label: "PEconomist", url: "" },
  { label: "Political Prism", url: "" }
];

const els = {};
document.addEventListener('DOMContentLoaded', () => {
  els.mainSection     = document.getElementById('mainSection');
  els.settingsSection = document.getElementById('settingsSection');
  els.siteSelect      = document.getElementById('siteSelect');
  els.postBtn         = document.getElementById('postBtn');
  els.settingsToggle  = document.getElementById('settingsToggle');
  els.settingsBack    = document.getElementById('settingsBack');
  els.siteRows        = document.getElementById('siteRows');
  els.addSiteBtn      = document.getElementById('addSiteBtn');
  els.saveSettingsBtn = document.getElementById('saveSettingsBtn');
  els.status          = document.getElementById('status');

  loadSites().then(sites => {
    populateSelect(sites);
    // If nothing is configured yet, nudge the user to settings.
    const anyConfigured = sites.some(s => s.url && s.url.trim());
    if (!anyConfigured) {
      showSettings(sites);
      setStatus('Add your sites’ "New Post" links to get started.', '#50575e');
    }
  });

  els.postBtn.addEventListener('click', onPost);
  els.settingsToggle.addEventListener('click', () => loadSites().then(showSettings));
  els.settingsBack.addEventListener('click', () => { hide(els.settingsSection); show(els.mainSection); setStatus(''); });
  els.addSiteBtn.addEventListener('click', () => addSiteRow({ label: '', url: '' }));
  els.saveSettingsBtn.addEventListener('click', onSaveSettings);
});

/* ---------- storage helpers ---------- */
function loadSites() {
  return new Promise(resolve => {
    chrome.storage.local.get('sites', res => {
      let sites = res.sites;
      if (!Array.isArray(sites) || sites.length === 0) sites = DEFAULT_SITES.slice();
      resolve(sites);
    });
  });
}
function saveSites(sites) {
  return new Promise(resolve => chrome.storage.local.set({ sites }, resolve));
}

/* ---------- main UI ---------- */
function populateSelect(sites) {
  els.siteSelect.innerHTML = '';
  sites.forEach((s, i) => {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = s.label + (s.url ? '' : '  (not set up)');
    opt.disabled = !s.url;
    els.siteSelect.appendChild(opt);
  });
  // Select the first configured site by default.
  const firstReady = sites.findIndex(s => s.url && s.url.trim());
  if (firstReady !== -1) els.siteSelect.value = String(firstReady);
}

async function onPost() {
  setStatus('Extracting article…', '#50575e');
  els.postBtn.disabled = true;
  try {
    const sites = await loadSites();
    const idx = parseInt(els.siteSelect.value, 10);
    const site = sites[idx];
    if (!site || !site.url || !site.url.trim()) {
      throw new Error('That site has no "New Post" link saved. Open Settings to add it.');
    }

    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) throw new Error('No active tab.');

    // Run the (unchanged) extraction scripts on the current article page.
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['Readability.js'] });
    const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
    const data = results && results[0] && results[0].result;

    if (!data || data.error) throw new Error((data && data.error) || 'Extraction failed.');
    if (!data.chunks || data.chunks.length === 0) throw new Error('No article text found on this page.');

    setStatus('Opening ' + site.label + ' editor…', '#50575e');

    // Hand off to the background worker: it opens the editor tab and injects
    // everything under your logged-in session.
    const resp = await chrome.runtime.sendMessage({
      type: 'POST_ARTICLE',
      article: data,
      editorUrl: site.url.trim(),
      siteLabel: site.label
    });

    if (resp && resp.ok) {
      setStatus('Draft is being created in a new tab — review & publish there.', 'green');
      setTimeout(() => window.close(), 1200);
    } else {
      throw new Error((resp && resp.error) || 'Could not start the post.');
    }
  } catch (e) {
    setStatus('Error: ' + e.message, '#dc3232');
  } finally {
    els.postBtn.disabled = false;
  }
}

/* ---------- settings UI ---------- */
function showSettings(sites) {
  els.siteRows.innerHTML = '';
  (sites && sites.length ? sites : DEFAULT_SITES).forEach(addSiteRow);
  hide(els.mainSection);
  show(els.settingsSection);
}

function addSiteRow(site) {
  const row = document.createElement('div');
  row.className = 'site-row';
  row.innerHTML =
    '<label>Site name</label>' +
    '<input type="text" class="site-label" placeholder="e.g. PEconomist">' +
    '<label>New Post link</label>' +
    '<input type="text" class="site-url" placeholder="https://yoursite/your-admin/post-new.php">' +
    '<p class="small">Stored only on this computer.</p>' +
    '<button class="link-btn remove-site">Remove this site</button>';
  row.querySelector('.site-label').value = site.label || '';
  row.querySelector('.site-url').value = site.url || '';
  row.querySelector('.remove-site').addEventListener('click', () => row.remove());
  els.siteRows.appendChild(row);
}

async function onSaveSettings() {
  const rows = Array.from(els.siteRows.querySelectorAll('.site-row'));
  const sites = [];
  for (const r of rows) {
    const label = r.querySelector('.site-label').value.trim();
    let url = r.querySelector('.site-url').value.trim();
    if (!label && !url) continue;
    if (url && !/^https?:\/\//i.test(url)) {
      setStatus('Each link must start with https:// — check "' + (label || 'a site') + '".', '#dc3232');
      return;
    }
    sites.push({ label: label || 'Untitled site', url });
  }
  if (sites.length === 0) { setStatus('Add at least one site.', '#dc3232'); return; }

  await saveSites(sites);
  populateSelect(sites);
  hide(els.settingsSection);
  show(els.mainSection);
  setStatus('Settings saved ✓', 'green');
}

/* ---------- tiny helpers ---------- */
function show(el) { el.classList.remove('hidden'); }
function hide(el) { el.classList.add('hidden'); }
function setStatus(msg, color) {
  els.status.textContent = msg || '';
  els.status.style.color = color || '#50575e';
}
