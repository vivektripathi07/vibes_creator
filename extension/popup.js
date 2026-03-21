const $ = id => document.getElementById(id);

// ── Settings persistence ─────────────────────────────────────────────────────

async function getSettings() {
  return new Promise(resolve => {
    chrome.storage.local.get(['gh_token', 'gh_user', 'gh_repo'], resolve);
  });
}

async function saveSettings(token, user, repo) {
  return new Promise(resolve => {
    chrome.storage.local.set({ gh_token: token, gh_user: user, gh_repo: repo }, resolve);
  });
}

// ── UI helpers ───────────────────────────────────────────────────────────────

function setStatus(msg, type = 'info') {
  const el = $('status');
  el.textContent = msg;
  el.className = `status-${type}`;
}

function setLoading(on) {
  $('capture-btn').disabled = on;
  $('capture-btn').textContent = on ? 'uploading…' : 'capture visible tab';
}

// ── Settings panel toggle ────────────────────────────────────────────────────

$('toggle-settings').addEventListener('click', async () => {
  const sec = $('settings-section');
  const open = sec.classList.toggle('open');
  if (open) {
    const s = await getSettings();
    $('gh-token').value = s.gh_token || '';
    $('gh-user').value  = s.gh_user  || '';
    $('gh-repo').value  = s.gh_repo  || '';
  }
});

$('save-settings').addEventListener('click', async () => {
  const token = $('gh-token').value.trim();
  const user  = $('gh-user').value.trim();
  const repo  = $('gh-repo').value.trim();
  if (!token || !user || !repo) {
    setStatus('fill in all fields', 'err');
    return;
  }
  await saveSettings(token, user, repo);
  setStatus('settings saved', 'ok');
  $('settings-section').classList.remove('open');
});

// ── Capture ──────────────────────────────────────────────────────────────────

$('capture-btn').addEventListener('click', async () => {
  const s = await getSettings();

  if (!s.gh_token || !s.gh_user || !s.gh_repo) {
    setStatus('configure settings first', 'err');
    $('settings-section').classList.add('open');
    const settings = await getSettings();
    $('gh-token').value = settings.gh_token || '';
    $('gh-user').value  = settings.gh_user  || '';
    $('gh-repo').value  = settings.gh_repo  || '';
    return;
  }

  setLoading(true);
  setStatus('capturing…', 'info');

  try {
    // Get current tab URL for metadata
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    const sourceUrl = tab?.url || '';

    // Capture the visible tab as a PNG (base64 data URL)
    const dataUrl = await chrome.tabs.captureVisibleTab(null, { format: 'png' });

    // Strip the data URL header to get raw base64
    const base64 = dataUrl.split(',')[1];

    // Build filename: TIMESTAMP__ENCODED_URL.png
    const ts = Date.now();
    const encodedUrl = encodeURIComponent(sourceUrl).slice(0, 200);
    const filename = `${ts}__${encodedUrl}.png`;
    const path = `images/${filename}`;

    // Push to GitHub via Contents API
    const apiUrl = `https://api.github.com/repos/${s.gh_user}/${s.gh_repo}/contents/${path}`;

    const res = await fetch(apiUrl, {
      method: 'PUT',
      headers: {
        'Authorization': `Bearer ${s.gh_token}`,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify({
        message: `add vibe: ${new Date(ts).toISOString()}`,
        content: base64
      })
    });

    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.message || `HTTP ${res.status}`);
    }

    setStatus('saved ✓', 'ok');
  } catch (err) {
    console.error(err);
    setStatus(err.message || 'something went wrong', 'err');
  } finally {
    setLoading(false);
  }
});
