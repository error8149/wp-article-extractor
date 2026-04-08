const POPUP_DEFAULTS_SOURCE = chrome.runtime.getURL('default-settings.json');
const POPUP_FALLBACK_DEFAULTS = {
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
let popupDefaultsCache = null;

async function loadPopupDefaults() {
  if (popupDefaultsCache) return popupDefaultsCache;
  try {
    const response = await fetch(POPUP_DEFAULTS_SOURCE);
    if (response.ok) {
      popupDefaultsCache = await response.json();
    }
  } catch (error) {
    console.warn('Failed to load default settings for popup', error);
  }
  popupDefaultsCache = popupDefaultsCache || POPUP_FALLBACK_DEFAULTS;
  return popupDefaultsCache;
}

async function snapshotPopupDefaults() {
  const defaults = await loadPopupDefaults();
  return JSON.parse(JSON.stringify(defaults));
}

document.addEventListener('DOMContentLoaded', () => {
  const extractBtn = document.getElementById('extractBtn');
  const pasteBtn = document.getElementById('pasteBtn');
  const statusDiv = document.getElementById('status');
  const extractSection = document.getElementById('extractSection');
  const wpSection = document.getElementById('wpSection');
  const categoryInput = document.getElementById('categoryInput');
  const categoryDatalist = document.getElementById('categories');
  const settingsBtn = document.getElementById('settingsBtn');

  // Open Options Page
  settingsBtn.addEventListener('click', () => {
    if (chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage();
    } else {
      window.open(chrome.runtime.getURL('options.html'));
    }
  });

  // Detect mode
  chrome.tabs.query({ active: true, currentWindow: true }).then(([tab]) => {
    if (!tab) return;
    const isWP = tab.url && (tab.url.includes('wp-admin/post-new.php') || tab.url.includes('wp-admin/post.php'));
    if (isWP) {
      extractSection.style.display = 'none';
      wpSection.style.display = 'block';
      // Try to populate category list directly from WP editor (more reliable than hardcoded list)
      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: function() {
          try {
            if (!window.wp || !window.wp.data) return null;
            const cats = window.wp.data.select('core').getEntityRecords('taxonomy', 'category', { per_page: -1 });
            if (!cats) return null;
            return cats.map(c => ({ id: c.id, name: c.name, slug: c.slug, parent: c.parent }));
          } catch (e) {
            return null;
          }
        }
      }).then((results) => {
        const cats = results?.[0]?.result;
        if (!Array.isArray(cats) || !categoryDatalist) return;
        categoryDatalist.innerHTML = '';
        cats
          .filter(c => c && c.name)
          .sort((a, b) => String(a.name).localeCompare(String(b.name)))
          .forEach(c => {
            const opt = document.createElement('option');
            opt.value = c.name;
            categoryDatalist.appendChild(opt);
          });
      }).catch(() => {});

      chrome.storage.local.get('storedArticle', (res) => {
        if (!res.storedArticle) {
          pasteBtn.disabled = true;
          statusDiv.textContent = 'No article stored. Extract something first.';
        } else {
          if (res.storedArticle.category) {
            categoryInput.value = res.storedArticle.category;
          } else {
             // Try to suggest based on stored data
             statusDiv.textContent = 'Auto-suggesting category...';
             // We'll calculate this better during the Paste process or on load
          }
        }
      });
    } else {
      extractSection.style.display = 'block';
      wpSection.style.display = 'none';
    }
  });

  // 1. EXTRACT
  extractBtn.addEventListener('click', async () => {
    statusDiv.textContent = 'Extracting...';
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['Readability.js'] });
      const results = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['content.js'] });
      const data = results?.[0]?.result;

      if (!data || data.error) {
        throw new Error(data?.error || 'Extraction failed.');
      }

      await chrome.storage.local.set({ storedArticle: data });
      
      // Auto Download Cover Image (if enabled)
      chrome.storage.sync.get({ autoDownload: true }, (settings) => {
        if (settings.autoDownload && data.coverImage) {
          downloadImageAsJpg(data.coverImage, (data.title || "article") + "-cover.jpg");
        }
      });
      
      // Also copy text to clipboard as convenience
      let textLines = [];
      if (data.author && data.author !== 'undefined') {
        // For clipboard, we use text content if it's HTML
        const temp = document.createElement('div');
        temp.innerHTML = data.author;
        textLines.push(temp.innerText);
      }
      if (data.date && data.date !== 'undefined') textLines.push("Published Date: " + data.date);
      if (data.source && data.source !== 'undefined') textLines.push("Published In: " + data.source);
      if (textLines.length) textLines.push("");
      
      if (data.chunks) {
        data.chunks.forEach(c => {
           if (!c || !c.content || c.content === 'undefined') return;
           if (c.type === 'paragraph' || c.type === 'heading') {
             textLines.push(c.content);
             textLines.push("");
           } else if (c.type === 'html') {
             // For clipboard, just strip tags to show content
             const temp = document.createElement('div');
             temp.innerHTML = c.content;
             textLines.push(temp.innerText);
             textLines.push("");
           }
        });
      }
      navigator.clipboard.writeText(textLines.join("\n"));

      statusDiv.style.color = 'green';
      statusDiv.innerHTML = 'Saved to Storage & Copied to Clipboard &checkmark;';
    } catch (e) {
      statusDiv.style.color = '#dc3232';
      statusDiv.textContent = 'Error: ' + e.message;
    }
  });

    // 2. PASTE / INJECT IN WORDPRESS
  pasteBtn.addEventListener('click', async () => {
    statusDiv.textContent = 'Filling WordPress...';
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      const res = await chrome.storage.local.get('storedArticle');
      if (!res.storedArticle) {
        throw new Error('No article found in local storage.');
      }

      const article = res.storedArticle;
      const [{result: wpData}] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: function() {
          if (!window.wp || !window.wp.data) return null;
          return {
            categories: window.wp.data.select('core').getEntityRecords('taxonomy', 'category', { per_page: -1 })
          };
        }
      });

      const defaults = await snapshotPopupDefaults();
      const settings = await new Promise(resolve => chrome.storage.sync.get(defaults, resolve));

      let chosenCategory = (categoryInput.value || '').trim();
      const wpCategories = wpData?.categories || [];

      if (!chosenCategory && Array.isArray(wpCategories) && wpCategories.length) {
        chosenCategory = await calculateCategory(article, wpCategories, settings.mapping || [], settings.categoryDictionary || []);
        if (chosenCategory) categoryInput.value = chosenCategory;
      }

      // Normalize to a real WP category (prefer exact-name match; fallback to slug match)
      let matchedCat = null;
      if (chosenCategory && Array.isArray(wpCategories)) {
        const target = chosenCategory.toLowerCase().trim();
        matchedCat =
          wpCategories.find(c => (c?.name || '').toLowerCase().trim() === target) ||
          wpCategories.find(c => (c?.slug || '').toLowerCase().trim() === target) ||
          null;
      }

      article.category = matchedCat?.name || chosenCategory || '';
      article.categoryId = matchedCat?.id || null;
      if (chosenCategory && !article.categoryId && Array.isArray(wpCategories) && wpCategories.length) {
        statusDiv.style.color = '#d63638';
        statusDiv.textContent = `Category not found in WordPress: "${chosenCategory}". Type exact name or pick from list.`;
      }

      const mappingEntries = Array.isArray(settings.mapping) ? [...settings.mapping] : [];
      const dictionaryEntries = Array.isArray(settings.categoryDictionary) ? [...settings.categoryDictionary] : [];

      if (article.sourceCategory && chosenCategory) {
        const sourceKeyword = article.sourceCategory.trim();
        const keywordKey = sourceKeyword.toLowerCase();
        const categoryKey = chosenCategory.trim();
        if (!mappingEntries.some(m => m.keyword.toLowerCase() === keywordKey && m.category === categoryKey)) {
          mappingEntries.push({ keyword: sourceKeyword, category: categoryKey });
        }
        if (!dictionaryEntries.some(d => d.keyword.toLowerCase() === keywordKey && d.category.toLowerCase() === categoryKey.toLowerCase())) {
          dictionaryEntries.push({ keyword: sourceKeyword, category: categoryKey });
        }
      }

      const settingsWithMapping = {
        ...settings,
        mapping: mappingEntries,
        categoryDictionary: dictionaryEntries
      };

      if (article.date && settingsWithMapping.dateFormat) {
        article.date = formatDate(article.date, settingsWithMapping.dateFormat);
      }

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        args: [article, settingsWithMapping],
        func: function(d, s) {
          if (!window.wp || !window.wp.data || !window.wp.blocks) return;

          if (d.title) {
            window.wp.data.dispatch('core/editor').editPost({ title: d.title });
          }

          if (window.wp.blocks.createBlock) {
            let contentHtml = s.postTemplate || '';
            contentHtml = contentHtml.replace(/{{title}}/g, d.title || '');
            contentHtml = contentHtml.replace(/{{author}}/g, d.author || '');
            contentHtml = contentHtml.replace(/{{date}}/g, d.date || '');
            contentHtml = contentHtml.replace(/{{source}}/g, d.source || '');
            contentHtml = contentHtml.replace(/{{prefilledCategories}}/g, s.prefilledCategories || '');

            const parts = contentHtml.split('{{content}}');
            const blocks = [];

            const addRawHtml = function(html) {
              if (!html.trim()) return;
              const raw = window.wp.blocks.rawHandler({ HTML: html });
              if (raw && raw.length > 0) {
                for (let i = 0; i < raw.length; i++) {
                  if (raw[i]) blocks.push(raw[i]);
                }
              }
            };

            addRawHtml(parts[0].trim().replace(/\n/g, '<br>'));

            if (d.chunks && d.chunks.length > 0) {
              for (let i = 0; i < d.chunks.length; i++) {
                const c = d.chunks[i];
                if (!c || !c.content || c.content === 'undefined') continue;
                if (c.type === 'paragraph') {
                  blocks.push(window.wp.blocks.createBlock('core/paragraph', { content: c.content }));
                } else if (c.type === 'heading') {
                  blocks.push(window.wp.blocks.createBlock('core/heading', { content: c.content, level: c.level || 2 }));
                } else if (c.type === 'image') {
                  if (s.pasteImages) {
                    blocks.push(window.wp.blocks.createBlock('core/image', { url: c.content }));
                  }
                } else if (c.type === 'html') {
                  let htmlContent = c.content;
                  if (!s.pasteImages) {
                    htmlContent = htmlContent.replace(/<img[^>]*>/gi, '');
                  }
                  const rawBlocks = window.wp.blocks.rawHandler({ HTML: htmlContent });
                  if (rawBlocks && rawBlocks.length > 0) {
                    for (let j = 0; j < rawBlocks.length; j++) {
                      if (rawBlocks[j]) blocks.push(rawBlocks[j]);
                    }
                  }
                }
              }
            }

            if (parts.length > 1) {
              addRawHtml(parts[1].trim().replace(/\n/g, '<br>'));
            }

            if (blocks.length > 0) {
              window.wp.data.dispatch('core/block-editor').resetBlocks(blocks);
            }
          }

          if (s.autoTags && d.sourceTags && d.sourceTags.length > 0) {
            try {
              const existingTags = window.wp.data.select('core').getEntityRecords('taxonomy', 'post_tag', { per_page: 100 });
              const tagIds = [];
              const tagsToCreate = [];

              d.sourceTags.forEach(function(tagName) {
                const lowerName = tagName.toLowerCase().trim();
                const matched = existingTags ? existingTags.find(t => t.name.toLowerCase().trim() === lowerName) : null;
                if (matched) {
                  tagIds.push(matched.id);
                } else {
                  tagsToCreate.push(tagName);
                }
              });

              if (tagIds.length > 0) {
                window.wp.data.dispatch('core/editor').editPost({ tags: tagIds });
              }
            } catch (e) {
              console.warn('Tag injection failed:', e);
            }
          }

          if (d.category || d.categoryId) {
            const trySetCategory = function() {
              const idsToSelect = [];
              const namesToSelect = [];
              const targetName = (d.category || '').toLowerCase().trim();
              if (targetName) namesToSelect.push(targetName);
              try {
                const categories = window.wp.data.select('core').getEntityRecords('taxonomy', 'category', { per_page: -1 });
                if (!categories) {
                  setTimeout(trySetCategory, 1000);
                  return;
                }
                if (categories.length > 0) {
                  let matched = null;
                  if (d.categoryId) {
                    matched = categories.find(c => c && c.id === d.categoryId) || null;
                  }
                  if (!matched && targetName) {
                    matched = categories.find(c => c && (c.name || '').toLowerCase().trim() === targetName) || null;
                  }
                  if (matched) {
                    if (idsToSelect.indexOf(matched.id) === -1) idsToSelect.push(matched.id);
                    let currentParentId = matched.parent;
                    while (currentParentId && currentParentId !== 0) {
                      const pCat = categories.find(c => c.id === currentParentId);
                      if (pCat) {
                        if (idsToSelect.indexOf(pCat.id) === -1) idsToSelect.push(pCat.id);
                        const pName = pCat.name.toLowerCase().trim();
                        if (namesToSelect.indexOf(pName) === -1) namesToSelect.push(pName);
                        currentParentId = pCat.parent;
                      } else {
                        break;
                      }
                    }
                    window.wp.data.dispatch('core/editor').editPost({ categories: idsToSelect });
                  }
                }
              } catch (e) {
                console.error('wp.data error:', e);
              }

              const panels = document.querySelectorAll('.components-panel__body-toggle');
              for (let i = 0; i < panels.length; i++) {
                const txt = panels[i].innerText.toLowerCase();
                if ((txt.indexOf('categor') !== -1 || txt.indexOf('taxonomy') !== -1) && panels[i].getAttribute('aria-expanded') === 'false') {
                  panels[i].click();
                }
              }

              setTimeout(function() {
                const labels = document.querySelectorAll('.components-checkbox-control__label');
                for (let j = 0; j < labels.length; j++) {
                  const labelText = labels[j].innerText.toLowerCase().trim();
                  const cleanLabelText = labelText.replace(/^[—–\-\s]+/, '').trim();
                  if (namesToSelect.indexOf(cleanLabelText) !== -1 || namesToSelect.indexOf(labelText) !== -1) {
                    const forId = labels[j].getAttribute('for');
                    if (forId) {
                      const cb = document.getElementById(forId);
                      if (cb && !cb.checked) {
                        labels[j].click();
                      }
                    }
                  }
                }
              }, 500);
            };
            setTimeout(trySetCategory, 1000);
          }
        }
      });

      await new Promise(resolve => chrome.storage.sync.set(settingsWithMapping, resolve));
      statusDiv.style.color = 'green';
      statusDiv.innerHTML = 'Filled Post Successfully &checkmark;';
    } catch(e) {
      statusDiv.style.color = '#dc3232';
      statusDiv.textContent = 'Error: ' + e.message;
    }
  });
  function calculateCategory(article, wpCategories, mapping = [], dictionary = []) {
    if (!wpCategories || wpCategories.length === 0) return "";

    return new Promise((resolve) => {
        const title = (article.title || "").toLowerCase();
        const content = (article.content || "").toLowerCase();
        const sourceCat = (article.sourceCategory || "").toLowerCase();
        const sourceTags = (article.sourceTags || []).map(t => t.toLowerCase());

        const scores = wpCategories.map(cat => {
          let score = 0;
          const catName = cat.name.toLowerCase().trim();

          // 1. User-Defined Mapping (FROM SETTINGS) - HIGHEST PRIORITY
          (Array.isArray(mapping) ? mapping : []).forEach(m => {
            if (m.category.toLowerCase().trim() === catName) {
              const kw = m.keyword.toLowerCase().trim();
              const kwRegex = new RegExp("\\b" + kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "\\b", "gi");
              
              if (kwRegex.test(title)) score += 60;
              if (sourceTags.some(t => kwRegex.test(t))) score += 40;
              if (kwRegex.test(content)) score += 10;
            }
          });

          // 1b. Dictionary-based hints (sourceCategory -> preferred category)
          (Array.isArray(dictionary) ? dictionary : []).forEach(d => {
            const kw = (d.keyword || '').toLowerCase().trim();
            const mappedCat = (d.category || '').toLowerCase().trim();
            if (!kw || !mappedCat) return;
            if (mappedCat !== catName) return;
            if (sourceCat === kw) score += 80;
            if (title.includes(kw)) score += 25;
            if (sourceTags.includes(kw)) score += 20;
          });

          // 2. Direct Match (Source Category -> WP Category)
          if (sourceCat === catName) score += 50;
          
          // 3. Keyword Scoring (Cat Name in Title/Content)
          if (title.includes(catName)) score += 20;
          if (sourceTags.includes(catName)) score += 15;
          
          // Fuzzy match count in content
          const catRegex = new RegExp("\\b" + catName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "\\b", "gi");
          const matches = content.match(catRegex);
          if (matches) score += matches.length * 2;

          return { name: cat.name, score: score };
        });

        const sorted = scores.filter(s => s.score > 0).sort((a, b) => b.score - a.score);
        
        if (sorted.length > 0) {
          console.log('Classification Scores:', sorted);
          resolve(sorted[0].name);
        } else {
          // Final Fallback: try to find "Uncategorized" or return empty
          const fallback = wpCategories.find(c => c.name.toLowerCase() === 'uncategorized');
          resolve(fallback ? fallback.name : "");
        }
    });
  }

  async function downloadImageAsJpg(url, filename) {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.width && canvas.getContext('2d');
        if (!ctx) return;
        ctx.fillStyle = 'white'; // White background for transparent PNGs
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        
        const jpgUrl = canvas.toDataURL('image/jpeg', 0.9);
        chrome.downloads.download({
          url: jpgUrl,
          filename: filename.replace(/[/\\?%*:|"<>]/g, '-'), // Santize filename
          saveAs: false
        });
        URL.revokeObjectURL(img.src);
      };
    } catch (e) {
      console.error('Image download failed:', e);
    }
  }

  function formatDate(dateStr, format) {
    if (!dateStr) return '';
    const safeFormat = ((format || 'MMMM D, YYYY').trim() || 'MMMM D, YYYY');
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;

    const day = String(d.getDate()).padStart(2, '0');
    const monthIndex = d.getMonth();
    const year = d.getFullYear();
    const hours = String(d.getHours()).padStart(2, '0');
    const mins = String(d.getMinutes()).padStart(2, '0');
    const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    const shortMonths = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

    const tokens = {
      YYYY: year,
      YY: String(year).slice(-2),
      MMMM: months[monthIndex],
      MMM: shortMonths[monthIndex],
      Month: months[monthIndex],
      month: months[monthIndex],
      Mon: shortMonths[monthIndex],
      mon: shortMonths[monthIndex],
      MM: String(monthIndex + 1).padStart(2, '0'),
      M: monthIndex + 1,
      DD: day,
      D: parseInt(day, 10),
      HH: hours,
      H: parseInt(hours, 10),
      mm: mins,
      m: parseInt(mins, 10)
    };

    const escapeRegex = token => token.replace(/[-/\\^$*+?.()|[\]{}]/g, '\\$&');
    const orderedTokens = Object.keys(tokens).sort((a, b) => b.length - a.length);
    const tokenRegex = new RegExp(orderedTokens.map(escapeRegex).join('|'), 'g');
    const isAlpha = char => !!char && /[A-Za-z]/.test(char);

    return safeFormat.replace(tokenRegex, (match, offset, str) => {
      const before = offset > 0 ? str[offset - 1] : '';
      const after = offset + match.length < str.length ? str[offset + match.length] : '';
      if (isAlpha(before) || isAlpha(after)) {
        return match;
      }
      return tokens[match] ?? match;
    });
  }

});
