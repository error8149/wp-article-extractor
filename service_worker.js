const DEFAULT_SETTINGS_PATH = chrome.runtime.getURL('default-settings.json');
let cachedDefaults = null;

async function loadDefaults() {
  if (cachedDefaults) return cachedDefaults;
  try {
    const response = await fetch(DEFAULT_SETTINGS_PATH);
    if (response.ok) {
      cachedDefaults = await response.json();
    }
  } catch (error) {
    console.warn('Service worker could not load defaults', error);
  }
  return cachedDefaults;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === 'getDefaults') {
    loadDefaults().then(defaults => sendResponse({ defaults })).catch(() => sendResponse({ defaults: null }));
    return true;
  }
});
