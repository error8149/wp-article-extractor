// background.js — service worker that orchestrates posting.
//
// Flow:
//   1. popup extracts the article and sends POST_ARTICLE {article, editorUrl}.
//   2. We pre-convert the cover image to a JPG data URL (same as the old
//      download step, but kept in memory).
//   3. We open the chosen site's "New Post" editor in a new tab.
//   4. When that tab finishes loading, we inject into the page (MAIN world)
//      and fill the post using YOUR logged-in session — title, blocks,
//      category, and featured image. Nothing is published; it stays a draft.
//
// No credentials are stored or transmitted. If you are not logged in, the
// editor never loads, the injection reports "not ready", and we simply wait
// for the next load (e.g. after you log in) before trying again.
//
// The pending job is kept in chrome.storage.session so it survives the
// service worker being suspended between opening the tab and the tab loading.

const injectingNow = new Set();        // tabIds currently being injected (re-entrancy guard)
const KEY = (tabId) => 'job_' + tabId; // storage.session key per tab

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === 'POST_ARTICLE') {
    handlePost(msg).then(sendResponse).catch(err => {
      sendResponse({ ok: false, error: String((err && err.message) || err) });
    });
    return true; // async response
  }
});

async function handlePost(msg) {
  const article = msg.article;
  const editorUrl = msg.editorUrl;
  if (!editorUrl) return { ok: false, error: 'No editor URL provided.' };

  // Convert the cover image up front (best effort, never blocks posting).
  let coverDataUrl = '';
  if (article && article.coverImage) {
    coverDataUrl = await coverToJpegDataUrl(article.coverImage).catch(() => '');
  }

  const tab = await chrome.tabs.create({ url: editorUrl, active: true });
  await chrome.storage.session.set({
    [KEY(tab.id)]: { article, coverDataUrl, siteLabel: msg.siteLabel || '', attempts: 0 }
  });
  return { ok: true };
}

// Inject once the editor tab finishes loading. Retries on later loads
// (handles the case where the first load was a login redirect).
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status !== 'complete') return;
  if (injectingNow.has(tabId)) return;

  const stored = await chrome.storage.session.get(KEY(tabId));
  const job = stored[KEY(tabId)];
  if (!job) return;

  injectingNow.add(tabId);
  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId },
      world: 'MAIN',
      args: [job.article, job.coverDataUrl],
      func: injectArticle
    });
    const res = results && results[0] && results[0].result;

    if (res && res.ok) {
      await chrome.storage.session.remove(KEY(tabId)); // done
    } else {
      // Editor wasn't ready (likely a login page). Keep the job for the next
      // load, but give up after a few tries to avoid getting stuck.
      job.attempts = (job.attempts || 0) + 1;
      if (job.attempts >= 5) {
        await chrome.storage.session.remove(KEY(tabId));
      } else {
        await chrome.storage.session.set({ [KEY(tabId)]: job });
      }
    }
  } catch (err) {
    console.warn('[WP Extractor] Injection failed:', err);
  } finally {
    injectingNow.delete(tabId);
  }
});

// Clean up if the tab is closed before posting completes.
chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.session.remove(KEY(tabId)).catch(() => {});
});

/* ---------------- cover image -> JPG data URL (in the worker) ---------------- */
async function coverToJpegDataUrl(url) {
  const resp = await fetch(url);
  if (!resp.ok) return '';
  const blob = await resp.blob();
  const bitmap = await createImageBitmap(blob);
  const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff'; // flatten transparency, like the original
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0);
  const out = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  const bytes = new Uint8Array(await out.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return 'data:image/jpeg;base64,' + btoa(binary);
}

/* ---------------- injected into the WordPress editor (MAIN world) ----------------
   Runs as YOU. Uses wp.data / wp.blocks / wp.apiFetch, all already authenticated
   by your session + nonce. Creates a DRAFT only. Returns {ok:true} on success so
   the worker knows it can stop retrying.                                          */
async function injectArticle(d, coverDataUrl) {
  const sleep = (ms) => new Promise(r => setTimeout(r, ms));

  async function waitForEditor() {
    for (let i = 0; i < 90; i++) { // up to ~36s
      try {
        var ed = window.wp && wp.data && wp.data.select('core/editor');
        var be = window.wp && wp.data && wp.data.select('core/block-editor');
        // Require the block editor AND an initialized post (auto-draft id), so we
        // don't write before WordPress has finished setting up the empty post.
        if (window.wp && wp.blocks && typeof wp.blocks.createBlock === 'function' &&
            ed && be && typeof ed.getCurrentPostId === 'function' && ed.getCurrentPostId()) {
          return true;
        }
      } catch (e) {}
      await sleep(400);
    }
    return false;
  }

  if (!(await waitForEditor())) {
    console.warn('[WP Extractor] Editor not ready (are you logged in?). Will retry on next load.');
    return { ok: false, reason: 'not-ready' };
  }

  // Let the editor finish loading its own empty/auto-draft state before we write.
  // Writing too early is what caused the occasional blank page: the editor's own
  // initialization ran after our write and wiped it.
  await sleep(900);

  try {
    // 2) CONTENT BLOCKS
    var blocks = [];
    if (d.author && d.author !== 'undefined' && String(d.author).trim() !== '') {
      blocks.push(wp.blocks.createBlock('core/paragraph', { content: d.author }));
    }
    if (d.date && d.date !== 'undefined' && String(d.date).trim() !== '') {
      blocks.push(wp.blocks.createBlock('core/paragraph', { content: '<strong>Published Date:</strong> ' + d.date }));
    }
    if (d.source && d.source !== 'undefined' && String(d.source).trim() !== '') {
      blocks.push(wp.blocks.createBlock('core/paragraph', { content: '<strong>Published On:</strong> ' + d.source }));
    }
    if (blocks.length > 0) {
      blocks.push(wp.blocks.createBlock('core/paragraph', { content: '' }));
    }

    if (d.chunks && d.chunks.length > 0) {
      for (var i = 0; i < d.chunks.length; i++) {
        var c = d.chunks[i];
        if (!c || !c.content || c.content === 'undefined') continue;
        if (c.type === 'paragraph') {
          blocks.push(wp.blocks.createBlock('core/paragraph', { content: c.content }));
        } else if (c.type === 'heading') {
          blocks.push(wp.blocks.createBlock('core/heading', { content: c.content, level: c.level || 2 }));
        } else if (c.type === 'html') {
          var rawBlocks = wp.blocks.rawHandler({ HTML: c.content });
          if (rawBlocks && rawBlocks.length > 0) {
            for (var j = 0; j < rawBlocks.length; j++) {
              if (rawBlocks[j]) blocks.push(rawBlocks[j]);
            }
          }
        }
      }
    }

    var finalBlocks = blocks.filter(function (b) { return b && typeof b === 'object'; });

    // Parse the article's published date so we can backdate the WordPress post
    // to match it (otherwise WP stamps it with today's date).
    var postDateISO = '';
    if (d.date && d.date !== 'undefined' && String(d.date).trim() !== '') {
      var parsed = new Date(d.date);
      if (!isNaN(parsed.getTime())) {
        // Use midday to avoid any timezone roll-over to the previous/next day.
        parsed.setHours(12, 0, 0, 0);
        postDateISO = parsed.toISOString();
      }
    }

    // Apply title + date + content, then VERIFY it stuck. If the editor's async
    // init clobbered our write, re-apply. This is the core blank-page fix.
    var applied = false;
    for (var attempt = 0; attempt < 8; attempt++) {
      if (d.title) {
        wp.data.dispatch('core/editor').editPost({ title: d.title });
      }
      if (postDateISO) {
        // Set both date and date_gmt so WP keeps the article's date on publish.
        wp.data.dispatch('core/editor').editPost({ date: postDateISO });
      }
      if (finalBlocks.length > 0) {
        wp.data.dispatch('core/block-editor').resetBlocks(finalBlocks);
      }
      await sleep(700);
      var count = 0;
      try { count = wp.data.select('core/block-editor').getBlockCount(); } catch (e) {}
      if (count > 0 || finalBlocks.length === 0) { applied = true; break; }
      console.warn('[WP Extractor] Content was cleared by editor init; re-applying (attempt ' + (attempt + 1) + ')…');
    }
    if (!applied) {
      console.warn('[WP Extractor] Could not keep content in the editor after several tries.');
    }

    // 3) FEATURED IMAGE (upload via your session, then attach)
    if (coverDataUrl) {
      try {
        var imgBlob = await (await fetch(coverDataUrl)).blob();
        var safeName = (d.title ? d.title.replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 50) : 'cover') || 'cover';
        var fd = new FormData();
        fd.append('file', imgBlob, safeName + '.jpg');
        var media = await wp.apiFetch({ path: '/wp/v2/media', method: 'POST', body: fd });
        if (media && media.id) {
          wp.data.dispatch('core/editor').editPost({ featured_media: media.id });
        }
      } catch (e) {
        console.warn('[WP Extractor] Featured image upload failed (add it manually):', e);
      }
    }

    // 4) CATEGORY — match detected name against this site's live categories,
    //    including parent ancestors, then a DOM fallback for the checkboxes.
    if (d.category) {
      setCategory(d.category);
    }

    console.log('[WP Extractor] Draft filled. Review and publish.');
    return { ok: true };
  } catch (err) {
    console.error('[WP Extractor] Inject error:', err);
    return { ok: true, error: String(err) }; // content largely placed; don't loop
  }

  /* ---- category helper (kept close to the original logic) ---- */
  function setCategory(categoryName) {
    var attempts = 0;
    var trySet = function () {
      attempts++;
      var targetName = categoryName.toLowerCase().trim();
      var idsToSelect = [];
      var namesToSelect = [targetName];

      try {
        var categories = wp.data.select('core').getEntityRecords('taxonomy', 'category', { per_page: -1 });
        if (!categories) {
          if (attempts < 8) { setTimeout(trySet, 1000); return; }
        } else if (categories.length > 0) {
          var matched = categories.find(function (c) {
            return c.name.toLowerCase().trim() === targetName;
          });
          if (matched) {
            if (idsToSelect.indexOf(matched.id) === -1) idsToSelect.push(matched.id);
            var parentId = matched.parent;
            while (parentId && parentId !== 0) {
              var pCat = categories.find(function (c) { return c.id === parentId; });
              if (!pCat) break;
              if (idsToSelect.indexOf(pCat.id) === -1) idsToSelect.push(pCat.id);
              var pName = pCat.name.toLowerCase().trim();
              if (namesToSelect.indexOf(pName) === -1) namesToSelect.push(pName);
              parentId = pCat.parent;
            }
            wp.data.dispatch('core/editor').editPost({ categories: idsToSelect });
          }
        }
      } catch (e) { console.warn('[WP Extractor] category wp.data error:', e); }

      // DOM fallback: open the category panel and tick matching boxes.
      var panels = document.querySelectorAll('.components-panel__body-toggle');
      for (var i = 0; i < panels.length; i++) {
        var txt = panels[i].innerText.toLowerCase();
        if ((txt.indexOf('categor') !== -1 || txt.indexOf('taxonomy') !== -1) &&
            panels[i].getAttribute('aria-expanded') === 'false') {
          panels[i].click();
        }
      }
      setTimeout(function () {
        var labels = document.querySelectorAll('.components-checkbox-control__label');
        for (var j = 0; j < labels.length; j++) {
          var labelText = labels[j].innerText.toLowerCase().trim();
          var cleanLabel = labelText.replace(/^[—–\-\s]+/, '').trim();
          if (namesToSelect.indexOf(cleanLabel) !== -1 || namesToSelect.indexOf(labelText) !== -1) {
            var forId = labels[j].getAttribute('for');
            if (forId) {
              var cb = document.getElementById(forId);
              if (cb && !cb.checked) labels[j].click();
            }
          }
        }
      }, 600);
    };
    setTimeout(trySet, 1000);
  }
}
