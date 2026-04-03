// This script is injected into the web page to extract plain text
(async function() {
  try {
    const documentClone = document.cloneNode(true);

    // Remove basic junk to clean Readability's parsing
    // NOTE: Do NOT remove script/style/iframe here - it breaks Readability
    const junkSelectors = [
      '#comments', '.comments', '.comment-list', '.respond', '.reply',
      '.related', '.related-posts', '.trending', '.latest-news', '.read-more',
      '.widget', '.sidebar', '.author-box', '.share-buttons', '.social-share',
      '.ad-unit', '.advertisement', '.res.shares-table', '.whatsapp-cta',
      '.nav-links', '[id^="advergic"]', '[class*="advergic"]',
      '.adsbygoogle', 'ins.adsbygoogle', '[class*="adsbygoogle"]',
      '.mt-20', '#recommended-posts', '#priceframe',
      '.perfmatters-lazy',
      '.author-info', '.entry-footer', '.post-footer',
      '.disqus_thread', '#disqus_thread',
      '.pp-new-thumb', '.news_list',
      '.elementor-widget-cmsmasters-post-excerpt', '.sharethis-inline-share-buttons'
    ];
    junkSelectors.forEach(selector => {
      try {
        const els = documentClone.querySelectorAll(selector);
        els.forEach(el => el.remove());
      } catch (e) {} 
    });

    const reader = new Readability(documentClone);
    const article = reader.parse();

    if (!article) return { error: 'Could not extract article content.' };


    let extractedDate = '';
    let extractedAuthor = article.byline || '';
    let extractedSource = article.siteName || window.location.hostname;
    
    // Source Name Mapping
    const sourceMapping = {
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
    };
    for (const [domain, friendlyName] of Object.entries(sourceMapping)) {
      if (extractedSource.toLowerCase().includes(domain)) {
        extractedSource = friendlyName;
        break;
      }
    }

    // Extract Cover Image
    let coverImage = '';
    const imgSelectors = [
      'meta[property="og:image"]',
      'meta[name="twitter:image"]',
      'link[rel="image_src"]'
    ];
    for (let sel of imgSelectors) {
      const el = document.querySelector(sel);
      if (el) {
        coverImage = el.content || el.getAttribute('href');
        if (coverImage) break;
      }
    }
    // Fallback: first image in article content if no meta image
    if (!coverImage && article.content) {
      const temp = document.createElement('div');
      temp.innerHTML = article.content;
      const firstImg = temp.querySelector('img');
      if (firstImg) coverImage = firstImg.src;
    }
    
    // Check various sources for date
    const dateSelectors = [
      'time',
      'meta[property="article:published_time"]',
      'meta[name="publish-date"]',
      '.ListnewsDate',
      '.entry-date',
      '.post-date',
      '.date'
    ];
    
    for (let sel of dateSelectors) {
      const el = document.querySelector(sel);
      if (el) {
        extractedDate = el.getAttribute('datetime') || el.content || el.textContent;
        if (extractedDate) {
          if (sel === '.ListnewsDate') extractedDate = extractedDate.replace('|', '').trim();
          break;
        }
      }
    }

    // JSON-LD Fallback (Very reliable for structured data)
    if (!extractedDate) {
      try {
        const jsonLdScripts = document.querySelectorAll('script[type="application/ld+json"]');
        for (let s of jsonLdScripts) {
          const data = JSON.parse(s.innerText);
          const d = data.datePublished || data.dateModified || (data["@graph"] && data["@graph"].find(item => item.datePublished)?.datePublished);
          if (d) {
            extractedDate = d;
            break;
          }
        }
      } catch (e) {}
    }
    
    if (extractedDate) {
      // Stripping time/timezone: Match "Month Day, Year"
      const dateOnlyMatch = extractedDate.match(/([A-Z][a-z]+\s+\d{1,2},\s+\d{4})/);
      if (dateOnlyMatch) {
        extractedDate = dateOnlyMatch[1];
      } else {
        try {
          const d = new Date(extractedDate);
          if (!isNaN(d.getTime())) {
             extractedDate = d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
          }
        } catch (e) {}
      }
    }

    // Multi-author support with deduplication
    const authorLinks = document.querySelectorAll('a[rel="author"], a[href*="/author/"], .author a, .byline a');
    if (authorLinks && authorLinks.length > 0) {
      const seenNames = new Set();
      const authorArray = [];
      authorLinks.forEach(link => {
        const name = link.innerText.trim();
        if (name && !seenNames.has(name.toLowerCase())) {
           seenNames.add(name.toLowerCase());
           authorArray.push(`<a href="${link.href}">${name}</a>`);
        }
      });
      if (authorArray.length > 0) {
        extractedAuthor = authorArray.join(' | ');
      }
    } else {
      if (!extractedAuthor) {
        const authorMeta = document.querySelector('meta[name="author"]');
        if (authorMeta) extractedAuthor = authorMeta.content;
      }
      extractedAuthor = extractedAuthor.replace(/^By\s+/i, '').trim();
    }
    
    // Ignore publication names in author field
    const ignoreAuthors = ["MG News", "Mettis Global", "Mettis Link News", "Admin"];
    if (ignoreAuthors.some(name => extractedAuthor.toLowerCase().includes(name.toLowerCase()))) {
      extractedAuthor = "";
    }

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = article.content;

    // Post-Readability cleanup: remove any surviving junk elements
    tempDiv.querySelectorAll('script, style, noscript, iframe, ins, .adsbygoogle, .mt-20, picture').forEach(el => el.remove());

    // Remove HTML comment nodes (they become visible text like ".entry-header", "CONTENT END 1")
    function removeComments(node) {
      const toRemove = [];
      for (let child of node.childNodes) {
        if (child.nodeType === Node.COMMENT_NODE) {
          toRemove.push(child);
        } else if (child.childNodes && child.childNodes.length > 0) {
          removeComments(child);
        }
      }
      toRemove.forEach(c => c.remove());
    }
    removeComments(tempDiv);

    // Remove small leaf-only elements containing ad/junk text (safe - won't nuke parent containers)
    tempDiv.querySelectorAll('div, p, span').forEach(el => {
      // Only remove if this element has NO block children (it's a leaf container)
      if (el.children.length === 0 || !el.querySelector('div, p, table, ul, ol, h1, h2, h3, h4, h5, h6, section, article')) {
        const t = el.textContent.toLowerCase().trim();
        if (t.includes('mobile prices') || t.includes('recommended for you') || t.includes('recommended posts') || t === 'advertisement' || t.includes('ad powered by advergic')) {
          el.remove();
        }
      }
    });

    // Strip all links from article content, keeping only text
    tempDiv.querySelectorAll('a').forEach(link => {
      const text = link.innerText.trim();
      link.replaceWith(document.createTextNode(text));
    });
    
    // Aggressive sanitization for remaining elements
    const els = tempDiv.querySelectorAll('*');
    for (let el of els) {
      const tag = el.tagName.toLowerCase();
      if (tag === 'td' || tag === 'th') {
        const colspan = el.getAttribute('colspan');
        const rowspan = el.getAttribute('rowspan');
        while(el.attributes.length > 0) el.removeAttribute(el.attributes[0].name);
        if (colspan) el.setAttribute('colspan', colspan);
        if (rowspan) el.setAttribute('rowspan', rowspan);
      } else if (tag === 'img') {
        const src = el.getAttribute('src');
        const dataSrc = el.getAttribute('data-src') || el.getAttribute('data-lazy-src') || el.getAttribute('original-src');
        const finalSrc = dataSrc || src;
        while(el.attributes.length > 0) el.removeAttribute(el.attributes[0].name);
        if (finalSrc) el.setAttribute('src', finalSrc);
      } else {
        while(el.attributes.length > 0) el.removeAttribute(el.attributes[0].name);
      }
    }
    
    const blockTags = ['div','p','table','ul','ol','h1','h2','h3','h4','h5','h6','blockquote','article','section','main','header','footer','nav','aside','figure'];
    
    function hasBlockChild(node) {
      if (!node.children) return false;
      for (let c of node.children) {
        if (blockTags.includes(c.tagName.toLowerCase())) return true;
        if (hasBlockChild(c)) return true;
      }
      return false;
    }
    
    // Prefix to remove: e.g. "March 25, 2026 (MLN):"
    // Prefix to remove: e.g. "March 25, 2026 (MLN):", "ISLAMABAD, Mar 29 (APP):", or "ISLAMABAD:"
    const prefixRegex = /^(([A-Z][a-z]+\s+\d{1,2}(,\s+\d{4})?)?\s*(\([^)]+\))?\s*[:\-]\s*|[A-Z]{2,}(,\s+[A-Z][a-z]+\s+\d{1,2})?\s*(\([^)]+\))?\s*[:\-]\s*)/i;
    let prefixRemoved = false;

    let contentEndReached = false;
    let chunks = [];

    function processNode(container) {
      if (contentEndReached) return;
      let currentPara = "";
      
      const flush = () => {
        if (contentEndReached) return;
        // Strip <br> and normalize space
        let cleaned = currentPara.replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim();
        if (cleaned) {
           // Check for CONTENT END within the paragraph text
           const lowerCleaned = cleaned.toLowerCase();
           if (lowerCleaned.includes('content end') || lowerCleaned.includes('recommended posts')) {
             console.log("Found CONTENT END marker in paragraph, stopping.");
             contentEndReached = true;
             // Try to truncate the paragraph before the marker if possible
             const markerPos = lowerCleaned.search(/content\s*end|recommended\s*posts/);
             if (markerPos > 0) {
               cleaned = cleaned.substring(0, markerPos).trim();
               if (cleaned) chunks.push({ type: 'paragraph', content: cleaned });
             }
             currentPara = "";
             return;
           }

           // Initial prefix cleanup (handling tags like <strong>March...</strong>)
           if (!prefixRemoved) {
             // Create a version without tags to test against the regex
             const plainText = cleaned.replace(/<[^>]*>/g, '').trim();
             const match = plainText.match(prefixRegex);
             if (match) {
               // If matched, we need to remove the matched text from the HTML version
               // A safe way is to find the marker after the prefix (usually a colon)
               const colonIdx = cleaned.indexOf(':');
               if (colonIdx !== -1 && colonIdx < 100) { // Safety check on index length
                 cleaned = cleaned.substring(colonIdx + 1).trim();
                 prefixRemoved = true;
               } else {
                 // Fallback: just use the plain text if we can't safely strip HTML
                 cleaned = plainText.replace(match[0], '').trim();
                 prefixRemoved = true;
               }
             }
           }
           // Filter out ads and copyright junk
           const lower = cleaned.toLowerCase();
           if (lower.includes('ad powered by advergic.com') || lower.includes('undefined')) {
             currentPara = "";
             return;
           }
           if (lower.includes('copyright') && (lower.includes('mettis') || lower.includes('global'))) {
             currentPara = "";
             return;
           }
           if (cleaned) chunks.push({ type: 'paragraph', content: cleaned });
        }
        currentPara = "";
      };

      for (let node of container.childNodes) {
        if (contentEndReached) break;
        // Skip comment nodes entirely
        if (node.nodeType === Node.COMMENT_NODE) continue;
        if (node.nodeType === Node.TEXT_NODE) {
          const text = node.textContent;
          if (text !== 'undefined' && text !== null) {
            currentPara += text;
          }
          continue;
        }
        
        const tag = node.tagName?.toLowerCase();
        
        if (tag === 'table' || tag === 'ul' || tag === 'ol' || tag === 'blockquote') {
          flush();
          if (contentEndReached) break;
          const lower = node.innerText.toLowerCase();
          
          // Double check for content end inside table/list text
          if (lower.includes('content end') || lower.includes('recommended posts')) {
            contentEndReached = true;
            break;
          }

          const isCopyright = lower.includes('copyright') && (lower.includes('mettis') || lower.includes('global'));
          const isAd = lower.includes('ad powered by advergic.com');
          if (!isCopyright && !isAd) {
            chunks.push({ type: 'html', content: node.outerHTML });
          }
        } else if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
          flush();
          if (contentEndReached) break;
          const content = node.innerHTML.trim().replace(/\s+/g, ' ');
          if (content.toLowerCase().includes('content end') || content.toLowerCase().includes('recommended posts')) {
            contentEndReached = true;
            break;
          }
          if (content) chunks.push({ type: 'heading', level: parseInt(tag[1]), content: content });
        } else if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main' || tag === 'header' || tag === 'footer' || tag === 'nav' || tag === 'aside' || tag === 'figure') {
          if (hasBlockChild(node)) {
            flush();
            processNode(node);
          } else {
            flush(); 
            currentPara = node.innerHTML || "";
            if (currentPara === 'undefined') currentPara = "";
            flush();
          }
        } else if (tag === 'img') {
          flush();
          if (contentEndReached) break;
          
          // Helper to get best image URL (handling lazy loading)
          const getImgUrl = (img) => {
            const attrs = ['data-src', 'data-lazy-src', 'original-src', 'data-original-src', 'src'];
            for (let attr of attrs) {
              const val = img.getAttribute(attr);
              if (val && val.startsWith('http')) return val;
            }
            return img.src;
          };

          const url = getImgUrl(node);
          
          // Filtering logic (No garbage images)
          const isJunk = () => {
            const junkKws = ['icon', 'logo', 'avatar', 'social', 'button', 'ad-', 'advert', 'loading', 'placeholder', 'search', 'menu', 'nav', 'sidebar', 'footer', 'widget'];
            const idClass = (node.id + ' ' + node.className).toLowerCase();
            if (junkKws.some(kw => idClass.includes(kw) || url.toLowerCase().includes(kw))) return true;
            
            // Filter by size if attributes exist
            const w = parseInt(node.getAttribute('width') || node.style.width);
            const h = parseInt(node.getAttribute('height') || node.style.height);
            if (w > 0 && w < 100) return true;
            if (h > 0 && h < 100) return true;
            
            // Skip if it's likely the cover image (already handled)
            if (coverImage && url === coverImage) return true;
            
            return false;
          };

          if (url && !isJunk()) {
            chunks.push({ type: 'image', content: url });
          }
        } else if (tag === 'br') {
          currentPara += " ";
        } else {
          // Inline elements (span, strong, etc.)
          if (node.outerHTML) {
            if (!node.outerHTML.includes('undefined')) {
              currentPara += node.outerHTML;
            }
          } else if (node.textContent) {
            if (node.textContent !== 'undefined') {
              currentPara += node.textContent;
            }
          }
        }
      }
      flush();
    }

    // CRITICAL: iterate childNodes exactly like the working GitHub version
    for (let c of tempDiv.childNodes) {
      if (contentEndReached) break;
      processNode(c);
    }

    // Junk text patterns to filter out
    const junkPatterns = [
      /^\.entry-/i, /^#post-/i, /^#main$/i, /^post content goes here$/i,
      /^author box$/i, /^wordrpess comments/i, /^wordpress comments/i,
      /^disqus/i, /full-screen-icon/i, /^recommended/i, /^mobile prices$/i,
      /^advertisement$/i, /^undefined$/i, /^\s*$/
    ];

    // Final safety: filter out junk and empty content
    const safeChunks = chunks.filter(c => {
      if (!c || !c.content || c.content.trim() === '') return false;
      const text = c.content.replace(/<[^>]*>/g, '').trim();
      if (!text) return false;
      return !junkPatterns.some(p => p.test(text));
    });

    // NEW: Extract source category and tags for intelligent mapping
    let sourceCategory = '';
    let sourceTags = [];

    // Category extraction
    const categorySelectors = [
      'meta[property="article:section"]',
      'meta[name="category"]',
      '.breadcrumb .current',
      '.breadcrumbs a:last-child',
      '.post-category a',
      '.entry-categories a',
      '.g1-breadcrumbs a:nth-last-child(2)', // ProPakistani Lens
      'article[class*="category-"]',
      'body[class*="category-"]'
    ];
    for (let sel of categorySelectors) {
      const el = document.querySelector(sel);
      if (el) {
        sourceCategory = el.content || el.textContent;
        if (sourceCategory) break;
      }
    }

    // Tags extraction initialization
    const tagSet = new Set();

    // JSON-LD Fallback for Category and Tags
    try {
      const jsonLdScripts = document.querySelectorAll('script[type="application/ld+json"]');
      for (let s of jsonLdScripts) {
        const data = JSON.parse(s.innerText);
        // Check for articleSection (could be string or array)
        const checkSection = (obj) => {
          const section = obj.articleSection || (obj["@graph"] && obj["@graph"].find(item => item.articleSection)?.articleSection);
          if (section) {
            if (Array.isArray(section)) return section[0];
            return section;
          }
          return null;
        };
        const section = checkSection(data);
        if (section && !sourceCategory) sourceCategory = section;

        // Check for keywords
        const checkKeywords = (obj) => {
          const kw = obj.keywords || (obj["@graph"] && obj["@graph"].find(item => item.keywords)?.keywords);
          if (kw) return Array.isArray(kw) ? kw : kw.split(',');
          return null;
        };
        const kw = checkKeywords(data);
        if (kw) kw.forEach(k => tagSet.add(k.trim()));
      }
    } catch (e) {}

    const tagSelectors = [
      'meta[property="article:tag"]',
      'meta[name="keywords"]',
      '.post-tags a',
      '.entry-tags a',
      'a[rel="tag"]',
      '.g1-tags a' // ProPakistani tags
    ];
    for (let sel of tagSelectors) {
      const els = document.querySelectorAll(sel);
      els.forEach(el => {
        const val = el.content || el.textContent;
        if (val) {
          val.split(',').forEach(v => {
            const trimmed = v.trim();
            if (trimmed) tagSet.add(trimmed);
          });
        }
      });
    }
    sourceTags = Array.from(tagSet);
    
    return {
      title: article.title || document.title,
      category: '', // Handled by popup.js calculateCategory
      author: extractedAuthor || '',
      date: extractedDate || '',
      source: extractedSource || '',
      coverImage: coverImage || '',
      sourceCategory: (sourceCategory || "").trim(),
      sourceTags: sourceTags,
      chunks: safeChunks
    };
  } catch (err) {
    return { error: err.toString() };
  }
})();
