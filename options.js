document.addEventListener('DOMContentLoaded', () => {
  const postTemplate = document.getElementById('postTemplate');
  const mappingBody = document.getElementById('mappingBody');
  const addMappingBtn = document.getElementById('addMapping');
  const autoTags = document.getElementById('autoTags');
  const autoDownload = document.getElementById('autoDownload');
  const pasteImages = document.getElementById('pasteImages');
  const saveBtn = document.getElementById('saveBtn');
  const resetBtn = document.getElementById('resetBtn');
  const status = document.getElementById('status');
  const mappingSearch = document.getElementById('mappingSearch');
  const categoriesUrl = chrome.runtime.getURL('categories.json');
  let baseCategories = [];

  const DEFAULT_SETTINGS = {
    postTemplate: '{{title}}\n{{author}}\nPublish Date: {{date}}\nPublished In: {{source}}\n\n{{content}}',
    mapping: [],
    autoTags: true,
    autoDownload: true,
    pasteImages: true,
    dateFormat: 'MMMM D, YYYY',
    prefilledCategories: 'Economy, Finance, IT'
  };

  async function loadSettings() {
    const items = await new Promise(resolve => chrome.storage.sync.get(DEFAULT_SETTINGS, resolve));
    postTemplate.value = items.postTemplate;
    autoTags.checked = items.autoTags;
    autoDownload.checked = items.autoDownload;
    pasteImages.checked = items.pasteImages;
    document.getElementById('dateFormat').value = items.dateFormat;
    document.getElementById('prefilledCategories').value = items.prefilledCategories;

    let mapping = items.mapping;
    if (!mapping || mapping.length === 0) {
      mapping = await readCategories(true);
      chrome.storage.sync.set({ mapping });
    }

    rebuildMappingTable(mapping);
    applyMappingFilter(mappingSearch?.value || '');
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
      prefilledCategories: document.getElementById('prefilledCategories').value.trim()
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

  loadSettings();
});
