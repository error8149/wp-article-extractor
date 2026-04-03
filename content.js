// This script is injected into the web page to extract plain text
(async function() {
  try {
    const documentClone = document.cloneNode(true);

    // Remove basic junk to clean Readability's parsing
    const junkSelectors = [
      '#comments', '.comments', '.comment-list', '.respond', '.reply',
      '.related', '.related-posts', '.trending', '.latest-news', '.read-more',
      '.widget', '.sidebar', '.author-box', '.share-buttons', '.social-share',
      '.ad-unit', '.advertisement', '.res.shares-table', '.whatsapp-cta',
      '.nav-links'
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
    
    if (/finance|business|market|stock|bank|money|profit|fiscal|tax|loan|billion|million|kse|bourse/i.test(textToScan)) category = "Finance & business";
    else if (/economy|economic|gdp|inflation|development|monetary/i.test(textToScan)) category = "Economy";
    else if (/energy|power|electricity|gas|fuel|oil|petrol|solar|wind/i.test(textToScan)) category = "Energy";
    else if (/industry|production|manufacturing|factory/i.test(textToScan)) category = "Industry & Production";
    else if (/agri|farm|crop|wheat|rice|cotton|livestock/i.test(textToScan)) category = "Agriculture";
    else if (/security|military|defence|terror|army/i.test(textToScan)) category = "Security";
    else if (/tech|software|digital|cyber|startup|app/i.test(textToScan)) category = "IT";

    let extractedDate = '';
    let extractedAuthor = article.byline || '';
    let extractedSource = article.siteName || window.location.hostname;
    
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

    if (!extractedAuthor) {
      const authorMeta = document.querySelector('meta[name="author"]');
      if (authorMeta) extractedAuthor = authorMeta.content;
    }
    extractedAuthor = extractedAuthor.replace(/^By\s+/i, '').trim();
    
    // Ignore publication names in author field
    const ignoreAuthors = ["MG News", "Mettis Global", "Mettis Link News", "Admin"];
    if (ignoreAuthors.some(name => extractedAuthor.toLowerCase().includes(name.toLowerCase()))) {
      extractedAuthor = "";
    }

    const tempDiv = document.createElement('div');
    tempDiv.innerHTML = article.content;
    
    // Aggressive sanitization
    const els = tempDiv.querySelectorAll('*');
    for (let el of els) {
      const tag = el.tagName.toLowerCase();
      if (tag === 'a') {
        const href = el.getAttribute('href');
        while(el.attributes.length > 0) el.removeAttribute(el.attributes[0].name);
        if (href) el.setAttribute('href', href);
      } else if (tag === 'td' || tag === 'th') {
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
    const prefixRegex = /^[A-Z][a-z]+\s+\d{1,2},\s+\d{4}\s*(\([^)]+\))?:\s*/;
    let prefixRemoved = false;

    let chunks = [];
    function isBlock(node) {
      if (node.nodeType !== Node.ELEMENT_NODE) return false;
      const tag = node.tagName.toLowerCase();
      const blockTags = ['div','p','table','ul','ol','h1','h2','h3','h4','h5','h6','blockquote','article','section','main','header','footer','nav','aside','figure'];
      return blockTags.includes(tag);
    }

    function processNode(container) {
      let currentPara = "";
      
      const flush = () => {
        // Strip <br> and normalize space
        let cleaned = currentPara.replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim();
        if (cleaned) {
           // Initial prefix cleanup
           if (!prefixRemoved) {
             const match = cleaned.match(prefixRegex);
             if (match) {
               cleaned = cleaned.replace(match[0], '').trim();
               prefixRemoved = true;
             }
           }
           // Filter out copyright junk
           const lower = cleaned.toLowerCase();
           if (lower.indexOf('copyright') !== -1 && (lower.indexOf('mettis') !== -1 || lower.indexOf('global') !== -1)) {
             currentPara = "";
             return;
           }
           if (cleaned) chunks.push({ type: 'paragraph', content: cleaned });
        }
        currentPara = "";
      };

      for (let node of container.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) {
          currentPara += node.textContent;
          continue;
        }
        
        const tag = node.tagName?.toLowerCase();
        
        if (tag === 'table' || tag === 'ul' || tag === 'ol' || tag === 'blockquote') {
          flush();
          const lower = node.innerText.toLowerCase();
          if (!(lower.indexOf('copyright') !== -1 && (lower.indexOf('mettis') !== -1 || lower.indexOf('global') !== -1))) {
            chunks.push({ type: 'html', content: node.outerHTML });
          }
        } else if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
          flush();
          const content = node.innerHTML.trim().replace(/\s+/g, ' ');
          if (content) chunks.push({ type: 'heading', level: parseInt(tag[1]), content: content });
        } else if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article') {
          if (hasBlockChild(node)) {
            flush();
            processNode(node);
          } else {
            flush(); 
            currentPara = node.innerHTML;
            flush();
          }
        } else if (tag === 'br') {
          currentPara += " ";
        } else {
          // Inline elements (span, a, strong, etc.)
          currentPara += node.outerHTML;
        }
      }
      flush();
    }

    
    for (let c of tempDiv.childNodes) {
      processNode(c);
    }
    
    return {
      title: article.title || document.title,
      category: category,
      author: extractedAuthor,
      date: extractedDate,
      source: extractedSource,
      coverImage: coverImage,
      chunks: chunks
    };
  } catch (err) {
    return { error: err.toString() };
  }
})();
