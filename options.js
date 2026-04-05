document.addEventListener('DOMContentLoaded', () => {
  const postTemplate = document.getElementById('postTemplate');
  const mappingBody = document.getElementById('mappingBody');
  const addMappingBtn = document.getElementById('addMapping');
  const autoTags = document.getElementById('autoTags');
  const autoDownload = document.getElementById('autoDownload');
  const saveBtn = document.getElementById('saveBtn');
  const resetBtn = document.getElementById('resetBtn');
  const status = document.getElementById('status');

  // Default Settings Constants
  const DEFAULT_SETTINGS = {
    postTemplate: '{{prefilledCategories}}\nAuthor: {{author}}\nPublish Date: {{date}}\nPublished In: {{source}}\n\n(PE article)\n\n{{content}}',
    mapping: [
      // Economy & Finance
      { keyword: 'economy', category: 'Economy' },
      { keyword: 'gdp', category: 'Economy' },
      { keyword: 'inflation', category: 'Economy' },
      { keyword: 'imf', category: 'Economy' },
      { keyword: 'budget', category: 'Economy' },
      { keyword: 'finance', category: 'Finance & business' },
      { keyword: 'business', category: 'Finance & business' },
      { keyword: 'banking', category: 'Finance & business' },
      { keyword: 'stocks', category: 'Finance & business' },
      { keyword: 'market', category: 'Finance & business' },
      { keyword: 'investment', category: 'Finance & business' },
      { keyword: 'kse', category: 'Finance & business' },
      { keyword: 'kse-100', category: 'Finance & business' },
      { keyword: 'kse100', category: 'Finance & business' },
      { keyword: 'bulls', category: 'Finance & business' },
      { keyword: 'bears', category: 'Finance & business' },
      { keyword: 'profit-taking', category: 'Finance & business' },
      { keyword: 'interbank', category: 'Finance & business' },
      { keyword: 'dividend', category: 'Finance & business' },
      { keyword: 'sbp', category: 'Finance & business' },
      { keyword: 'digital payments', category: 'Finance & business' },
      { keyword: 'retail transactions', category: 'Finance & business' },
      { keyword: 'cashless economy', category: 'Finance & business' },
      { keyword: 'remittances', category: 'Finance & business' },
      { keyword: 'monetary policy', category: 'Finance & business' },
      { keyword: 'forex', category: 'Finance & business' },
      { keyword: 'commodities', category: 'Finance & business' },
      { keyword: 'debt', category: 'Finance & business' },
      { keyword: 'mutual funds', category: 'Finance & business' },
      { keyword: 'equity', category: 'Finance & business' },
      { keyword: 'sbp reserves', category: 'Finance & business' },
      { keyword: 'liquid reserves', category: 'Finance & business' },

      // IT & Technology
      { keyword: 'IT', category: 'IT' },
      { keyword: 'technology', category: 'IT' },
      { keyword: 'digital', category: 'IT' },
      { keyword: 'software', category: 'IT' },
      { keyword: 'fintech', category: 'IT' },
      { keyword: 'raast', category: 'IT' },
      { keyword: 'crypto', category: 'IT' },
      { keyword: 'telecom', category: 'IT' },
      { keyword: 'digital ecosystem', category: 'IT' },
      { keyword: 'qr payments', category: 'IT' },
      { keyword: 'crypto bridge', category: 'IT' },
      { keyword: '3g', category: 'IT' },
      { keyword: '4g', category: 'IT' },
      { keyword: '5g', category: 'IT' },

      // Energy
      { keyword: 'energy', category: 'Energy' },
      { keyword: 'power', category: 'Energy' },
      { keyword: 'electricity', category: 'Energy' },
      { keyword: 'oil', category: 'Energy' },
      { keyword: 'gas', category: 'Energy' },
      { keyword: 'hydroelectric', category: 'Energy' },
      { keyword: 'casa-1000', category: 'Energy' },
      { keyword: 'ogdcl', category: 'Energy' },
      { keyword: 'drilling', category: 'Energy' },
      { keyword: 'exploration', category: 'Energy' },
      { keyword: 'transmission line', category: 'Energy' },
      { keyword: 'nepra', category: 'Energy' },
      { keyword: 'upstream production', category: 'Energy' },
      { keyword: 'horizontal oil well', category: 'Energy' },
      { keyword: 'circular debt', category: 'Energy' },

      // Agriculture
      { keyword: 'agriculture', category: 'Agriculture' },
      { keyword: 'crops', category: 'Agriculture' },
      { keyword: 'wheat', category: 'Agriculture' },
      { keyword: 'yield', category: 'Agriculture' },
      { keyword: 'irrigation', category: 'Agriculture' },
      { keyword: 'smart farming', category: 'Agriculture' },
      { keyword: 'mechanization', category: 'Agriculture' },
      { keyword: 'subsidy', category: 'Agriculture' },

      // Trade & Industry
      { keyword: 'trade', category: 'Commerce & Trade' },
      { keyword: 'export', category: 'Commerce & Trade' },
      { keyword: 'import', category: 'Commerce & Trade' },
      { keyword: 'pta', category: 'Commerce & Trade' },
      { keyword: 'industry', category: 'Industry & Production' },
      { keyword: 'manufacturing', category: 'Industry & Production' },
      { keyword: 'production', category: 'Industry & Production' },
      { keyword: 'cement', category: 'Industry & Production' },
      { keyword: 'automobile', category: 'Industry & Production' },
      { keyword: 'carbase', category: 'Industry & Production' },

      // SIFC & CPEC
      { keyword: 'SIFC', category: 'SIFC' },
      { keyword: 'CPEC', category: 'CPEC' },
      { keyword: 'china-pakistan', category: 'CPEC' },
      { keyword: 'mines', category: 'Mines & Minerals' },
      { keyword: 'minerals', category: 'Mines & Minerals' },
      { keyword: 'mining', category: 'Mines & Minerals' },

      // Stories / General / International
      { keyword: 'stories', category: 'Stories' },
      { keyword: 'international', category: 'Stories' },
      { keyword: 'diplomacy', category: 'Stories' },
      { keyword: 'foreign', category: 'Stories' },
      { keyword: 'mediation', category: 'Stories' },
      { keyword: 'peace efforts', category: 'Stories' },
      { keyword: 'envoy', category: 'Stories' },
      { keyword: 'ambassador', category: 'Stories' },
      { keyword: 'diaspora', category: 'Stories' },
      { keyword: 'd-8', category: 'Stories' },
      { keyword: 'summit', category: 'Stories' },
      { keyword: 'middle east', category: 'Stories' },
      { keyword: 'visit', category: 'Stories' },
      { keyword: 'strategic communication', category: 'Stories' },
      { keyword: 'istanbul', category: 'Stories' },
      { keyword: 'foreign office', category: 'Stories' },
      { keyword: 'bilateral', category: 'Stories' },
      { keyword: 'minister', category: 'Stories' },
      { keyword: 'national assembly', category: 'Stories' },
      { keyword: 'world', category: 'Stories' },
      { keyword: 'global', category: 'Stories' },
      { keyword: 'lifestyle', category: 'Stories' },
      { keyword: 'entertainment', category: 'Stories' },
      { keyword: 'celebrities', category: 'Stories' },
      { keyword: 'tourism', category: 'Stories' },
      { keyword: 'kashmir', category: 'Stories' },
      { keyword: 'south asia', category: 'Stories' },
      { keyword: 'national', category: 'Stories' },

      // Source/Contextual Fallbacks
      { keyword: 'propakistani', category: 'Economy' },
      { keyword: 'mettis global', category: 'Economy' },
      { keyword: 'mettis news', category: 'Economy' },
      { keyword: 'app.com.pk', category: 'Stories' },
      { keyword: 'radio pakistan', category: 'Stories' }
    ],
    autoTags: true,
    autoDownload: true,
    pasteImages: true,
    dateFormat: 'MMMM D, YYYY',
    prefilledCategories: 'Economy, Finance, IT'
  };

  // Load Settings
  function loadSettings() {
    chrome.storage.sync.get(DEFAULT_SETTINGS, (items) => {
      postTemplate.value = items.postTemplate;
      autoTags.checked = items.autoTags;
      autoDownload.checked = items.autoDownload;
      document.getElementById('pasteImages').checked = items.pasteImages;
      document.getElementById('dateFormat').value = items.dateFormat;
      document.getElementById('prefilledCategories').value = items.prefilledCategories;
      
      mappingBody.innerHTML = '';
      items.mapping.forEach(m => addMappingRow(m.keyword, m.category));
    });
  }

  function addMappingRow(keyword = '', category = '') {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" class="map-kw" value="${keyword}" placeholder="e.g. kse100"></td>
      <td><input type="text" class="map-cat" value="${category}" placeholder="e.g. Finance"></td>
      <td><button class="btn btn-outline btn-danger btn-sm remove-row" style="padding: 4px 8px;">✕</button></td>
    `;
    tr.querySelector('.remove-row').addEventListener('click', () => {
        tr.style.opacity = '0';
        tr.style.transform = 'translateX(20px)';
        setTimeout(() => tr.remove(), 200);
    });
    mappingBody.appendChild(tr);
  }

  // Chip Insertion Logic
  document.querySelectorAll('.chip').forEach(chip => {
    chip.addEventListener('click', () => {
        const tag = chip.getAttribute('data-tag');
        const cursorPos = postTemplate.selectionStart;
        const textBefore = postTemplate.value.substring(0, cursorPos);
        const textAfter = postTemplate.value.substring(postTemplate.selectionEnd);
        
        postTemplate.value = textBefore + tag + textAfter;
        postTemplate.focus();
        
        // Move cursor after the inserted tag
        const newPos = cursorPos + tag.length;
        postTemplate.setSelectionRange(newPos, newPos);
    });
  });

  addMappingBtn.addEventListener('click', () => addMappingRow());

  resetBtn.addEventListener('click', () => {
    if (confirm('Are you sure you want to reset all settings to default? Local changes will be lost.')) {
        chrome.storage.sync.clear(() => {
            loadSettings();
            showStatus('Settings Reset to Defaults!');
        });
    }
  });

  saveBtn.addEventListener('click', () => {
    const mapping = [];
    document.querySelectorAll('#mappingBody tr').forEach(tr => {
      const kw = tr.querySelector('.map-kw').value.trim();
      const cat = tr.querySelector('.map-cat').value.trim();
      if (kw && cat) mapping.push({ keyword: kw, category: cat });
    });

    const settings = {
      postTemplate: postTemplate.value.trim(),
      mapping: mapping,
      autoTags: autoTags.checked,
      autoDownload: autoDownload.checked,
      pasteImages: document.getElementById('pasteImages').checked,
      dateFormat: document.getElementById('dateFormat').value.trim(),
      prefilledCategories: document.getElementById('prefilledCategories').value.trim()
    };

    chrome.storage.sync.set(settings, () => {
      showStatus('✅ Settings Saved Successfully!');
    });
  });

  function showStatus(text) {
    status.textContent = text;
    status.style.display = 'block';
    setTimeout(() => {
        status.style.display = 'none';
    }, 3000);
  }

  // Initial Load
  loadSettings();
});
