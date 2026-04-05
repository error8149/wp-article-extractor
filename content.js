const DEFAULT_SETTINGS_SOURCE = chrome.runtime.getURL('default-settings.json');
const EXTRACTOR_FALLBACKS = {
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

let extractorDefaultsCache = null;

async function getExtractorDefaults() {
  if (extractorDefaultsCache) return extractorDefaultsCache;
  try {
    const result = await new Promise(resolve => chrome.runtime.sendMessage({ type: 'getDefaults' }, resolve));
    if (result?.defaults) {
      extractorDefaultsCache = result.defaults;
    }
  } catch (error) {
    console.warn('Could not load extractor defaults', error);
  }
  extractorDefaultsCache = extractorDefaultsCache || EXTRACTOR_FALLBACKS;
  return extractorDefaultsCache;
}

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
      '.elementor-widget-cmsmasters-post-excerpt', '.sharethis-inline-share-buttons',
      '.wp-caption-text', '.post-excerpt', '.entry-excerpt', '.excerpt',
      '.related-article', '.tags-container', '.post-tags', '.share-icons',
      '.av-ads', '.av-adLabel', '#mobpsl', '.social-share-column',
      '.cmsmasters-post-title', '.elementor-widget-cmsmasters-post-content h1'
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

    const defaults = await getExtractorDefaults();
    const storedSettings = await new Promise(resolve => chrome.storage.sync.get(defaults, resolve));
    const sourceMappingOverrides = storedSettings.sourceMapping || defaults.sourceMapping || {};
    const ignoredAuthorList = Array.isArray(storedSettings.ignoredAuthors) ? storedSettings.ignoredAuthors : (defaults.ignoredAuthors || []);


    let extractedDate = '';
    let extractedAuthor = article.byline || '';
    let extractedSource = article.siteName || window.location.hostname;
    
    for (const [domain, friendlyName] of Object.entries(sourceMappingOverrides)) {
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
      'meta[name="pubdate"]',
      '.ListnewsDate',
      '.entry-date',
      '.post-date',
      '.date',
      '.published-on',
      '.article-date'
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
          const dataArray = JSON.parse(s.innerText);
          const dataList = Array.isArray(dataArray) ? dataArray : [dataArray];
          for (let data of dataList) {
             const d = data.datePublished || data.dateModified || (data["@graph"] && data["@graph"].find(item => item.datePublished)?.datePublished);
             if (d) {
               extractedDate = d;
               break;
             }
          }
          if (extractedDate) break;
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
    const authorLinks = document.querySelectorAll('a[rel="author"], a[href*="/author/"], .author a, .byline a, .entry-author a');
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
      if (extractedAuthor) {
        extractedAuthor = extractedAuthor.replace(/^By\s+/i, '').trim();
      }
    }
    
    // Ignore publication names in author field
    if (extractedAuthor && ignoredAuthorList.some(name => extractedAuthor.toLowerCase().includes(name.toLowerCase()))) {
      extractedAuthor = "";
    }

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = article.content;

    // Post-Readability cleanup: remove any surviving junk elements
    tempDiv.querySelectorAll('script, style, noscript, iframe, ins, .adsbygoogle, .mt-20, picture, .wp-caption-text').forEach(el => el.remove());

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
    
    // Final robust Dateline/Prefix removal regex (Handles "CITY/CITY, (Country):", "Day, Month Day, Year:", etc.)
    const prefixRegex = /^(([A-Z][a-z]+,\s*)?([A-Z\s\/,]{2,})?\s*([A-Z][a-z]+\s+\d{1,2}(,\s+\d{4})?)?\s*(\([^)]+\))?\s*[:\-\u2013\u2014]\s*)/i;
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
             const plainText = cleaned.replace(/<[^>]*>/g, '').trim();
             const match = plainText.match(prefixRegex);
             if (match) {
               const sepRegex = /[:\-\u2013\u2014]/;
               const sepMatch = cleaned.match(sepRegex);
               if (sepMatch) {
                 const sepIdx = cleaned.indexOf(sepMatch[0]);
                 if (sepIdx < 120) {
                   cleaned = cleaned.substring(sepIdx + 1).trim();
                   prefixRemoved = true;
                 }
               } else {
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
        if (node.nodeType === Node.COMMENT_NODE) continue;
        
        // Skip specific junk nodes by class/id (safety)
        if (node.nodeType === Node.ELEMENT_NODE) {
           const classList = node.className || "";
           if (typeof classList === 'string' && (classList.includes('excerpt') || classList.includes('related') || classList.includes('sidebar'))) {
             continue;
           }
        }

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
          const getImgUrl = (img) => {
            const attrs = ['data-src', 'data-lazy-src', 'original-src', 'data-original-src', 'src'];
            for (let attr of attrs) {
              const val = img.getAttribute(attr);
              if (val && val.startsWith('http')) return val;
            }
            return img.src;
          };
          const url = getImgUrl(node);
          const isJunk = () => {
            const junkKws = ['icon', 'logo', 'avatar', 'social', 'button', 'ad-', 'advert', 'loading', 'placeholder', 'search', 'menu', 'nav', 'sidebar', 'footer', 'widget'];
            const idClass = (node.id + ' ' + node.className).toLowerCase();
            if (junkKws.some(kw => idClass.includes(kw) || url.toLowerCase().includes(kw))) return true;
            const w = parseInt(node.getAttribute('width') || node.style.width);
            const h = parseInt(node.getAttribute('height') || node.style.height);
            if (w > 0 && w < 100) return true;
            if (h > 0 && h < 100) return true;
            if (coverImage && url === coverImage) return true;
            return false;
          };
          if (url && !isJunk()) {
            chunks.push({ type: 'image', content: url });
          }
        } else if (tag === 'br') {
          currentPara += " ";
        } else {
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

    for (let c of tempDiv.childNodes) {
      if (contentEndReached) break;
      processNode(c);
    }

    const junkPatterns = [
      /^\.entry-/i, /^#post-/i, /^#main$/i, /^post content goes here$/i,
      /^author box$/i, /^wordrpess comments/i, /^wordpress comments/i,
      /^disqus/i, /full-screen-icon/i, /^recommended/i, /^mobile prices$/i,
      /^advertisement$/i, /^undefined$/i, /^\s*$/
    ];

    let safeChunks = chunks.filter(c => {
      if (!c || !c.content || c.content.trim() === '') return false;
      const text = c.content.replace(/<[^>]*>/g, '').trim();
      if (!text) return false;
      return !junkPatterns.some(p => p.test(text));
    });

    // Enhanced Duplication Check (Check first 3 chunks for overlap)
    // Common on news sites where an excerpt or summary is repeated at the start of the body
    for (let i = 0; i < Math.min(2, safeChunks.length - 1); i++) {
        const current = safeChunks[i].content.replace(/<[^>]*>/g, '').trim();
        const next = safeChunks[i+1].content.replace(/<[^>]*>/g, '').trim();
        
        if (current.length > 40 && next.length > 40) {
            // Check if one is a subset of the other (accounting for small differences like datelines)
            if (next.includes(current) || current.includes(next) || 
                next.substring(0, 100).includes(current.substring(0, 100)) ||
                current.substring(0, 100).includes(next.substring(0, 100))) {
                
                // If current has a dateline but next doesn't, keep current (but strip it later)
                // Usually we want to remove the shorter summary chunk
                if (current.length < next.length) {
                    safeChunks.splice(i, 1);
                    i--; // Re-check this position
                } else {
                    safeChunks.splice(i+1, 1);
                }
            }
        }
    }

    let sourceCategory = '';
    let sourceTags = [];

    const categorySelectors = [
      'meta[property="article:section"]',
      'meta[name="category"]',
      '.breadcrumb .current',
      '.breadcrumbs a:last-child',
      '.post-category a',
      '.entry-category a',
      '.news-category a',
      '.category-name',
      '.category-links a',
      '.samaa-category',
      '.propakistani-lens-category',
      '.category-label',
      '.breadcrumb li:last-child',
      '.elementor-widget-cmsmasters-nav-menu__item-link-top',
      '.g1-breadcrumbs a:nth-last-child(2)',
      'article[class*="category-"]',
      'body[class*="category-"]'
    ];
    for (let sel of categorySelectors) {
      const el = document.querySelector(sel);
      if (el) {
        if ((sel.startsWith('article') || sel.startsWith('body')) && sel.includes('category-')) {
            const match = el.className.match(/category-([a-z0-9-]+)/i);
            if (match) {
                sourceCategory = match[1].replace(/-/g, ' ');
                break;
            }
        }
        sourceCategory = el.content || el.textContent;
        if (sourceCategory) break;
      }
    }

    const tagSet = new Set();
    try {
      const jsonLdScripts = document.querySelectorAll('script[type="application/ld+json"]');
      for (let s of jsonLdScripts) {
        const data = JSON.parse(s.innerText);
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
      '.tags-links a',
      '.tag-item a',
      '.tag-cloud a',
      '.tags-list a',
      '.keyword-links a',
      'a[rel="tag"]',
      '.g1-tags a'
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
      category: '', 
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
