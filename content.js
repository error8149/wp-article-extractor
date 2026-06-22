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

    // ---- Published date (most reliable sources first) ----
    // IMPORTANT: do NOT trust a bare <time> or .date first — many sites put a
    // live "today" clock in the header, which would override the real article
    // date. Structured metadata and the URL date are checked before those.

    // 1. Structured metadata
    const metaDateEl = document.querySelector(
      'meta[property="article:published_time"], meta[name="publish-date"], meta[itemprop="datePublished"], meta[name="date"]'
    );
    if (metaDateEl) extractedDate = (metaDateEl.getAttribute('content') || '').trim();

    // 2. JSON-LD structured data
    if (!extractedDate) {
      try {
        const jsonLdScripts = document.querySelectorAll('script[type="application/ld+json"]');
        for (let s of jsonLdScripts) {
          const data = JSON.parse(s.innerText);
          const d = data.datePublished || data.dateModified || (data["@graph"] && data["@graph"].find(item => item.datePublished)?.datePublished);
          if (d) { extractedDate = d; break; }
        }
      } catch (e) {}
    }

    // 3. Date embedded in the article URL, e.g. /2026/06/11/ or /11-06-2026/
    if (!extractedDate) {
      const path = window.location.pathname;
      let m = path.match(/\/(\d{4})[\/-](\d{1,2})[\/-](\d{1,2})(?:\/|$|\b)/); // yyyy(-/)mm(-/)dd
      if (m) {
        extractedDate = m[1] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0');
      } else {
        m = path.match(/\/(\d{1,2})-(\d{1,2})-(\d{4})(?:\/|$|\b)/);           // dd-mm-yyyy
        if (m) extractedDate = m[3] + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[1]).padStart(2, '0');
      }
    }

    // 4. Specific, trustworthy date containers (not generic .date/time)
    if (!extractedDate) {
      const specific = document.querySelector('.ListnewsDate, .entry-date, .post-date, .published, [itemprop="datePublished"]');
      if (specific) {
        extractedDate = (specific.getAttribute('datetime') || specific.content || specific.textContent || '').replace('|', '').trim();
      }
    }

    // 5. A "Month Day, Year" date near the top of the article body (e.g. Radio Pakistan)
    if (!extractedDate) {
      const topText = ((article.textContent || '') + ' ' + (document.body ? document.body.innerText.slice(0, 600) : ''));
      const m = topText.match(/([A-Z][a-z]+\s+\d{1,2},\s+\d{4})/);
      if (m) extractedDate = m[1];
    }

    // 6. Last resort: a <time datetime> attribute inside the article (NOT header clock text)
    if (!extractedDate) {
      const timeEl = document.querySelector('article time[datetime], .post time[datetime], main time[datetime]');
      if (timeEl) extractedDate = (timeEl.getAttribute('datetime') || '').trim();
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

    // Leading datelines / date prefixes to strip from the start of a paragraph:
    //   "PARIS, Jun 11 (APP):"   "ISLAMABAD:"   "NEW YORK (Reuters):"
    //   "March 25, 2026 (MLN):"
    // datelineRegex requires an ALL-CAPS place (>=3 chars) so it won't eat a
    // normal sentence like "He said:".
    const datelineRegex = /^[A-Z][A-Z.'\- ]{2,25}(?:,\s*[A-Za-z]{3,9}\.?\s*\d{1,2}(?:,?\s*\d{4})?)?\s*(?:\([A-Za-z0-9 .\-]{1,15}\))?\s*:\s*/;
    const datePrefixRegex = /^[A-Z][a-z]+\s+\d{1,2},\s+\d{4}\s*(?:\([^)]+\))?\s*:\s*/;

    // Phrases that reliably mark the END of the real article — everything from
    // here on is site boilerplate (related posts, social promos, footer menus,
    // newsletter/notification popups). Matching is case-insensitive "contains".
    // NOTE: these must be phrases that only appear AFTER the article ends.
    // "Also read" is deliberately NOT here — it appears mid-article, so it is
    // removed as a single line further below instead of stopping extraction.
    const END_MARKERS = [
      'content end', 'recommended posts', 'recommended for you',
      'stay connected with', 'get the latest business news',
      'add propakistani to preferred sources', 'for the latest business news',
      'for the latest tech news', "propakistani's whatsapp",
      "join propakistani's whatsapp", 'follow propakistani on google news',
      'propakistani community', 'join the groups below',
      'promoted stories', 'now trending',
      'would you like to receive notifications', "leave this field empty if you're human",
      'session expired', 'whatsapp channel'
    ];
    function hitsEnd(text) {
      const t = (text || '').toLowerCase();
      for (let k = 0; k < END_MARKERS.length; k++) {
        if (t.indexOf(END_MARKERS[k]) !== -1) return true;
      }
      return false;
    }
    function endPos(text) {
      const t = (text || '').toLowerCase();
      let pos = -1;
      for (let k = 0; k < END_MARKERS.length; k++) {
        const i = t.indexOf(END_MARKERS[k]);
        if (i !== -1 && (pos === -1 || i < pos)) pos = i;
      }
      return pos;
    }

    // Normalized article title, so we can drop a duplicate title heading/paragraph
    // that Readability sometimes pulls into the body.
    const normTitle = (article.title || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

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
           // Check for an end-of-article marker within the paragraph text
           if (hitsEnd(cleaned)) {
             console.log("Found end-of-article marker in paragraph, stopping.");
             contentEndReached = true;
             // Keep any real text that appears before the marker
             const markerPos = endPos(cleaned);
             if (markerPos > 0) {
               cleaned = cleaned.substring(0, markerPos).trim();
               if (cleaned) chunks.push({ type: 'paragraph', content: cleaned });
             }
             currentPara = "";
             return;
           }

           // Strip a leading dateline / date prefix from this paragraph (applied to
           // every paragraph so the real lead loses its "PARIS, Jun 11 (APP):" too).
           {
             const plainText = cleaned.replace(/<[^>]*>/g, '').trim();
             const m = plainText.match(datelineRegex) || plainText.match(datePrefixRegex);
             if (m) {
               const colonIdx = cleaned.indexOf(':');
               if (colonIdx !== -1 && colonIdx < 120) {
                 cleaned = cleaned.substring(colonIdx + 1).trim();
               } else {
                 cleaned = plainText.slice(m[0].length).trim();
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

          // Double check for an end-of-article marker inside table/list text
          if (hitsEnd(lower)) {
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
          if (hitsEnd(content)) {
            contentEndReached = true;
            break;
          }
          // Skip a heading that just repeats the article title (Readability duplicate)
          const headingPlain = content.replace(/<[^>]*>/g, '').trim().toLowerCase();
          if (normTitle && headingPlain === normTitle) {
            // don't push; it's the duplicated title
          } else if (content) {
            chunks.push({ type: 'heading', level: parseInt(tag[1]), content: content });
          }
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

    // Junk text patterns to filter out (whole-chunk removal)
    const junkPatterns = [
      /^\.entry-/i, /^#post-/i, /^#main$/i, /^post content goes here$/i,
      /^author box$/i, /^wordrpess comments/i, /^wordpress comments/i,
      /^disqus/i, /full-screen-icon/i, /^recommended/i, /^mobile prices$/i,
      /^advertisement$/i, /^undefined$/i, /^\s*$/,
      // Inline boilerplate that can sit in the middle of a page
      /^also read\b/i, /^read more\b/i, /^read also\b/i,
      /^\d*\s*shares?$/i, /^promoted stories$/i, /^now trending$/i,
      /^latest news$/i, /^get alerts$/i, /^stay connected/i,
      /^follow us\b/i, /^share this\b/i,
      // Byline line like "By Business Desk | Published Jun 11, 2026 | 11:24 pm"
      /^by\s+.{1,40}\bpublished\b/i
    ];

    // Remove a teaser/excerpt paragraph whose entire text is just a prefix of the
    // real article paragraphs that follow it. Excerpts often stitch together the
    // first couple of paragraphs and end with an ellipsis (or none at all), so we
    // compare on letters/digits only — punctuation, quotes and "…" are ignored.
    function alnumOf(s) { return (s || '').replace(/<[^>]*>/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ''); }
    const excerptDrop = new Set();
    for (let a = 0; a < chunks.length; a++) {
      const ca = chunks[a];
      if (!ca || ca.type !== 'paragraph') continue;
      const keyA = alnumOf(ca.content);
      if (keyA.length < 60) continue;                 // only substantial paragraphs
      // Concatenate the text of the paragraphs that come after this one.
      let follow = '';
      for (let b = a + 1; b < chunks.length && follow.length < keyA.length + 80; b++) {
        const cb = chunks[b];
        if (!cb || cb.type !== 'paragraph') continue;
        follow += alnumOf(cb.content);
      }
      // If this paragraph is exactly the opening of what follows, it's the teaser.
      if (follow.length >= keyA.length && follow.startsWith(keyA)) {
        excerptDrop.add(a);
      }
    }

    // Final safety: filter out junk, the duplicated title, teaser excerpt, and empties
    const safeChunks = chunks.filter((c, idx) => {
      if (excerptDrop.has(idx)) return false;
      if (!c || !c.content || c.content.trim() === '') return false;
      const text = c.content.replace(/<[^>]*>/g, '').trim();
      if (!text) return false;
      // Drop any chunk that is just the article title repeated
      if (normTitle && text.toLowerCase() === normTitle) return false;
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
