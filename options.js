document.addEventListener('DOMContentLoaded', () => {
  const postTemplate = document.getElementById('postTemplate');
  const mappingBody = document.getElementById('mappingBody');
  const addMappingBtn = document.getElementById('addMapping');
  const dictionaryBody = document.getElementById('dictionaryBody');
  const dictionaryKeyword = document.getElementById('dictionaryKeyword');
  const dictionaryCategory = document.getElementById('dictionaryCategory');
  const addDictionaryBtn = document.getElementById('addDictionary');
  const autoTags = document.getElementById('autoTags');
  const autoDownload = document.getElementById('autoDownload');
  const pasteImages = document.getElementById('pasteImages');
  const saveBtn = document.getElementById('saveBtn');
  const resetBtn = document.getElementById('resetBtn');
  const status = document.getElementById('status');
  const mappingSearch = document.getElementById('mappingSearch');
  const categoriesUrl = chrome.runtime.getURL('categories.json');
  const sourceMappingBody = document.getElementById('sourceMappingBody');
  const addSourceMappingBtn = document.getElementById('addSourceMapping');
  const sourceDomainInput = document.getElementById('sourceDomain');
  const sourceFriendlyInput = document.getElementById('sourceFriendly');
  const ignoreAuthorInput = document.getElementById('ignoreAuthorInput');
  const addIgnoreAuthorBtn = document.getElementById('addIgnoreAuthor');
  const ignoreAuthorList = document.getElementById('ignoreAuthorList');
  const importSettingsInput = document.getElementById('importSettingsInput');
  const importSettingsBtn = document.getElementById('importSettingsBtn');
  const exportSettingsBtn = document.getElementById('exportSettingsBtn');
  const loadDefaultsBtn = document.getElementById('loadDefaultsBtn');
  let baseCategories = [];
  let currentDictionary = [];
  let currentIgnoredAuthors = [];
  const DEFAULT_SETTINGS_SOURCE = chrome.runtime.getURL('default-settings.json');
  const FALLBACK_DEFAULTS = {
    postTemplate: '{{title}}\n{{author}}\nPublish Date: {{date}}\nPublished In: {{source}}\n\n{{content}}',
    mapping: [],
    autoTags: true,
    autoDownload: true,
    pasteImages: true,
    dateFormat: 'MMMM D, YYYY',
    prefilledCategories: 'Economy, Finance, IT',
    categoryDictionary: [],
    sourceMapping: {
      'radio.gov.pk': 'Radio Pakistan',
      'samaa.tv': 'Samaa TV',
      'dunyanews.tv': 'Dunya News',
      'tribune.com.pk': 'The Express Tribune',
      'brecorder.com': 'Business Recorder',
      'arabnews.com': 'Arab News',
      'wsj.com': 'The Wall Street Journal',
      'app.com.pk': 'Associated Press of Pakistan',
      'mettisglobal.news': 'Mettis Global',
      'propakistani.pk': 'ProPakistani'
    },
    ignoredAuthors: ['MG News', 'Mettis Global', 'Mettis Link News', 'Admin', 'Associated Press of Pakistan', 'APP']
  };
  let cachedDefaults = null;

  async function loadDefaults() {
    if (cachedDefaults) return cachedDefaults;
    try {
      const response = await fetch(DEFAULT_SETTINGS_SOURCE);
      if (response.ok) {
        cachedDefaults = await response.json();
      }
    } catch (error) {
      console.warn('Could not load default settings file.', error);
    }
    cachedDefaults = cachedDefaults || FALLBACK_DEFAULTS;
    return cachedDefaults;
  }

  async function snapshotDefaults() {
    const defaults = await loadDefaults();
    return JSON.parse(JSON.stringify(defaults));
  }

  async function loadSettings() {
    const defaults = await snapshotDefaults();
    const items = await new Promise(resolve => chrome.storage.sync.get(defaults, resolve));
    postTemplate.value = items.postTemplate;
    autoTags.checked = items.autoTags;
    autoDownload.checked = items.autoDownload;
    pasteImages.checked = items.pasteImages;
    document.getElementById('dateFormat').value = items.dateFormat;
    document.getElementById('prefilledCategories').value = items.prefilledCategories;

    currentIgnoredAuthors = Array.isArray(items.ignoredAuthors) ? items.ignoredAuthors : (defaults.ignoredAuthors || []);
    renderIgnoredAuthors();
    renderSourceMapping(items.sourceMapping || defaults.sourceMapping || {});

    let mapping = items.mapping;
    if (!mapping || mapping.length === 0) {
      mapping = await readCategories(true);
      chrome.storage.sync.set({ mapping });
    }

    rebuildMappingTable(mapping);
    applyMappingFilter(mappingSearch?.value || '');
    await loadDictionary();
  }

  function addMappingRow(keyword = '', category = '') {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" class="map-kw" value="${keyword}" placeholder="keyword"></td>
      <td><input type="text" class="map-cat" value="${category}" placeholder="category"></td>
      <td><button class="btn-secondary" style="padding:3px 8px; font-size:12px;">✕</button></td>
    `;
    tr.querySelector('button').addEventListener('click', () => tr.remove());
    mappingBody.appendChild(tr);
  }

  function rebuildMappingTable(mapping) {
    mappingBody.innerHTML = '';
    mapping.forEach(m => addMappingRow(m.keyword, m.category));
  }

  function applyMappingFilter(query = '') {
    const normalized = query.trim().toLowerCase();
    mappingBody.querySelectorAll('tr').forEach(tr => {
      const kw = tr.querySelector('.map-kw')?.value.toLowerCase() || '';
      const cat = tr.querySelector('.map-cat')?.value.toLowerCase() || '';
      const matches = !normalized || kw.includes(normalized) || cat.includes(normalized);
      tr.style.display = matches ? '' : 'none';
    });
  }

  async function readCategories(force = false) {
    if (force || baseCategories.length === 0) {
      try {
        const response = await fetch(categoriesUrl);
        const data = await response.json();
        baseCategories = Array.isArray(data) ? data : [];
      } catch (error) {
        console.error('Failed to load categories.json:', error);
        baseCategories = [];
      }
    }
    return baseCategories;
  }

  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
      const tag = chip.getAttribute('data-tag');
      const cursorPos = postTemplate.selectionStart;
      const textBefore = postTemplate.value.substring(0, cursorPos);
      const textAfter = postTemplate.value.substring(postTemplate.selectionEnd);
      postTemplate.value = textBefore + tag + textAfter;
      postTemplate.focus();
      const newPos = cursorPos + tag.length;
      postTemplate.setSelectionRange(newPos, newPos);
    });
  });

  addMappingBtn.addEventListener('click', () => addMappingRow());
  addDictionaryBtn.addEventListener('click', () => {
    const keyword = (dictionaryKeyword.value || '').trim();
    const category = (dictionaryCategory.value || '').trim();
    if (!keyword || !category) return;
    addDictionaryEntry(keyword, category);
    dictionaryKeyword.value = '';
    dictionaryCategory.value = '';
  });

  addSourceMappingBtn.addEventListener('click', () => {
    const domain = (sourceDomainInput.value || '').trim();
    const friendly = (sourceFriendlyInput.value || '').trim();
    if (!domain || !friendly) return;
    addSourceMappingRow(domain, friendly);
    sourceDomainInput.value = '';
    sourceFriendlyInput.value = '';
  });

  addIgnoreAuthorBtn.addEventListener('click', () => {
    addIgnoredAuthor(ignoreAuthorInput.value);
    ignoreAuthorInput.value = '';
  });

  importSettingsBtn.addEventListener('click', () => importSettingsInput.click());
  importSettingsInput.addEventListener('change', handleImportFile);
  exportSettingsBtn.addEventListener('click', handleExportSettings);
  loadDefaultsBtn.addEventListener('click', async () => {
    const defaults = await snapshotDefaults();
    chrome.storage.sync.set(defaults, () => {
      loadSettings();
      showStatus('Defaults loaded');
    });
  });

  resetBtn.addEventListener('click', () => {
    if (confirm('Reset settings to defaults?')) {
      chrome.storage.sync.clear(() => {
        loadSettings();
        showStatus('Settings reset');
      });
    }
  });

  mappingSearch?.addEventListener('input', event => applyMappingFilter(event.target.value));

  saveBtn.addEventListener('click', () => {
    const mapping = [];
    document.querySelectorAll('#mappingBody tr').forEach(tr => {
      const kw = tr.querySelector('.map-kw').value.trim();
      const cat = tr.querySelector('.map-cat').value.trim();
      if (kw && cat) mapping.push({ keyword: kw, category: cat });
    });

    const settings = {
      postTemplate: postTemplate.value.trim(),
      mapping,
      autoTags: autoTags.checked,
      autoDownload: autoDownload.checked,
      pasteImages: pasteImages.checked,
      dateFormat: document.getElementById('dateFormat').value.trim(),
      prefilledCategories: document.getElementById('prefilledCategories').value.trim(),
      categoryDictionary: currentDictionary,
      sourceMapping: gatherSourceMapping(),
      ignoredAuthors: currentIgnoredAuthors.slice()
    };

    chrome.storage.sync.set(settings, () => showStatus('Settings saved'));
  });

  function showStatus(text) {
    status.textContent = text;
    status.style.display = 'block';
    setTimeout(() => {
        status.style.display = 'none';
    }, 2000);
  }

  async function loadDictionary() {
    const result = await new Promise(resolve => chrome.storage.sync.get({ categoryDictionary: [] }, resolve));
    currentDictionary = Array.isArray(result.categoryDictionary) ? result.categoryDictionary : [];
    renderDictionary();
  }

  function renderDictionary() {
    if (!dictionaryBody) return;
    dictionaryBody.innerHTML = '';
    if (currentDictionary.length === 0) {
      dictionaryBody.innerHTML = '<tr><td colspan="3" style="color:#6b7280; font-size:12px;">No dictionary entries yet.</td></tr>';
      return;
    }
    currentDictionary.forEach(entry => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${entry.keyword}</td>
        <td>${entry.category}</td>
        <td><button class="btn-secondary" style="padding:3px 8px; font-size:12px;">✕</button></td>
      `;
      tr.querySelector('button').addEventListener('click', () => {
        currentDictionary = currentDictionary.filter(d => !(d.keyword === entry.keyword && d.category === entry.category));
        persistDictionary();
        renderDictionary();
      });
      dictionaryBody.appendChild(tr);
    });
  }

  function addDictionaryEntry(keyword, category) {
    const normalizedKeyword = keyword.toLowerCase().trim();
    const normalizedCategory = category.toLowerCase().trim();
    if (!normalizedKeyword || !normalizedCategory) return;
    const exists = currentDictionary.some(entry =>
      entry.keyword.toLowerCase().trim() === normalizedKeyword &&
      entry.category.toLowerCase().trim() === normalizedCategory
    );
    if (exists) return;
    currentDictionary.push({ keyword: keyword.trim(), category: category.trim() });
    persistDictionary();
    renderDictionary();
  }

  function persistDictionary() {
    chrome.storage.sync.set({ categoryDictionary: currentDictionary });
  }

  function renderSourceMapping(mapping = {}) {
    if (!sourceMappingBody) return;
    sourceMappingBody.innerHTML = '';
    const entries = Object.entries(mapping).filter(([domain, friendly]) => domain && friendly);
    if (entries.length === 0) {
      const placeholder = document.createElement('tr');
      placeholder.innerHTML = '<td colspan="3" style="color:#6b7280; font-size:12px;">No overrides yet.</td>';
      sourceMappingBody.appendChild(placeholder);
      return;
    }
    entries.sort((a, b) => a[0].localeCompare(b[0]));
    entries.forEach(([domain, friendly]) => addSourceMappingRow(domain, friendly));
  }

  function addSourceMappingRow(domain = '', friendly = '') {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" class="source-domain" value="${domain}" placeholder="domain.com"></td>
      <td><input type="text" class="source-name" value="${friendly}" placeholder="Friendly name"></td>
      <td><button class="btn-secondary" style="padding:3px 8px; font-size:12px;">✕</button></td>
    `;
    tr.querySelector('button').addEventListener('click', () => tr.remove());
    sourceMappingBody.appendChild(tr);
  }

  function gatherSourceMapping() {
    const mapping = {};
    sourceMappingBody.querySelectorAll('tr').forEach(tr => {
      const domainInput = tr.querySelector('.source-domain');
      const friendlyInput = tr.querySelector('.source-name');
      if (!domainInput || !friendlyInput) return;
      const domain = domainInput.value.trim();
      const friendly = friendlyInput.value.trim();
      if (domain && friendly) {
        mapping[domain] = friendly;
      }
    });
    return mapping;
  }

  function renderIgnoredAuthors() {
    if (!ignoreAuthorList) return;
    ignoreAuthorList.innerHTML = '';
    if (currentIgnoredAuthors.length === 0) {
      const hint = document.createElement('span');
      hint.style.color = '#6b7280';
      hint.style.fontSize = '12px';
      hint.textContent = 'No ignored authors configured.';
      ignoreAuthorList.appendChild(hint);
      return;
    }
    currentIgnoredAuthors.forEach(author => {
      const chip = document.createElement('div');
      chip.className = 'author-pebble';
      chip.innerHTML = `${author}<span title="remove">×</span>`;
      chip.querySelector('span').addEventListener('click', () => removeIgnoredAuthor(author));
      ignoreAuthorList.appendChild(chip);
    });
  }

  function addIgnoredAuthor(name) {
    const normalized = (name || '').trim();
    if (!normalized) return;
    const exists = currentIgnoredAuthors.some(existing => existing.toLowerCase() === normalized.toLowerCase());
    if (exists) return;
    currentIgnoredAuthors.push(normalized);
    renderIgnoredAuthors();
  }

  function removeIgnoredAuthor(name) {
    currentIgnoredAuthors = currentIgnoredAuthors.filter(author => author.toLowerCase() !== name.toLowerCase());
    renderIgnoredAuthors();
  }

  async function handleImportFile(event) {
    const file = event.target?.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      const allowedKeys = ['postTemplate', 'mapping', 'categoryDictionary', 'autoTags', 'autoDownload', 'pasteImages', 'dateFormat', 'prefilledCategories', 'sourceMapping', 'ignoredAuthors'];
      const payload = {};
      allowedKeys.forEach(key => {
        if (key in parsed) {
          payload[key] = parsed[key];
        }
      });
      if (!Object.keys(payload).length) {
        showStatus('No recognizable fields found');
        return;
      }
      await new Promise(resolve => chrome.storage.sync.set(payload, resolve));
      await loadSettings();
      showStatus('Settings imported');
    } catch (error) {
      console.error('Import failed', error);
      showStatus('Import failed');
    } finally {
      event.target.value = '';
    }
  }

  async function handleExportSettings() {
    const defaults = await snapshotDefaults();
    const settings = await new Promise(resolve => chrome.storage.sync.get(defaults, resolve));
    const blob = new Blob([JSON.stringify(settings, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'wp-extractor-settings.json';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showStatus('Settings exported');
  }

  loadSettings();
});
