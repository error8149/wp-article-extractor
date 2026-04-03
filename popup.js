document.addEventListener('DOMContentLoaded', () => {
  const extractBtn = document.getElementById('extractBtn');
  const pasteBtn = document.getElementById('pasteBtn');
  const statusDiv = document.getElementById('status');
  const extractSection = document.getElementById('extractSection');
  const wpSection = document.getElementById('wpSection');
  const categoryInput = document.getElementById('categoryInput');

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
      
      // Auto Download Cover Image as JPG
      if (data.coverImage) {
        downloadImageAsJpg(data.coverImage, (data.title || "article") + "-cover.jpg");
      }
      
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
      article.category = categoryInput.value;

      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        world: 'MAIN',
        args: [article],
        func: function(d) {
          if (!window.wp || !window.wp.data || !window.wp.blocks) return;

          // 1. SET TITLE
          if (d.title) {
            window.wp.data.dispatch('core/editor').editPost({ title: d.title });
          }

          // 2. SET CONTENT
          if (window.wp.blocks.createBlock) {
             var blocks = [];
             
             // Metadata Header
             if (d.author && d.author !== 'undefined' && d.author.trim() !== '') {
               blocks.push(window.wp.blocks.createBlock('core/paragraph', { content: d.author }));
             }
             if (d.date && d.date !== 'undefined' && d.date.trim() !== '') {
               blocks.push(window.wp.blocks.createBlock('core/paragraph', { content: '<strong>Published Date:</strong> ' + d.date }));
             }
             if (d.source && d.source !== 'undefined' && d.source.trim() !== '') {
               blocks.push(window.wp.blocks.createBlock('core/paragraph', { content: '<strong>Published On:</strong> ' + d.source }));
             }
             
             // Add a spacer block
             if (blocks.length > 0) {
               blocks.push(window.wp.blocks.createBlock('core/paragraph', { content: '' }));
             }

             if (d.chunks && d.chunks.length > 0) {
               for (var i = 0; i < d.chunks.length; i++) {
                 var c = d.chunks[i];
                 if (!c || !c.content || c.content === 'undefined') continue;

                 if (c.type === 'paragraph') {
                    blocks.push(window.wp.blocks.createBlock('core/paragraph', { content: c.content }));
                 } else if (c.type === 'heading') {
                    blocks.push(window.wp.blocks.createBlock('core/heading', { content: c.content, level: c.level || 2 }));
                 } else if (c.type === 'html') {
                    // This handles tables, lists, etc. by letting Gutenberg parse them into native blocks
                    var rawBlocks = window.wp.blocks.rawHandler({ HTML: c.content });
                    if (rawBlocks && rawBlocks.length > 0) {
                       for(var j=0; j<rawBlocks.length; j++) {
                          if (rawBlocks[j]) blocks.push(rawBlocks[j]);
                       }
                    }
                 }
               }
             }

             if (blocks.length > 0) {
                // Final filtering to ensure no invalid blocks
                var finalBlocks = blocks.filter(function(b) { return b && typeof b === 'object'; });
                if (finalBlocks.length > 0) {
                   window.wp.data.dispatch('core/block-editor').resetBlocks(finalBlocks);
                }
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

      statusDiv.style.color = 'green';
      statusDiv.innerHTML = 'Filled Post Successfully &checkmark;';
    } catch(e) {
      statusDiv.style.color = '#dc3232';
      statusDiv.textContent = 'Error: ' + e.message;
    }
  });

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

});
