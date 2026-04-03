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
      '.pp-new-thumb', '.news_list'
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

    let category = "General";
    const textToScan = (article.title + " " + article.textContent).substring(0, 2000).toLowerCase();
    
    // --- Category Detection (Prioritized Order) ---
    // 1. Specific Contributors First (Highest Priority)
    if (/aiman khattak/i.test(textToScan)) category = "Aiman Khattak";
    else if (/farrukh saleem/i.test(textToScan)) category = "Dr Farrukh Saleem";
    else if (/hanzala khan/i.test(textToScan)) category = "Hanzala Khan";
    else if (/hira zafar/i.test(textToScan)) category = "Hira Zafar";
    else if (/waseem/i.test(textToScan)) category = "Waseem";
    else if (/hamza minhas/i.test(textToScan)) category = "Hamza Minhas";
    else if (/rimsha nawaz/i.test(textToScan)) category = "Rimsha Nawaz";
    else if (/duaa naqvi/i.test(textToScan)) category = "Duaa Naqvi";
    else if (/taimoor mustafa/i.test(textToScan)) category = "Taimoor Mustafa";
    else if (/zaeem ul hassan/i.test(textToScan)) category = "Zaeem Ul Hassan";
    else if (/contributor/i.test(textToScan)) category = "Our Contributors";

    // 2. Business & Finance (Common overlap, prioritize these)
    else if (/stock market|kse|psx|bourse|dividend|equity|debt|fdi|investor|interest rate|repo rate|monetary policy|bank|fiscal|finance/i.test(textToScan)) category = "Finance";
    else if (/business|market|startup|trade|export|import|commodity|profit|revenue|ecommerce/i.test(textToScan)) category = "Business";
    else if (/economy|economic|gdp|inflation|cpi|monetary|fbr|taxation/i.test(textToScan)) category = "Economy";

    // 3. Industry & Energy (More specific keywords)
    else if (/agriculture|agri|farm|crop|wheat|rice|cotton|livestock|farming|food security|poultry/i.test(textToScan)) category = "Agriculture";
    else if (/power generation|electricity tariff|gas pipeline|fuel price|petrol price|solar power|wind energy|hydro power/i.test(textToScan)) category = "Energy";
    else if (/industry|production|manufacturing|factory|textile|cement|steel/i.test(textToScan)) category = "Industry & Production";

    // 4. Other Specialized Categories
    else if (/social contract|governance|rights|constitution/i.test(textToScan)) category = "Social Contract";
    else if (/military and the people of pakistan|civil-military|army and people/i.test(textToScan)) category = "Military and the people of Pakistan";
    else if (/india|delhi|modi|kashmir/i.test(textToScan)) category = "India";
    else if (/cyber|internet|broadband|telecom|software|app|artificial intelligence|g-tech/i.test(textToScan)) category = "G-Tech";
    else if (/security|defence|terror|army|police|intelligence/i.test(textToScan)) category = "Security";
    else if (/sport|cricket|football|hockey|tennis|olympic|world cup/i.test(textToScan)) category = "G-Sports";
    else if (/health|lifestyle|travel|food|fashion|wellness|g-life/i.test(textToScan)) category = "G-Life";
    else if (/movie|music|actor|showbiz|entertainment/i.test(textToScan)) category = "Entertainment";
    else if (/opinion|editorial|column|writer/i.test(textToScan)) category = "Opinion";
    else if (/bleed green|environment|climate|sustainability/i.test(textToScan)) category = "Bleed Green";
    else if (/political|politics|election|parliament|government|prism/i.test(textToScan)) category = "Political Prism";
    else if (/special report|investigation|exclusive/i.test(textToScan)) category = "Special Reports";
    else if (/global|international|world/i.test(textToScan)) category = "Global";
    else if (/g-plus/i.test(textToScan)) category = "G-Plus";
    else if (/hilal|magazine|publication/i.test(textToScan)) category = "Hilal publishing";
    else if (/story|stories/i.test(textToScan)) category = "Stories";
    else if (/article/i.test(textToScan)) category = "Articles";

    let extractedDate = '';
    let extractedAuthor = article.byline || '';
    let extractedSource = article.siteName || window.location.hostname;
    
    // Source Name Mapping
    const sourceMapping = {
      'radio.gov.pk': 'Radio Pakistan'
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
    tempDiv.querySelectorAll('script, style, noscript, iframe, ins, .adsbygoogle, .mt-20, picture, img').forEach(el => el.remove());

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
        while(el.attributes.length > 0) el.removeAttribute(el.attributes[0].name);
        if (src) el.setAttribute('src', src);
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
    // Prefix to remove: e.g. "March 25, 2026 (MLN):" or "ISLAMABAD:"
    const prefixRegex = /^([A-Z][a-z]+\s+\d{1,2},\s+\d{4}\s*(\([^)]+\))?\:\s*|[A-Z\s]+\:\s*)/i;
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
    
    return {
      title: article.title || document.title,
      category: category,
      author: extractedAuthor || '',
      date: extractedDate || '',
      source: extractedSource || '',
      coverImage: coverImage || '',
      chunks: safeChunks
    };
  } catch (err) {
    return { error: err.toString() };
  }
})();
