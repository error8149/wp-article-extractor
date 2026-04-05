document.addEventListener('DOMContentLoaded', () => {
  const extractBtn = document.getElementById('extractBtn');
  const pasteBtn = document.getElementById('pasteBtn');
  const statusDiv = document.getElementById('status');
  const extractSection = document.getElementById('extractSection');
  const wpSection = document.getElementById('wpSection');
  const categoryInput = document.getElementById('categoryInput');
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
      
      // Auto-calculate category if not set
      let chosenCategory = categoryInput.value;
      
      // Fetch categories from WP and calculate if needed
      const [{result: wpData}] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        func: function() {
          if (!window.wp || !window.wp.data) return null;
          return {
            categories: window.wp.data.select('core').getEntityRecords('taxonomy', 'category', { per_page: -1 }),
            domain: window.location.hostname
          };
        }
      });

      if (!chosenCategory && wpData && wpData.categories) {
        chosenCategory = await calculateCategory(article, wpData.categories, wpData.domain);
        categoryInput.value = chosenCategory;
      }

      article.category = chosenCategory;

      // Get Settings for template and mapping
    chrome.storage.sync.get({
        postTemplate: '{{prefilledCategories}}\nAuthor: {{author}}\nPublish Date: {{date}}\nPublished In: {{source}}\n\n(PE article)\n\n{{content}}',
        autoTags: true,
        pasteImages: true,
        dateFormat: 'MMMM D, YYYY',
        prefilledCategories: 'Economy, Finance, IT'
      }, async (settings) => {
        
        // Format Date before injection
        if (article.date && settings.dateFormat) {
            article.date = formatDate(article.date, settings.dateFormat);
        }
        
        await chrome.scripting.executeScript({
          target: { tabId: tab.id },
          world: 'MAIN',
          args: [article, settings],
          func: function(d, s) {
            if (!window.wp || !window.wp.data || !window.wp.blocks) return;

            // 1. SET TITLE
            if (d.title) {
              window.wp.data.dispatch('core/editor').editPost({ title: d.title });
            }

            // 2. SET CONTENT (Template Based)
            if (window.wp.blocks.createBlock) {
                let contentHtml = s.postTemplate || '';
                contentHtml = contentHtml.replace(/{{title}}/g, d.title || '');
                contentHtml = contentHtml.replace(/{{author}}/g, d.author || '');
                contentHtml = contentHtml.replace(/{{date}}/g, d.date || '');
                contentHtml = contentHtml.replace(/{{source}}/g, d.source || '');
                contentHtml = contentHtml.replace(/{{prefilledCategories}}/g, s.prefilledCategories || '');
               
               // We handle {{content}} separately to preserve block structures
               var parts = contentHtml.split('{{content}}');
               var blocks = [];

               // Helper to add raw HTML as blocks
               var addRawHtml = function(html) {
                 if (!html.trim()) return;
                 var raw = window.wp.blocks.rawHandler({ HTML: html });
                 if (raw && raw.length > 0) {
                    for(var i=0; i<raw.length; i++) if (raw[i]) blocks.push(raw[i]);
                 }
               };

               // 1. Add prefix part
               // Replace \n with <br> for Gutenberg compatibility in a single paragraph block if needed
               // or let rawHandler handle it if we wrap it.
               var prefixHtml = parts[0].trim().replace(/\n/g, '<br>');
               addRawHtml(prefixHtml);

               // 2. Add main content blocks
               if (d.chunks && d.chunks.length > 0) {
                 for (var i = 0; i < d.chunks.length; i++) {
                   var c = d.chunks[i];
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
                         // Simple regex to strip images from HTML blocks if disabled
                         htmlContent = htmlContent.replace(/<img[^>]*>/gi, '');
                       }
                       var rawBlocks = window.wp.blocks.rawHandler({ HTML: htmlContent });
                       if (rawBlocks && rawBlocks.length > 0) {
                          for(var j=0; j<rawBlocks.length; j++) if (rawBlocks[j]) blocks.push(rawBlocks[j]);
                       }
                    }
                 }
               }

               // 3. Add suffix part
               if (parts.length > 1) {
                 var suffixHtml = parts[1].trim().replace(/\n/g, '<br>');
                 addRawHtml(suffixHtml);
               }

               if (blocks.length > 0) {
                  window.wp.data.dispatch('core/block-editor').resetBlocks(blocks);
               }
            }

            // 2.5 SET TAGS (Improved with Name Support)
            if (s.autoTags && d.sourceTags && d.sourceTags.length > 0) {
              try {
                // Fetch existing tags to match names to IDs
                var existingTags = window.wp.data.select('core').getEntityRecords('taxonomy', 'post_tag', { per_page: 100 });
                var tagIds = [];
                var tagsToCreate = [];

                d.sourceTags.forEach(function(tagName) {
                  var lowerName = tagName.toLowerCase().trim();
                  var matched = existingTags ? existingTags.find(t => t.name.toLowerCase().trim() === lowerName) : null;
                  if (matched) {
                    tagIds.push(matched.id);
                  } else {
                    // In a real scenario, we might want to create the tag, 
                    // but for now, we'll try to just push the name if the API supports it 
                    // or just log that it needs to be created.
                    // Gutenberg's editPost often accepts names in some contexts, but IDs are safer.
                    tagsToCreate.push(tagName);
                  }
                });

                if (tagIds.length > 0) {
                  window.wp.data.dispatch('core/editor').editPost({ tags: tagIds });
                }
                
                console.log('Tags matched and injected:', tagIds, 'Remaining names:', tagsToCreate);
              } catch (e) {
                console.warn('Tag injection failed:', e);
              }
            }

          // 3. SET CATEGORY (Robust wp.data + Recursive Parents + DOM Fallback)
          if (d.category) {
            var trySetCategory = function() {
              var targetName = d.category.toLowerCase().trim();
              var idsToSelect = [];
              var namesToSelect = [targetName];
              
              // 1. Core Data API (Preferred way to persist state)
              try {
                var categories = window.wp.data.select('core').getEntityRecords('taxonomy', 'category', { per_page: -1 });
                if (!categories) {
                    // Try again if data isn't ready
                    setTimeout(trySetCategory, 1000);
                    return;
                }
                if (categories.length > 0) {
                  var matched = categories.find(function(c) {
                    return c.name.toLowerCase().trim() === targetName;
                  });
                  if (matched) {
                    if (idsToSelect.indexOf(matched.id) === -1) idsToSelect.push(matched.id);
                    var currentParentId = matched.parent;
                    
                    // Traverse upwards to collect all ancestor IDs and names
                    while (currentParentId && currentParentId !== 0) {
                        var pCat = categories.find(function(c) { return c.id === currentParentId; });
                        if (pCat) {
                            if (idsToSelect.indexOf(pCat.id) === -1) idsToSelect.push(pCat.id);
                            var pName = pCat.name.toLowerCase().trim();
                            if (namesToSelect.indexOf(pName) === -1) namesToSelect.push(pName);
                            currentParentId = pCat.parent;
                        } else {
                            break;
                        }
                    }
                    
                    window.wp.data.dispatch('core/editor').editPost({ categories: idsToSelect });
                    console.log('Categories set via wp.data:', idsToSelect, namesToSelect);
                  }
                }
              } catch (e) { console.error('wp.data error:', e); }

              // 2. DOM Sync + Fallback (Ensure ALL names in hierarchy are checked)
              var panels = document.querySelectorAll('.components-panel__body-toggle');
              for (var i = 0; i < panels.length; i++) {
                var txt = panels[i].innerText.toLowerCase();
                if ((txt.indexOf('categor') !== -1 || txt.indexOf('taxonomy') !== -1) && panels[i].getAttribute('aria-expanded') === 'false') {
                  panels[i].click();
                }
              }

              setTimeout(function() {
                var labels = document.querySelectorAll('.components-checkbox-control__label');
                for (var j = 0; j < labels.length; j++) {
                  var labelText = labels[j].innerText.toLowerCase().trim();
                  // Remove common hierarchical prefixes like dashes and whitespace
                  var cleanLabelText = labelText.replace(/^[—–\-\s]+/, '').trim();
                  
                  if (namesToSelect.indexOf(cleanLabelText) !== -1 || namesToSelect.indexOf(labelText) !== -1) {
                    var forId = labels[j].getAttribute('for');
                    if (forId) {
                      var cb = document.getElementById(forId);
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
    });

      // 4. AUTO-LEARN MAPPING
      if (article.sourceCategory && article.category) {
        chrome.storage.sync.get({ mapping: [] }, (settings) => {
          const mapping = settings.mapping;
          const sourceCatLower = article.sourceCategory.toLowerCase().trim();
          const targetCat = article.category;
          
          // Check if this source category is already mapped to the target
          const exists = mapping.some(m => m.keyword.toLowerCase().trim() === sourceCatLower && m.category === targetCat);
          
          if (!exists) {
            // Check if it's mapped to something else, if so, we might want to update it or leave it. 
            // For now, let's just add new unique mappings.
            mapping.push({ keyword: article.sourceCategory.trim(), category: targetCat });
            chrome.storage.sync.set({ mapping: mapping }, () => {
              console.log('Auto-Learned new mapping:', article.sourceCategory, '->', targetCat);
            });
          }
        });
      }

      statusDiv.style.color = 'green';
      statusDiv.innerHTML = 'Filled Post Successfully &checkmark;';
    } catch(e) {
      statusDiv.style.color = '#dc3232';
      statusDiv.textContent = 'Error: ' + e.message;
    }
  });

  function calculateCategory(article, wpCategories, targetDomain) {
    if (!wpCategories || wpCategories.length === 0) return "";

    return new Promise((resolve) => {
      chrome.storage.sync.get({ mapping: [] }, (settings) => {
        const title = (article.title || "").toLowerCase();
        const content = (article.content || "").toLowerCase();
        const sourceCat = (article.sourceCategory || "").toLowerCase();
        const sourceTags = (article.sourceTags || []).map(t => t.toLowerCase());

        const scores = wpCategories.map(cat => {
          let score = 0;
          const catName = cat.name.toLowerCase().trim();

          // 1. User-Defined Mapping (FROM SETTINGS) - HIGHEST PRIORITY
          settings.mapping.forEach(m => {
            if (m.category.toLowerCase().trim() === catName) {
              const kw = m.keyword.toLowerCase().trim();
              const kwRegex = new RegExp("\\b" + kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + "\\b", "gi");
              
              if (kwRegex.test(title)) score += 60;
              if (sourceTags.some(t => kwRegex.test(t))) score += 40;
              if (kwRegex.test(content)) score += 10;
            }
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

    return safeFormat.replace(tokenRegex, match => tokens[match] ?? match);
  }

});
