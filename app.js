'use strict';
/* Design Team Hub renderer — vanilla JS, no build step.
   Electron (preload bridge) aur browser dono mein chalta hai. */
(function () {
  const $ = (id) => document.getElementById(id);
  const bridge = window.hubBridge || null;
  const STATUS_LABELS = { draft: 'Draft', 'in-review': 'In review', approved: 'Approved', delivered: 'Delivered' };
  const SYNC_LABELS = { synced: '✓ GitHub par hai', pending: '◐ Pending', error: '✕ Error' };

  const state = {
    demo: false, token: null,
    settings: {
      owner: window.HubGitHub.DEFAULT_OWNER,
      repo: window.HubGitHub.DEFAULT_REPO,
      clientId: localStorage.getItem('dth-oauth-client-id') || 'Ov23liDTQZf3r741Ro6O',
    },
    me: null, members: [], folders: [], files: [], activity: [],
    selectedMemberId: '', selectedFolderId: '', listView: false,
    currentFile: null, comments: [], versions: [],
    uploadFile: null, folderEditId: null, previewBlobUrl: null,
  };
  const gh = window.HubGitHub.createClient({ getToken: () => state.token, getSettings: () => state.settings });

  // ---------- helpers ----------
  const esc = (v) => String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const tagsOf = (f) => Array.isArray(f.tags) ? f.tags
    : String(f.tags || '').split(',').map((t) => t.trim()).filter(Boolean);
  const memberById = (id) => state.members.find((m) => m.id === id);
  const folderById = (id) => state.folders.find((f) => f.id === id);
  const initials = (name) => String(name || '?').split(/\s+/).map((w) => w[0]).slice(0, 2).join('').toUpperCase();
  function fmtSize(n) {
    n = Number(n) || 0;
    if (n < 1024) return n + ' B';
    if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
    return (n / 1024 / 1024).toFixed(1) + ' MB';
  }
  function fmtDate(v) {
    const d = new Date(v);
    return isNaN(d) ? '' : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }
  let toastTimer = null;
  function toast(msg) {
    const el = $('toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, 4200);
  }
  const demoToast = () => toast('Demo mode: ye change save NAHI hua — sirf sample data hai.');
  function openExternal(url) {
    if (bridge && bridge.openExternal) return bridge.openExternal(url);
    window.open(url, '_blank', 'noopener');
    return Promise.resolve();
  }
  async function saveToken(token) {
    state.token = token || null;
    if (bridge && bridge.setToken) {
      if (token) await bridge.setToken(token); else await bridge.clearToken();
    } else if (token) localStorage.setItem('dth-token', token);
    else localStorage.removeItem('dth-token');
  }
  async function loadToken() {
    if (bridge && bridge.getToken) return bridge.getToken();
    return localStorage.getItem('dth-token');
  }
  function setSettings(next) {
    state.settings = Object.assign({}, state.settings, next || {});
    localStorage.setItem('dth-repo-owner', state.settings.owner);
    localStorage.setItem('dth-repo-name', state.settings.repo);
    localStorage.setItem('dth-oauth-client-id', state.settings.clientId);
    $('repoOwnerInput').value = state.settings.owner;
    $('repoNameInput').value = state.settings.repo;
    $('clientIdInput').value = state.settings.clientId;
    $('settingsRepoOwner').value = state.settings.owner;
    $('settingsRepoName').value = state.settings.repo;
    $('settingsClientId').value = state.settings.clientId;
  }
  function readLoginSettings() {
    setSettings({
      owner: $('repoOwnerInput').value.trim() || window.HubGitHub.DEFAULT_OWNER,
      repo: $('repoNameInput').value.trim() || window.HubGitHub.DEFAULT_REPO,
      clientId: $('clientIdInput').value.trim(),
    });
  }

  // ---------- session ----------
  function showLogin(msg) {
    $('appView').hidden = true;
    $('loginView').hidden = false;
    $('loginError').textContent = msg || '';
  }
  function showApp() {
    $('loginView').hidden = true;
    $('appView').hidden = false;
    $('demoBanner').hidden = !state.demo;
    $('meLabel').textContent = state.me
      ? state.me.name + (state.me.title ? ' · ' + state.me.title : '') + (state.demo ? ' · DEMO' : '')
      : '';
    renderAll();
  }
  async function loadBootstrap() {
    const data = await gh.bootstrap(state.me);
    state.me = data.me || null;
    state.members = data.members || [];
    state.folders = data.folders || [];
    state.files = data.files || [];
    state.activity = data.activity || [];
  }
  async function loginWithToken(token) {
    await saveToken(token);
    state.demo = false;
    const verified = await gh.verifyLogin();
    state.me = verified.member;
    await loadBootstrap();
    showApp();
    toast('Login ho gaya. Khush aamdeed' + (state.me ? ', ' + state.me.name : '') + '!');
  }
  async function startGuest() {
    // Public view: bina login sirf UIs dekho, upload/comment ke liye token login.
    state.demo = false; state.token = null;
    state.me = { id: 'guest', name: 'Guest', title: 'Sirf dekh sakte hain' };
    await loadBootstrap();
    if (!state.me) state.me = { id: 'guest', name: 'Guest', title: 'Sirf dekh sakte hain' };
    showApp();
  }
  function startDemo() {
    const d = window.HubDemo;
    state.demo = true; state.token = null;
    state.me = d.me; state.members = d.members.slice();
    state.folders = d.folders.slice(); state.files = d.files.slice();
    state.activity = d.activity.slice();
    state.selectedMemberId = ''; state.selectedFolderId = '';
    showApp();
    toast('Demo mode on hai — sample data, kuch save nahi hoga.');
  }
  async function logout() {
    await saveToken(null);
    state.demo = false; state.me = null; state.currentFile = null;
    closePreview(); closeModal('settingsModal');
    showLogin('');
  }

  // ---------- rendering ----------
  function renderAll() {
    renderMembers(); renderFolders(); renderActivity();
    renderFilterOptions(); renderStats(); renderFiles();
  }
  function renderMembers() {
    const counts = {};
    state.files.forEach((f) => { counts[f.memberId] = (counts[f.memberId] || 0) + 1; });
    let html = '<button type="button" class="member-btn' + (!state.selectedMemberId ? ' active' : '') +
      '" data-member=""><span class="avatar" style="background:#40534a">Sab</span>' +
      '<span class="who"><strong>Poori team</strong><span>' + state.files.length + ' files</span></span></button>';
    html += state.members.map((m) =>
      '<button type="button" class="member-btn' + (state.selectedMemberId === m.id ? ' active' : '') +
      '" data-member="' + esc(m.id) + '">' +
      '<span class="avatar" style="background:' + esc(m.color || '#0e9f6e') + '">' + esc(initials(m.name)) + '</span>' +
      '<span class="who"><strong>' + esc(m.name) + '</strong><span>' +
      esc(m.title || m.role || '') + ' · ' + (counts[m.id] || 0) + ' files</span></span></button>'
    ).join('');
    $('memberList').innerHTML = html;
    $('memberList').querySelectorAll('[data-member]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.selectedMemberId = btn.dataset.member;
        state.selectedFolderId = '';
        $('memberFilter').value = state.selectedMemberId;
        renderMembers(); renderFolders(); renderFiles();
      });
    });
  }
  function renderFolders() {
    const visible = state.folders.filter((f) => !state.selectedMemberId || f.memberId === state.selectedMemberId);
    let html = '<button type="button" class="folder-btn' + (!state.selectedFolderId ? ' active' : '') +
      '" data-folder="">📁 Sab folders</button>';
    html += visible.map((f) => {
      const count = state.files.filter((x) => x.folderId === f.id).length;
      const owner = memberById(f.memberId);
      return '<div class="folder-btn' + (state.selectedFolderId === f.id ? ' active' : '') + '" data-folder="' + esc(f.id) + '" role="button" tabindex="0">' +
        '<span>📁 ' + esc(f.name) + (owner && !state.selectedMemberId ? ' <span class="muted small">(' + esc(owner.name) + ')</span>' : '') + '</span>' +
        '<span class="folder-actions"><span class="count">' + count + '</span>' +
        '<button type="button" data-rename-folder="' + esc(f.id) + '" title="Rename">✎</button>' +
        '<button type="button" data-delete-folder="' + esc(f.id) + '" title="Delete">✕</button></span></div>';
    }).join('');
    $('folderList').innerHTML = html || '<p class="muted small">Abhi folder nahi hai.</p>';
    $('folderList').querySelectorAll('[data-folder]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('[data-rename-folder],[data-delete-folder]')) return;
        state.selectedFolderId = el.dataset.folder;
        renderFolders(); renderFiles();
      });
    });
    $('folderList').querySelectorAll('[data-rename-folder]').forEach((b) =>
      b.addEventListener('click', () => openFolderModal(b.dataset.renameFolder)));
    $('folderList').querySelectorAll('[data-delete-folder]').forEach((b) =>
      b.addEventListener('click', () => deleteFolder(b.dataset.deleteFolder)));
  }
  function renderActivity() {
    $('activityFeed').innerHTML = state.activity.slice(0, 12).map((a) =>
      '<li><strong>' + esc(a.actorName || 'Team') + '</strong> ' + esc(a.action || '') +
      (a.detail ? ' — ' + esc(a.detail) : '') + '<time>' + esc(fmtDate(a.createdAt)) + '</time></li>'
    ).join('') || '<li class="muted">Abhi koi activity nahi.</li>';
  }
  function renderFilterOptions() {
    const toolSel = $('toolFilter'); const toolVal = toolSel.value;
    const tools = [...new Set(state.files.map((f) => f.tool).filter(Boolean))].sort();
    toolSel.innerHTML = '<option value="">Sab tools</option>' +
      tools.map((t) => '<option value="' + esc(t) + '">' + esc(t) + '</option>').join('');
    toolSel.value = tools.includes(toolVal) ? toolVal : '';
    const memSel = $('memberFilter');
    memSel.innerHTML = '<option value="">Sab members</option>' +
      state.members.map((m) => '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>').join('');
    memSel.value = state.selectedMemberId;
  }
  function renderStats() {
    $('statFiles').textContent = state.files.length;
    $('statMembers').textContent = state.members.length;
    $('statInReview').textContent = state.files.filter((f) => f.status === 'in-review').length;
    $('statApproved').textContent = state.files.filter((f) => ['approved', 'delivered'].includes(f.status)).length;
    $('statPendingSync').textContent = state.files.filter((f) => f.syncStatus === 'synced').length;
  }
  function visibleFiles() {
    const q = $('searchInput').value.trim().toLowerCase();
    const status = $('statusFilter').value;
    const tool = $('toolFilter').value;
    const memberId = $('memberFilter').value || state.selectedMemberId;
    let list = state.files.filter((f) => {
      if (memberId && f.memberId !== memberId) return false;
      if (state.selectedFolderId && f.folderId !== state.selectedFolderId) return false;
      if (status && f.status !== status) return false;
      if (tool && f.tool !== tool) return false;
      if (q) {
        const hay = [f.title, f.fileName, f.tool, (memberById(f.memberId) || {}).name,
          tagsOf(f).join(' ')].join(' ').toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sort = $('sortSelect').value;
    list.sort((a, b) => {
      if (sort === 'name') return String(a.title).localeCompare(String(b.title));
      if (sort === 'recent') return new Date(b.updatedAt) - new Date(a.updatedAt);
      return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || new Date(b.updatedAt) - new Date(a.updatedAt);
    });
    return list;
  }
  function fileKind(f) {
    const name = String(f.fileName || '').toLowerCase();
    if ((f.mimeType || '').includes('html') || name.endsWith('.html')) return 'HTML';
    if ((f.mimeType || '').startsWith('image/')) return 'IMAGE';
    if ((f.mimeType || '').includes('pdf') || name.endsWith('.pdf')) return 'PDF';
    if (/\.(md|txt|json)$/.test(name)) return name.split('.').pop().toUpperCase();
    return 'FILE';
  }
  function publicFileUrl(f) {
    return 'https://cdn.jsdelivr.net/gh/officialhivemind47-creator/design-team-hub-data@main/' +
      String(f.githubPath || '').split('/').map(encodeURIComponent).join('/');
  }
  function thumbHtml(f) {
    const kind = fileKind(f);
    if (!state.demo && f.githubPath && kind === 'HTML')
      return '<div class="file-thumb live"><iframe loading="lazy" sandbox="allow-scripts" tabindex="-1" title="" data-thumb-path="' + esc(f.githubPath) + '"></iframe></div>';
    if (!state.demo && f.githubPath && kind === 'IMAGE')
      return '<div class="file-thumb live"><img loading="lazy" alt="" src="' + esc(publicFileUrl(f)) + '"></div>';
    return '<div class="file-thumb">' + esc(kind) + (f.pinned ? ' 📌' : '') + '</div>';
  }

  function inlineDataImages(text) {
    // Kuch UIs images script se bharti hain (data-img + __IMGS map) jo
    // sandboxed preview mein nahi chalta — images seedha src mein daal do.
    const m = text.match(/__IMGS\s*=\s*(\{[\s\S]*?\});\s*document\.querySelectorAll/);
    if (!m) return text;
    let map;
    try { map = JSON.parse(m[1]); } catch (_) { return text; }
    return text.replace(/<img([^>]*?)data-img="([^"]+)"([^>]*?)>/g, (tag, a, id, b) => {
      const uri = map[id];
      if (!uri) return tag;
      const clean = (a + b).replace(/\ssrc="[^"]*"/, '');
      return '<img' + clean + ' src="' + uri + '">';
    });
  }
  async function loadThumbs() {
    await Promise.all([...document.querySelectorAll('iframe[data-thumb-path]')].map(async (frame) => {
      const path = frame.getAttribute('data-thumb-path');
      try {
        const bytes = await gh.getRawBytes(path);
        let text = new TextDecoder().decode(bytes);
        const base = 'https://cdn.jsdelivr.net/gh/officialhivemind47-creator/design-team-hub-data@main/' +
          path.split('/').slice(0, -1).map(encodeURIComponent).join('/') + '/';
        text = text.replace(/<head([^>]*)>/i, '<head$1><base href="' + base + '">');
        frame.srcdoc = inlineDataImages(text);
      } catch (_) { /* thumb na aye to card phir bhi khulta hai */ }
    }));
  }
  function renderFiles() {
    const list = visibleFiles();
    $('fileGrid').className = 'file-grid' + (state.listView ? ' list' : '');
    $('emptyState').hidden = list.length > 0;
    $('fileGrid').innerHTML = list.map((f) => {
      const owner = memberById(f.memberId); const folder = folderById(f.folderId);
      const sync = f.syncStatus || 'synced';
      return '<button type="button" class="file-card" data-file="' + esc(f.id) + '">' +
        thumbHtml(f) +
        '<h3>' + esc(f.title || f.fileName) + '</h3>' +
        '<div class="muted small">' + esc(owner ? owner.name : '') +
        (folder ? ' · 📁 ' + esc(folder.name) : '') + ' · v' + esc(f.version || 1) +
        ' · ' + esc(fmtSize(f.sizeBytes)) + '</div>' +
        '<div class="badges">' +
        (f.tool ? '<span class="badge tool">' + esc(f.tool) + '</span>' : '') +
        '<span class="badge status-' + esc(f.status || 'draft') + '">' + esc(STATUS_LABELS[f.status] || f.status || 'Draft') + '</span>' +
        (f.pinned ? '<span class="badge pin">📌 Pinned</span>' : '') +
        tagsOf(f).map((t) => '<span class="badge tag">#' + esc(t) + '</span>').join('') +
        '</div><div class="sync ' + esc(sync) + '">' + esc(SYNC_LABELS[sync] || sync) +
        ' · 💬 ' + esc(f.commentCount || 0) + ' · ' + esc(fmtDate(f.updatedAt)) + '</div></button>';
    }).join('');
    $('fileGrid').querySelectorAll('[data-file]').forEach((card) =>
      card.addEventListener('click', () => openPreview(card.dataset.file)));
    loadThumbs();
  }

  // ---------- folders ----------
  function fillMemberSelect(sel, value) {
    sel.innerHTML = state.members.map((m) =>
      '<option value="' + esc(m.id) + '">' + esc(m.name) + '</option>').join('');
    if (value) sel.value = value;
  }
  function openFolderModal(editId) {
    state.folderEditId = editId || null;
    const folder = editId ? folderById(editId) : null;
    $('folderHeading').textContent = folder ? 'Folder rename karo' : 'New folder banao';
    $('folderNameInput').value = folder ? folder.name : '';
    fillMemberSelect($('folderMemberSelect'),
      folder ? folder.memberId : (state.selectedMemberId || (state.me && state.me.id)));
    $('folderMemberSelect').disabled = !!folder;
    $('folderError').textContent = '';
    openModal('folderModal');
    $('folderNameInput').focus();
  }
  async function submitFolder() {
    const name = $('folderNameInput').value.trim();
    if (!name) { $('folderError').textContent = 'Folder ka naam likho.'; return; }
    try {
      if (state.demo) {
        if (state.folderEditId) folderById(state.folderEditId).name = name;
        else state.folders.push({ id: 'demo-folder-' + Date.now(), memberId: $('folderMemberSelect').value, name });
        demoToast();
      } else if (state.folderEditId) {
        const folder = folderById(state.folderEditId);
        await gh.renameFolder(folder, name, state.files.filter((f) => f.folderId === folder.id));
        await loadBootstrap(); toast('Folder rename ho gaya.');
      } else {
        await gh.createFolder($('folderMemberSelect').value, name);
        await loadBootstrap(); toast('Folder ban gaya: ' + name);
      }
      closeModal('folderModal'); renderAll();
    } catch (e) { $('folderError').textContent = e.message; }
  }
  async function deleteFolder(id) {
    const folder = folderById(id);
    if (!folder || !confirm('Folder "' + folder.name + '" delete kar dun? Files delete nahi hongi, sirf folder hatega.')) return;
    try {
      if (state.demo) {
        state.folders = state.folders.filter((f) => f.id !== id);
        state.files.forEach((f) => { if (f.folderId === id) f.folderId = null; });
        demoToast();
      } else {
        await gh.deleteFolder(folder, state.files.filter((f) => f.folderId === id)); await loadBootstrap(); toast('Folder delete ho gaya.');
      }
      if (state.selectedFolderId === id) state.selectedFolderId = '';
      renderAll();
    } catch (e) { toast('Delete fail: ' + e.message); }
  }

  // ---------- upload ----------
  function fillUploadFolders() {
    const memberId = $('uploadMember').value;
    const opts = state.folders.filter((f) => f.memberId === memberId);
    $('uploadFolder').innerHTML = '<option value="">(Koi folder nahi)</option>' +
      opts.map((f) => '<option value="' + esc(f.id) + '">' + esc(f.name) + '</option>').join('');
    if (state.selectedFolderId && opts.some((f) => f.id === state.selectedFolderId)) {
      $('uploadFolder').value = state.selectedFolderId;
    }
  }
  function openUpload() {
    state.uploadFile = null;
    $('fileInput').value = ''; $('chosenFileLabel').textContent = '';
    $('uploadTitle').value = ''; $('uploadTool').value = ''; $('uploadTags').value = '';
    $('uploadNotes').value = ''; $('uploadSourceUrl').value = '';
    $('uploadStatus').value = 'draft'; $('uploadError').textContent = '';
    $('uploadProgressWrap').hidden = true; $('uploadProgress').style.width = '0';
    // Default: apna section (logged-in member), warna selected member.
    fillMemberSelect($('uploadMember'), (state.me && state.me.id) || state.selectedMemberId);
    fillUploadFolders();
    openModal('uploadModal');
  }
  function chooseUploadFile(file) {
    if (!file) return;
    state.uploadFile = file;
    $('chosenFileLabel').textContent = file.name + ' · ' + fmtSize(file.size);
    if (!$('uploadTitle').value.trim()) {
      $('uploadTitle').value = window.HubGitHub.prettyTitle(file.name);
    }
    if (!$('uploadTool').value.trim() && /\.html?$/i.test(file.name)) $('uploadTool').value = 'HTML';
  }
  async function submitUpload() {
    const title = $('uploadTitle').value.trim();
    if (!state.uploadFile) { $('uploadError').textContent = 'Pehle file choose karo.'; return; }
    if (!title) { $('uploadError').textContent = 'Title likho.'; return; }
    const meta = {
      memberId: $('uploadMember').value, folderId: $('uploadFolder').value,
      title, tool: $('uploadTool').value.trim(), status: $('uploadStatus').value,
      tags: $('uploadTags').value.trim(), notes: $('uploadNotes').value.trim(),
      sourceUrl: $('uploadSourceUrl').value.trim(),
    };
    const btn = $('uploadSubmitBtn');
    btn.disabled = true; $('uploadError').textContent = '';
    try {
      if (state.demo) {
        state.files.unshift({
          id: 'demo-file-' + Date.now(), memberId: meta.memberId, folderId: meta.folderId || null,
          title, fileName: state.uploadFile.name, mimeType: state.uploadFile.type || '',
          sizeBytes: state.uploadFile.size, tool: meta.tool, status: meta.status,
          tags: meta.tags.split(',').map((t) => t.trim()).filter(Boolean),
          notes: meta.notes, sourceUrl: meta.sourceUrl, pinned: false, version: 1,
          syncStatus: 'pending', githubPath: '', commentCount: 0,
          createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
        });
        demoToast();
      } else {
        if (state.uploadFile.size > window.HubGitHub.WARN_FILE_BYTES &&
            !confirm('File ' + fmtSize(state.uploadFile.size) + ' hai. GitHub par bari file slow hogi aur limit ~100 MB hai. Phir bhi upload karun?')) {
          btn.disabled = false; return;
        }
        $('uploadProgressWrap').hidden = false;
        $('uploadProgress').style.width = '40%';
        const folder = folderById(meta.folderId);
        const bytes = new Uint8Array(await state.uploadFile.arrayBuffer());
        await gh.uploadFile({
          memberId: meta.memberId, folderId: meta.folderId || null,
          folderName: folder ? folder.name : '',
          fileName: state.uploadFile.name, bytes, mimeType: state.uploadFile.type || '',
          title, tool: meta.tool, status: meta.status,
          tags: meta.tags.split(',').map((t) => t.trim()).filter(Boolean),
          notes: meta.notes, sourceUrl: meta.sourceUrl,
          uploader: state.me && state.me.id,
        });
        $('uploadProgress').style.width = '100%';
        await loadBootstrap();
        toast('Upload ho gaya GitHub par: ' + title);
      }
      closeModal('uploadModal'); renderAll();
    } catch (e) {
      $('uploadError').textContent = 'Upload fail: ' + e.message;
    } finally { btn.disabled = false; }
  }

  // ---------- preview ----------
  function closePreview() {
    $('previewPane').hidden = true;
    document.querySelector('.layout').classList.remove('has-preview');
    state.currentFile = null;
    if (state.previewBlobUrl) { URL.revokeObjectURL(state.previewBlobUrl); state.previewBlobUrl = null; }
  }
  async function openPreview(id) {
    $('previewPane').hidden = false;
    document.querySelector('.layout').classList.add('has-preview');
    $('previewError').textContent = '';
    $('previewContent').innerHTML = '<div class="preview-fallback">Load ho raha hai…</div>';
    try {
      if (state.demo) {
        state.currentFile = state.files.find((f) => f.id === id);
        state.comments = (window.HubDemo.comments[id] || []).slice();
        state.versions = [{ version: state.currentFile.version, createdAt: state.currentFile.updatedAt }];
      } else {
        state.currentFile = state.files.find((f) => f.id === id);
        if (!state.currentFile) throw new Error('File list mein nahi mili — Refresh karo.');
        state.comments = (state.currentFile.comments || []).slice();
        state.versions = [{ version: state.currentFile.version || 1, createdAt: state.currentFile.updatedAt }];
      }
      renderPreviewMeta(); renderComments();
      await renderPreviewContent();
      if (window.innerWidth <= 1000) $('previewPane').scrollIntoView({ behavior: 'smooth' });
    } catch (e) {
      $('previewError').textContent = e.message;
      $('previewContent').innerHTML = '';
    }
  }
  function renderPreviewMeta() {
    const f = state.currentFile; if (!f) return;
    const owner = memberById(f.memberId); const folder = folderById(f.folderId);
    $('previewTitle').textContent = f.title || f.fileName;
    $('previewMeta').textContent = [
      f.fileName, owner && owner.name, folder && ('📁 ' + folder.name),
      'v' + (f.version || 1), fmtSize(f.sizeBytes),
      SYNC_LABELS[f.syncStatus] || f.syncStatus, f.githubPath,
    ].filter(Boolean).join(' · ');
    $('previewStatus').value = f.status || 'draft';
    $('pinBtn').textContent = f.pinned ? '📌 Unpin karo' : 'Pin karo';
    $('sourceLinkBtn').hidden = !f.sourceUrl;
    $('editTitle').value = f.title || ''; $('editTool').value = f.tool || '';
    $('editTags').value = tagsOf(f).join(', '); $('editNotes').value = f.notes || '';
    $('editSourceUrl').value = f.sourceUrl || '';
    $('versionInfo').textContent = state.versions.length
      ? 'Versions: ' + state.versions.map((v) => 'v' + (v.version || '?')).join(', ')
      : '';
  }
  async function contentBlob() {
    const f = state.currentFile;
    if (state.demo) {
      const body = window.HubDemo.previewBodies[f.id] ||
        ('Demo file: ' + f.title + '\nAsal content GitHub repo se aayega.\n');
      return new Blob([body], { type: f.mimeType || 'text/plain' });
    }
    const bytes = await gh.getRawBytes(f.githubPath);
    return new Blob([bytes], { type: f.mimeType || 'application/octet-stream' });
  }
  async function renderPreviewContent() {
    const f = state.currentFile; const box = $('previewContent');
    if (state.previewBlobUrl) { URL.revokeObjectURL(state.previewBlobUrl); state.previewBlobUrl = null; }
    const kind = fileKind(f);
    try {
      if (kind === 'HTML') {
        box.innerHTML = '';
        const frame = document.createElement('iframe');
        frame.title = 'HTML preview: ' + (f.title || f.fileName);
        frame.setAttribute('sandbox', 'allow-scripts');
        let text = await (await contentBlob()).text();
        if (!state.demo && f.githubPath) {
          const base = 'https://cdn.jsdelivr.net/gh/officialhivemind47-creator/design-team-hub-data@main/' +
            f.githubPath.split('/').slice(0, -1).map(encodeURIComponent).join('/') + '/';
          text = text.replace(/<head([^>]*)>/i, '<head$1><base href="' + base + '">');
        }
        frame.srcdoc = inlineDataImages(text);
        box.appendChild(frame);
      } else if (kind === 'IMAGE' && !state.demo) {
        state.previewBlobUrl = URL.createObjectURL(await contentBlob());
        box.innerHTML = '<img alt="' + esc(f.title || f.fileName) + '" src="' + state.previewBlobUrl + '">';
      } else if (kind === 'PDF' && !state.demo) {
        state.previewBlobUrl = URL.createObjectURL(await contentBlob());
        box.innerHTML = '<iframe title="PDF preview" src="' + state.previewBlobUrl + '"></iframe>';
      } else if (['MD', 'TXT', 'JSON'].includes(kind) || (f.mimeType || '').startsWith('text/')) {
        const text = await (await contentBlob()).text();
        box.innerHTML = '<pre>' + esc(text.slice(0, 200000)) + '</pre>';
      } else {
        box.innerHTML = '<div class="preview-fallback"><p>Is file ka preview yahan nahi banta' +
          (state.demo ? ' (demo sample)' : '') + '.</p><p>' + esc(f.fileName) + ' · ' +
          esc(f.mimeType || 'unknown type') + ' · ' + esc(fmtSize(f.sizeBytes)) + '</p>' +
          '<button type="button" class="btn primary" id="fallbackDownloadBtn">Download karo</button></div>';
        $('fallbackDownloadBtn').addEventListener('click', downloadCurrent);
      }
    } catch (e) {
      $('previewError').textContent = 'Preview load nahi hua: ' + e.message;
      box.innerHTML = '';
    }
  }
  function renderComments() {
    $('commentsList').innerHTML = state.comments.map((c) =>
      '<li><strong>' + esc(c.authorName || c.author || 'Team') + '</strong>' +
      '<time>' + esc(fmtDate(c.createdAt)) + '</time><p>' + esc(c.body) + '</p></li>'
    ).join('') || '<li class="muted">Abhi koi comment nahi. Pehla feedback tum do!</li>';
  }
  async function patchCurrent(patch, okMsg) {
    const f = state.currentFile; if (!f) return;
    try {
      if (state.demo) { Object.assign(f, patch); demoToast(); }
      else {
        const updated = await gh.updateMetadata(f, (data) => Object.assign(data, patch),
          'hub: update ' + (f.title || f.fileName));
        await loadBootstrap();
        state.currentFile = state.files.find((x) => x.id === f.id) || updated;
        state.comments = (state.currentFile.comments || []).slice();
        toast(okMsg + ' (GitHub commit ho gaya)');
      }
      renderAll(); renderPreviewMeta();
    } catch (e) { $('previewError').textContent = e.message; renderPreviewMeta(); }
  }
  async function downloadCurrent() {
    const f = state.currentFile; if (!f) return;
    try {
      const blob = await contentBlob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = f.fileName || 'download';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      if (state.demo) toast('Demo download: sample content hai, asal file nahi.');
    } catch (e) { $('previewError').textContent = 'Download fail: ' + e.message; }
  }
  async function deleteCurrent() {
    const f = state.currentFile; if (!f) return;
    if (!confirm('File "' + (f.title || f.fileName) + '" delete kar dun? Ye wapas nahi aayegi.')) return;
    try {
      if (state.demo) {
        state.files = state.files.filter((x) => x.id !== f.id); demoToast();
      } else {
        await gh.deleteFile(f); await loadBootstrap(); toast('File delete ho gayi (GitHub history mein purani copy rehti hai).');
      }
      closePreview(); renderAll();
    } catch (e) { $('previewError').textContent = e.message; }
  }
  async function uploadNewVersion(file) {
    const f = state.currentFile; if (!f || !file) return;
    try {
      if (state.demo) {
        f.version = (f.version || 1) + 1; f.fileName = file.name;
        f.sizeBytes = file.size; f.updatedAt = new Date().toISOString();
        state.versions.push({ version: f.version, createdAt: f.updatedAt });
        demoToast();
      } else {
        if (file.size > window.HubGitHub.WARN_FILE_BYTES &&
            !confirm('File ' + fmtSize(file.size) + ' hai, GitHub limit ~100 MB hai. Phir bhi upload karun?')) return;
        const bytes = new Uint8Array(await file.arrayBuffer());
        await gh.uploadVersion(f, { bytes, fileName: file.name, mimeType: file.type || '' });
        toast('New version GitHub par upload ho gaya.');
        await loadBootstrap();
      }
      await openPreview(f.id); renderAll();
    } catch (e) { $('previewError').textContent = 'Version upload fail: ' + e.message; }
  }
  async function addComment() {
    const f = state.currentFile; const body = $('commentInput').value.trim();
    if (!f || !body) return;
    try {
      if (state.demo) {
        state.comments.push({ id: 'demo-c-' + Date.now(), authorName: state.me.name, body, createdAt: new Date().toISOString() });
        f.commentCount = (f.commentCount || 0) + 1; demoToast();
      } else {
        const created = await gh.addComment(f, state.me, body);
        state.comments.push(created.comment);
        f.comments = state.comments.slice();
        f.commentCount = state.comments.length;
        toast('Comment GitHub par save ho gaya.');
      }
      $('commentInput').value = '';
      renderComments(); renderFiles();
    } catch (e) { $('previewError').textContent = e.message; }
  }

  // ---------- modals ----------
  function openModal(id) { $(id).hidden = false; }
  function closeModal(id) { $(id).hidden = true; }

  // ---------- wiring ----------
  function wire() {
    setSettings({});

    $('loginGithubBtn').addEventListener('click', async () => {
      readLoginSettings();
      $('loginError').textContent = '';
      $('deviceCodeBox').hidden = true;
      try {
        const device = await gh.startDeviceFlow();
        $('deviceCode').textContent = device.user_code;
        $('deviceCodeBox').hidden = false;
        await openExternal(device.verification_uri || 'https://github.com/login/device');
        toast('Browser mein ye code daal kar GitHub authorize karo.');
        const token = await gh.pollDeviceFlow(device);
        await loginWithToken(token);
      } catch (e) {
        await saveToken(null);
        $('loginError').textContent = 'Login fail: ' + e.message;
      }
    });
    $('tokenPasteBtn').addEventListener('click', async () => {
      readLoginSettings();
      const token = $('tokenPasteInput').value.trim();
      if (!token) { $('loginError').textContent = 'Token paste karo pehle.'; return; }
      try { await loginWithToken(token); }
      catch (e) { await saveToken(null); $('loginError').textContent = 'Login fail: ' + e.message; }
    });
    if ($('guestBtn')) $('guestBtn').addEventListener('click', () => startGuest().catch((e) => showLogin(e.message)));
    $('demoBtn').addEventListener('click', startDemo);
    $('logoutBtn').addEventListener('click', logout);
    $('settingsLogoutBtn').addEventListener('click', logout);

    ['searchInput', 'statusFilter', 'toolFilter', 'sortSelect'].forEach((id) =>
      $(id).addEventListener('input', renderFiles));
    $('memberFilter').addEventListener('change', () => {
      state.selectedMemberId = $('memberFilter').value;
      state.selectedFolderId = '';
      renderMembers(); renderFolders(); renderFiles();
    });
    $('viewToggleBtn').addEventListener('click', () => {
      state.listView = !state.listView;
      $('viewToggleBtn').textContent = state.listView ? 'Grid view' : 'List view';
      renderFiles();
    });
    $('refreshBtn').addEventListener('click', async () => {
      if (state.demo) { toast('Demo mode: refresh par sample data hi rahega.'); return; }
      try { await loadBootstrap(); renderAll(); toast('Refresh ho gaya.'); }
      catch (e) { $('filesError').textContent = e.message; }
    });

    $('syncBtn').addEventListener('click', async () => {
      if (state.demo) { toast('Demo mode: sync nahi hoga — pehle GitHub login karo.'); return; }
      try { await loadBootstrap(); renderAll(); toast('GitHub se fresh data aa gaya.'); }
      catch (e) { toast('Sync fail: ' + e.message); }
    });
    $('importBtn').addEventListener('click', async () => {
      if (state.demo) { toast('Demo mode: import nahi hoga — pehle GitHub login karo.'); return; }
      try {
        const result = await gh.importExisting(state.me);
        await loadBootstrap(); renderAll();
        toast(result.imported
          ? result.imported + ' purani repo files hub mein import ho gayin.'
          : 'Repo ki saari files pehle se hub mein hain.');
      } catch (e) { toast('Import fail: ' + e.message); }
    });

    $('uploadBtn').addEventListener('click', openUpload);
    $('uploadCloseBtn').addEventListener('click', () => closeModal('uploadModal'));
    $('uploadCancelBtn').addEventListener('click', () => closeModal('uploadModal'));
    $('uploadSubmitBtn').addEventListener('click', submitUpload);
    $('uploadMember').addEventListener('change', fillUploadFolders);
    const dz = $('dropZone');
    dz.addEventListener('click', () => $('fileInput').click());
    dz.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') $('fileInput').click(); });
    $('fileInput').addEventListener('change', () => chooseUploadFile($('fileInput').files[0]));
    ['dragenter', 'dragover'].forEach((ev) => dz.addEventListener(ev, (e) => {
      e.preventDefault(); dz.classList.add('drag');
    }));
    ['dragleave', 'drop'].forEach((ev) => dz.addEventListener(ev, (e) => {
      e.preventDefault(); dz.classList.remove('drag');
    }));
    dz.addEventListener('drop', (e) => chooseUploadFile(e.dataTransfer.files[0]));

    $('newFolderBtn').addEventListener('click', () => openFolderModal(null));
    $('folderCancelBtn').addEventListener('click', () => closeModal('folderModal'));
    $('folderSubmitBtn').addEventListener('click', submitFolder);
    $('folderNameInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') submitFolder(); });

    $('previewCloseBtn').addEventListener('click', closePreview);
    $('previewStatus').addEventListener('change', () =>
      patchCurrent({ status: $('previewStatus').value }, 'Status update ho gaya.'));
    $('pinBtn').addEventListener('click', () =>
      patchCurrent({ pinned: !state.currentFile.pinned }, 'Pin update ho gaya.'));
    $('downloadBtn').addEventListener('click', downloadCurrent);
    $('sourceLinkBtn').addEventListener('click', () => {
      if (state.currentFile && state.currentFile.sourceUrl) openExternal(state.currentFile.sourceUrl);
    });
    $('editSaveBtn').addEventListener('click', () => patchCurrent({
      title: $('editTitle').value.trim(), tool: $('editTool').value.trim(),
      tags: $('editTags').value.split(',').map((t) => t.trim()).filter(Boolean),
      notes: $('editNotes').value.trim(), sourceUrl: $('editSourceUrl').value.trim(),
    }, 'Metadata save ho gaya.'));
    $('versionFileInput').addEventListener('change', () => {
      uploadNewVersion($('versionFileInput').files[0]);
      $('versionFileInput').value = '';
    });
    $('deleteFileBtn').addEventListener('click', deleteCurrent);
    $('commentBtn').addEventListener('click', addComment);

    $('settingsBtn').addEventListener('click', () => {
      setSettings({});
      $('settingsStatus').textContent = '';
      openModal('settingsModal');
    });
    $('settingsCloseBtn').addEventListener('click', () => closeModal('settingsModal'));
    $('settingsSaveBtn').addEventListener('click', async () => {
      setSettings({
        owner: $('settingsRepoOwner').value.trim() || window.HubGitHub.DEFAULT_OWNER,
        repo: $('settingsRepoName').value.trim() || window.HubGitHub.DEFAULT_REPO,
        clientId: $('settingsClientId').value.trim(),
      });
      closeModal('settingsModal');
      toast('Settings save ho gayin: ' + state.settings.owner + '/' + state.settings.repo);
      if (!state.demo && state.token) {
        try { await loadBootstrap(); renderAll(); }
        catch (e) { $('filesError').textContent = e.message; }
      }
    });

    document.querySelectorAll('.modal').forEach((modal) => {
      modal.addEventListener('click', (e) => { if (e.target === modal) modal.hidden = true; });
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') document.querySelectorAll('.modal').forEach((m) => { m.hidden = true; });
    });
  }

  // ---------- init ----------
  async function init() {
    wire();
    const saved = await loadToken();
    if (saved) {
      state.token = saved;
      try {
        const verified = await gh.verifyLogin();
        state.me = verified.member;
        await loadBootstrap(); showApp(); return;
      } catch (_) { await saveToken(null); }
    }
    try { await startGuest(); } catch (_) { showLogin(''); }
  }
  document.addEventListener('DOMContentLoaded', init);
})();
