'use strict';
/*
 * Design Team Hub — GitHub-direct client.
 * Koi alag backend/server nahi: private GitHub repo hi storage hai.
 * Har member apne GitHub account se login karta hai (OAuth Device Flow,
 * sirf public client_id chahiye — client secret app mein kabhi nahi),
 * ya fine-grained token paste fallback. Token Electron safeStorage mein.
 *
 * Repo layout:
 *   <Member>/<Folder>/<file>            uploaded file (commit)
 *   <Member>/.hub/<fileId>.json         file metadata + comments
 *   <Member>/.hub/folders/<id>.json     folder marker
 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.HubGitHub = api;
})(typeof window !== 'undefined' ? window : null, function () {
  const MEMBERS = [
    { id: 'enoxentar12-spec', githubUsername: 'enoxentar12-spec', name: 'Abdul Rahman', role: 'admin', title: 'Design Lead', color: '#0e9f6e' },
    { id: 'jis27290-svg', githubUsername: 'jis27290-svg', name: 'Abbas', role: 'member', title: 'Designer', color: '#7c5cff' },
    { id: 'saqiniazi028-creator', githubUsername: 'saqiniazi028-creator', name: 'Saqib', role: 'member', title: 'Designer', color: '#f59e0b' },
    { id: 'officialhivemind47-creator', githubUsername: 'officialhivemind47-creator', name: 'Danyal', role: 'admin', title: 'Designer', color: '#0ea5e9' },
  ];
  // Har file ka naam usi UI ke naam par: femcura-ui-final -> FemCura UI Final
  function prettyTitle(fileName) {
    const known = { femcura:'FemCura', qirat:'Qirat', ui:'UI', ux:'UX', ai:'AI', app:'App', hub:'Hub', api:'API', ios:'iOS', html:'HTML' };
    return String(fileName || '').replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim().split(/\s+/).map(w => known[w.toLowerCase()] || (w.charAt(0).toUpperCase() + w.slice(1))).join(' ');
  }
  const DEFAULT_OWNER = 'officialhivemind47-creator';
  const DEFAULT_REPO = 'design-team-hub-data';
  const MAX_FILE_BYTES = 95 * 1024 * 1024; // Contents API ~100MB hard limit
  const WARN_FILE_BYTES = 25 * 1024 * 1024;
  const STATUSES = ['draft', 'in-review', 'approved', 'delivered'];

  class GitHubError extends Error {
    constructor(message, status) { super(message); this.status = status || 0; }
  }

  const memberByUsername = (u) =>
    MEMBERS.find((m) => m.githubUsername.toLowerCase() === String(u || '').toLowerCase()) || null;
  const memberByName = (n) =>
    MEMBERS.find((m) => m.name.toLowerCase() === String(n || '').toLowerCase()) || null;

  function slugify(s) {
    return String(s || '').toLowerCase().normalize('NFKD')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'item';
  }
  function makeId(prefix) {
    const rand = Math.random().toString(36).slice(2, 8);
    return prefix + '-' + Date.now().toString(36) + '-' + rand;
  }
  function encodePath(path) {
    return String(path).split('/').map(encodeURIComponent).join('/');
  }
  function bytesToBase64(bytes) {
    let binary = '';
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    if (typeof btoa !== 'undefined') return btoa(binary);
    return Buffer.from(bytes).toString('base64');
  }
  function base64ToBytes(b64) {
    const clean = String(b64 || '').replace(/\s/g, '');
    if (typeof atob !== 'undefined') {
      const binary = atob(clean);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
      return bytes;
    }
    return new Uint8Array(Buffer.from(clean, 'base64'));
  }
  function textToBase64(text) {
    return bytesToBase64(new TextEncoder().encode(text));
  }
  function mimeFromName(name) {
    const ext = String(name || '').toLowerCase().split('.').pop();
    return {
      html: 'text/html', htm: 'text/html', png: 'image/png', jpg: 'image/jpeg',
      jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
      pdf: 'application/pdf', md: 'text/markdown', txt: 'text/plain',
      json: 'application/json', css: 'text/css', js: 'text/javascript',
    }[ext] || 'application/octet-stream';
  }

  function createClient(opts) {
    const o = opts || {};
    const fetchFn = o.fetchFn || ((...a) => fetch(...a));
    const getToken = o.getToken || (() => null);
    const getSettings = o.getSettings || (() => ({}));
    const sleep = o.sleep || ((ms) => new Promise((r) => setTimeout(r, ms)));

    function settings() {
      const s = getSettings() || {};
      return {
        owner: String(s.owner || DEFAULT_OWNER).trim(),
        repo: String(s.repo || DEFAULT_REPO).trim(),
        clientId: String(s.clientId || '').trim(),
        branch: String(s.branch || 'main').trim(),
      };
    }
    function repoPath() { const s = settings(); return s.owner + '/' + s.repo; }

    async function gh(path, options) {
      const opts2 = options || {};
      const headers = Object.assign({
        Accept: opts2.raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      }, opts2.headers || {});
      const token = getToken();
      if (token) headers.Authorization = 'Bearer ' + token;
      let res;
      try {
        res = await fetchFn('https://api.github.com' + path, {
          method: opts2.method || 'GET', headers,
          body: opts2.json ? JSON.stringify(opts2.json) : undefined,
        });
      } catch (e) {
        throw new GitHubError('GitHub se connect nahi ho raha — internet check karo. (' + e.message + ')', 0);
      }
      if (res.status === 404 && opts2.allow404) return null;
      if (!res.ok) {
        let msg = 'GitHub request fail (HTTP ' + res.status + ')';
        try {
          const body = await res.clone().json();
          if (body && body.message) msg = body.message;
        } catch (_) { /* keep default */ }
        if (res.status === 401) msg = 'GitHub login expire/ghalat hai — dobara login karo.';
        if (res.status === 403 && /rate limit/i.test(msg)) msg = 'GitHub rate limit lag gaya hai — kuch dair baad try karo.';
        if (res.status === 404) msg = 'Repo/file nahi mila ya access nahi hai: ' + repoPath() +
          ' — collaborator invite accept kiya hai?';
        if (res.status === 409) msg = 'Conflict: file isi doran kisi aur ne change kar di.';
        if (res.status === 422) msg = 'GitHub ne request reject ki: ' + msg;
        throw new GitHubError(msg, res.status);
      }
      if (res.status === 204) return null;
      if (opts2.raw) return res;
      return res.json();
    }

    // ---------- auth ----------
    async function verifyLogin() {
      const user = await gh('/user');
      const member = memberByUsername(user && user.login);
      if (!member) {
        throw new GitHubError('Ye GitHub account (' + (user && user.login) +
          ') team allowlist mein nahi hai. Sirf Abdul Rahman, Abbas, Saqib aur Danyal login kar sakte hain.', 403);
      }
      const repo = await gh('/repos/' + repoPath());
      const perms = (repo && repo.permissions) || {};
      if (!perms.push && !perms.admin && !perms.maintain) {
        throw new GitHubError('Repo ' + repoPath() + ' par write access nahi hai — ' +
          'Danyal se collaborator invite accept karo, phir dobara login karo.', 403);
      }
      return { member, githubLogin: user.login, repo };
    }

    async function authPost(url, body) {
      const bridge = (typeof window !== 'undefined' && window.hubBridge) || null;
      if (bridge && bridge.githubAuthPost) {
        const r = await bridge.githubAuthPost(url, body);
        return { ok: r.ok, status: r.status, json: async () => r.json || {} };
      }
      return fetchFn(url, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    }

    async function startDeviceFlow() {
      const { clientId } = settings();
      if (!clientId) {
        throw new GitHubError('OAuth Client ID settings mein nahi hai. Danyal/Abdul Rahman ' +
          'GitHub OAuth App bana kar (Device Flow on) Client ID yahan daalein — SETUP.md dekho.', 0);
      }
      let res;
      try {
        res = await authPost('https://github.com/login/device/code', { client_id: clientId, scope: 'repo' });
      } catch (e) {
        throw new GitHubError('GitHub device login start nahi hua: ' + e.message, 0);
      }
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.device_code) {
        throw new GitHubError('Device flow fail: ' + (body.error_description || body.error ||
          ('HTTP ' + res.status)) + ' — OAuth App mein Device Flow enable hai?', res.status);
      }
      return body; // {device_code, user_code, verification_uri, expires_in, interval}
    }

    async function pollDeviceFlow(device, onWaiting) {
      const { clientId } = settings();
      let interval = Math.max(5, device.interval || 5);
      const deadline = Date.now() + (device.expires_in || 900) * 1000;
      while (Date.now() < deadline) {
        await sleep(interval * 1000);
        let res;
        try {
          res = await authPost('https://github.com/login/oauth/access_token', {
            client_id: clientId, device_code: device.device_code,
            grant_type: 'urn:ietf:params:oauth:grant-type:device_code',
          });
        } catch (e) {
          throw new GitHubError('GitHub login poll fail: ' + e.message, 0);
        }
        const body = await res.json().catch(() => ({}));
        if (body.access_token) return body.access_token;
        if (body.error === 'authorization_pending') { if (onWaiting) onWaiting(); continue; }
        if (body.error === 'slow_down') { interval += 5; continue; }
        if (body.error === 'expired_token') throw new GitHubError('Login code expire ho gaya — dobara try karo.', 0);
        if (body.error === 'access_denied') throw new GitHubError('GitHub par login cancel/deny ho gaya.', 0);
        throw new GitHubError('GitHub login fail: ' + (body.error_description || body.error || res.status), res.status);
      }
      throw new GitHubError('Login code expire ho gaya — dobara try karo.', 0);
    }

    // ---------- repo contents ----------
    function contentsUrl(path) {
      return '/repos/' + repoPath() + '/contents/' + encodePath(path);
    }
    async function getContentMeta(path) {
      return gh(contentsUrl(path) + '?ref=' + encodeURIComponent(settings().branch),
        { allow404: true });
    }
    async function getRawBytes(path) {
      if (!settings().token) {
        const s = settings();
        const enc = path.split('/').map(encodeURIComponent).join('/');
        let r = await fetchFn('https://cdn.jsdelivr.net/gh/' + s.owner + '/' + s.repo + '@' + s.branch + '/' + enc);
        if (!r.ok) r = await fetchFn('https://raw.githubusercontent.com/' + s.owner + '/' + s.repo + '/' + s.branch + '/' + enc);
        if (!r.ok) throw new GitHubError('File load nahi hui.', r.status);
        return new Uint8Array(await r.arrayBuffer());
      }
      const res = await gh(contentsUrl(path) + '?ref=' + encodeURIComponent(settings().branch),
        { raw: true });
      const buf = await res.arrayBuffer();
      return new Uint8Array(buf);
    }
    async function getJsonFile(path) {
      const meta = await getContentMeta(path);
      if (!meta) return null;
      let text;
      if (meta.content) text = new TextDecoder().decode(base64ToBytes(meta.content));
      else text = new TextDecoder().decode(await getRawBytes(path));
      return { data: JSON.parse(text), sha: meta.sha, path };
    }
    async function putFile(path, base64Content, message, sha) {
      const body = { message, content: base64Content, branch: settings().branch };
      if (sha) body.sha = sha;
      return gh(contentsUrl(path), { method: 'PUT', json: body });
    }
    async function putJson(path, data, message, sha) {
      return putFile(path, textToBase64(JSON.stringify(data, null, 2) + '\n'), message, sha);
    }
    async function deletePath(path, message) {
      const meta = await getContentMeta(path);
      if (!meta) return null;
      return gh(contentsUrl(path), {
        method: 'DELETE',
        json: { message, sha: meta.sha, branch: settings().branch },
      });
    }
    async function guestTree() {
      // Pehle GitHub API (fresh, bari files bhi), rate limit par jsDelivr.
      const s = settings();
      try {
        const r = await fetchFn('https://api.github.com/repos/' + s.owner + '/' + s.repo +
          '/git/trees/' + encodeURIComponent(s.branch) + '?recursive=1');
        if (r.ok) {
          const j = await r.json();
          return (j.tree || []).filter((t) => t.type === 'blob');
        }
      } catch (_) { /* jsDelivr fallback */ }
      const r = await fetchFn('https://data.jsdelivr.com/v1/packages/gh/' + s.owner + '/' + s.repo + '@' + s.branch + '?structure=flat');
      if (!r.ok) throw new GitHubError('Files load nahi hui — kuch dair baad try karo.', r.status);
      const j = await r.json();
      return (j.files || []).map((f) => ({ path: String(f.name || '').replace(/^\//, ''), size: f.size || 0, type: 'blob' }));
    }
    async function guestJson(path) {
      const s = settings();
      const r = await fetchFn('https://cdn.jsdelivr.net/gh/' + s.owner + '/' + s.repo + '@' + s.branch + '/' + path.split('/').map(encodeURIComponent).join('/'));
      if (!r.ok) return null;
      return { data: await r.json(), sha: null, path };
    }
    async function getTree() {
      const s = settings();
      const tree = await gh('/repos/' + repoPath() + '/git/trees/' +
        encodeURIComponent(s.branch) + '?recursive=1');
      return (tree && tree.tree || []).filter((t) => t.type === 'blob');
    }

    // ---------- data model ----------
    function metaPath(member, fileId) { return member.name + '/.hub/' + fileId + '.json'; }
    function folderMarkerPath(member, folderId) {
      return member.name + '/.hub/folders/' + folderId + '.json';
    }
    function normalizeFile(meta, sizeBytes) {
      const member = memberByUsername(meta.memberId) || memberByName(meta.memberName);
      return {
        id: meta.id,
        memberId: member ? member.id : meta.memberId,
        folderId: meta.folderId || null,
        title: meta.title || meta.fileName,
        fileName: meta.fileName,
        mimeType: meta.mimeType || mimeFromName(meta.fileName),
        sizeBytes: sizeBytes != null ? sizeBytes : (meta.sizeBytes || 0),
        tool: meta.tool || '', status: STATUSES.includes(meta.status) ? meta.status : 'draft',
        tags: Array.isArray(meta.tags) ? meta.tags : [],
        notes: meta.notes || '', sourceUrl: meta.sourceUrl || '',
        pinned: !!meta.pinned, version: meta.version || 1,
        githubPath: meta.githubPath, commentCount: (meta.comments || []).length,
        comments: meta.comments || [], uploader: meta.uploader || '',
        syncStatus: 'synced',
        createdAt: meta.createdAt, updatedAt: meta.updatedAt,
        _metaPath: meta._metaPath,
      };
    }

    // Repo file jiska .hub metadata abhi nahi bana (purani/manual upload):
    // deterministic id taake har PC par Sync mein wahi file ek hi dafa dikhe,
    // aur pehli edit/comment par metadata isi id se ban jaye.
    function repoFileId(path) {
      let h = 5381;
      for (let i = 0; i < path.length; i++) h = ((h << 5) + h + path.charCodeAt(i)) >>> 0;
      return 'file-repo-' + h.toString(36) + '-' + slugify(path.split('/').pop());
    }
    function repoFileMeta(blob, me) {
      const parts = blob.path.split('/');
      let member = memberByName(parts[0]);
      let folderName = '';
      if (member && parts.length >= 3) folderName = parts[1];
      if (!member) member = memberByUsername('enoxentar12-spec'); // root files Abdul Rahman ke
      const fileName = parts[parts.length - 1];
      const now = new Date().toISOString();
      return {
        id: repoFileId(blob.path), memberId: member.id, memberName: member.name,
        folderId: folderName ? 'folder-' + slugify(member.name) + '-' + slugify(folderName) : null,
        folderName, title: prettyTitle(fileName),
        fileName, mimeType: mimeFromName(fileName), sizeBytes: blob.size || 0,
        tool: /\.html?$/i.test(fileName) ? 'HTML' : '', status: 'draft',
        tags: ['imported'], notes: 'GitHub repo se sync hui file.', sourceUrl: '',
        pinned: false, version: 1, githubPath: blob.path, comments: [],
        uploader: me ? me.id : member.id, createdAt: now, updatedAt: now,
        _metaPath: metaPath(member, repoFileId(blob.path)),
      };
    }

    async function bootstrap(me) {
      const guest = !settings().token && me && me.id === 'guest';
      const blobs = guest ? await guestTree() : await getTree();
      const byPath = new Map(blobs.map((b) => [b.path, b]));
      const files = [];
      const folders = [];
      const folderKeys = new Set();
      const knownPaths = new Set();
      for (const blob of blobs) {
        const parts = blob.path.split('/');
        const member = memberByName(parts[0]);
        if (!member || parts[1] !== '.hub') continue;
        if (parts[2] === 'folders' && blob.path.endsWith('.json')) {
          try {
            const { data } = guest ? await guestJson(blob.path) : await getJsonFile(blob.path);
            if (!folders.some((f) => f.id === data.id)) {
              folders.push({ id: data.id, memberId: member.id, name: data.name });
            }
            folderKeys.add(member.id + '/' + data.name);
          } catch (_) { /* kharab marker ignore */ }
        } else if (parts.length === 3 && blob.path.endsWith('.json')) {
          try {
            const { data } = guest ? await guestJson(blob.path) : await getJsonFile(blob.path);
            data._metaPath = blob.path;
            if (data.githubPath) knownPaths.add(data.githubPath);
            const contentBlob = byPath.get(data.githubPath);
            files.push(normalizeFile(data, contentBlob ? contentBlob.size : data.sizeBytes));
            // Folder path se bhi derive karo agar marker na ho.
            const fp = String(data.githubPath || '').split('/');
            if (fp.length >= 3 && fp[1] !== '.hub' && data.folderId) {
              const key = member.id + '/' + fp[1];
              if (!folderKeys.has(key) && !folders.some((f) => f.id === data.folderId)) {
                folders.push({ id: data.folderId, memberId: member.id, name: fp[1] });
                folderKeys.add(key);
              }
            }
          } catch (_) { /* kharab metadata ignore, file import se wapas aa sakti hai */ }
        }
      }
      // Auto-sync: repo ki har asal file Sync par dikhe, chahe uska .hub
      // metadata bana ho ya na ho. Manual "import" dabana lazmi nahi.
      const skipRepoFile = /(^|\/)(\.gitkeep|README\.md|hub\.json)$/i; const appCodeFile = /^(index\.html|app\.js|github\.js|demo\.js|styles\.css)$/i; const uiFileOnly = /\.(html?|png|jpe?g|webp|gif|svg|pdf|fig|sketch|xd|psd|ai)$/i; // idhar sirf UIs nazar ayen
      for (const blob of blobs) {
        if (blob.path.includes('/.hub/') || knownPaths.has(blob.path) ||
            skipRepoFile.test(blob.path) || appCodeFile.test(blob.path) || !uiFileOnly.test(blob.path)) continue;
        const meta = repoFileMeta(blob, me);
        files.push(normalizeFile(meta, blob.size));
        if (meta.folderId && meta.folderName) {
          const member = memberByUsername(meta.memberId);
          const key = meta.memberId + '/' + meta.folderName;
          if (member && !folderKeys.has(key) &&
              !folders.some((f) => f.id === meta.folderId)) {
            folders.push({ id: meta.folderId, memberId: meta.memberId, name: meta.folderName });
            folderKeys.add(key);
          }
        }
      }
      let activity = [];
      if (!guest) try {
        const commits = await gh('/repos/' + repoPath() + '/commits?per_page=15&sha=' +
          encodeURIComponent(settings().branch));
        activity = (commits || []).map((c) => {
          const login = c.author && c.author.login;
          const member = memberByUsername(login);
          return {
            id: c.sha,
            actorName: member ? member.name : (login || (c.commit.author && c.commit.author.name) || 'GitHub'),
            action: '', detail: String((c.commit && c.commit.message) || '').split('\n')[0],
            createdAt: c.commit && c.commit.author && c.commit.author.date,
          };
        });
      } catch (_) { activity = []; }
      files.sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt));
      return { me, members: MEMBERS, folders, files, activity, repoFiles: blobs };
    }

    async function createFolder(memberId, name) {
      const member = memberByUsername(memberId);
      if (!member) throw new GitHubError('Member nahi mila: ' + memberId, 0);
      const clean = String(name || '').trim().replace(/[\\/:*?"<>|]/g, '-');
      if (!clean) throw new GitHubError('Folder ka naam likho.', 0);
      const id = 'folder-' + slugify(member.name) + '-' + slugify(clean);
      const marker = { id, memberId: member.id, name: clean, createdAt: new Date().toISOString() };
      const existing = await getContentMeta(folderMarkerPath(member, id));
      await putJson(folderMarkerPath(member, id), marker,
        'hub: folder "' + clean + '" (' + member.name + ')', existing && existing.sha);
      return { id, memberId: member.id, name: clean };
    }

    async function updateMetadata(file, mutator, message) {
      // Latest sha ke saath likho; 409 par ek dafa fresh parh kar retry.
      let lastErr = null;
      for (let attempt = 0; attempt < 2; attempt++) {
        const current = await getJsonFile(file._metaPath);
        // Auto-sync wali repo file ka metadata pehli edit/comment par banta hai.
        const base = current ? current.data : {
          id: file.id, memberId: file.memberId,
          memberName: (memberByUsername(file.memberId) || {}).name || '',
          folderId: file.folderId || null, folderName: '',
          title: file.title, fileName: file.fileName, mimeType: file.mimeType,
          sizeBytes: file.sizeBytes || 0, tool: file.tool || '',
          status: file.status || 'draft', tags: file.tags || [],
          notes: file.notes || '', sourceUrl: file.sourceUrl || '',
          pinned: !!file.pinned, version: file.version || 1,
          githubPath: file.githubPath, comments: file.comments || [],
          uploader: file.uploader || file.memberId,
          createdAt: file.createdAt || new Date().toISOString(),
        };
        const data = mutator(Object.assign({}, base)) || base;
        data.updatedAt = new Date().toISOString();
        try {
          await putJson(file._metaPath, data, message, current && current.sha);
          data._metaPath = file._metaPath;
          return normalizeFile(data, file.sizeBytes);
        } catch (e) {
          lastErr = e;
          if (e.status !== 409 || attempt === 1) throw e;
        }
      }
      throw lastErr;
    }

    async function uploadFile(args) {
      // args: {memberId, folderName, folderId, fileName, bytes(Uint8Array), mimeType,
      //        title, tool, status, tags[], notes, sourceUrl, uploader}
      const member = memberByUsername(args.memberId);
      if (!member) throw new GitHubError('Member nahi mila: ' + args.memberId, 0);
      if (!args.bytes || !args.bytes.length) throw new GitHubError('File khaali hai.', 0);
      if (args.bytes.length > MAX_FILE_BYTES) {
        throw new GitHubError('File bohat bari hai (' + Math.round(args.bytes.length / 1048576) +
          ' MB). GitHub Contents API ki limit ~100 MB hai — file choti/compress karke upload karo.', 0);
      }
      const safeName = String(args.fileName || 'file').replace(/[\\/:*?"<>|]/g, '-');
      const folderPart = args.folderName ? String(args.folderName).replace(/[\\/:*?"<>|]/g, '-') + '/' : '';
      const githubPath = member.name + '/' + folderPart + safeName;
      const existing = await getContentMeta(githubPath);
      await putFile(githubPath, bytesToBase64(args.bytes),
        'hub: upload ' + githubPath + (existing ? ' (new version)' : ''),
        existing && existing.sha);
      const now = new Date().toISOString();
      const meta = {
        id: makeId('file'), memberId: member.id, memberName: member.name,
        folderId: args.folderId || null, folderName: args.folderName || '',
        title: args.title || safeName, fileName: safeName,
        mimeType: args.mimeType || mimeFromName(safeName),
        sizeBytes: args.bytes.length, tool: args.tool || '',
        status: STATUSES.includes(args.status) ? args.status : 'draft',
        tags: args.tags || [], notes: args.notes || '', sourceUrl: args.sourceUrl || '',
        pinned: false, version: 1, githubPath, comments: [],
        uploader: args.uploader || member.id, createdAt: now, updatedAt: now,
      };
      const mp = metaPath(member, meta.id);
      await putJson(mp, meta, 'hub: metadata ' + meta.title);
      meta._metaPath = mp;
      return normalizeFile(meta, args.bytes.length);
    }

    async function uploadVersion(file, args) {
      // args: {bytes, fileName, mimeType}
      if (!args.bytes || !args.bytes.length) throw new GitHubError('File khaali hai.', 0);
      if (args.bytes.length > MAX_FILE_BYTES) {
        throw new GitHubError('File bohat bari hai — GitHub limit ~100 MB hai.', 0);
      }
      const existing = await getContentMeta(file.githubPath);
      await putFile(file.githubPath, bytesToBase64(args.bytes),
        'hub: new version ' + file.githubPath, existing && existing.sha);
      return updateMetadata(file, (data) => {
        data.version = (data.version || 1) + 1;
        data.sizeBytes = args.bytes.length;
        if (args.mimeType) data.mimeType = args.mimeType;
        return data;
      }, 'hub: version bump ' + (file.title || file.fileName));
    }

    async function importExisting(me) {
      const guest = false;
      const blobs = await getTree();
      const knownPaths = new Set();
      for (const blob of blobs) {
        const parts = blob.path.split('/');
        if (parts[1] === '.hub' && parts.length === 3 && blob.path.endsWith('.json')) {
          try {
            const { data } = guest ? await guestJson(blob.path) : await getJsonFile(blob.path);
            if (data.githubPath) knownPaths.add(data.githubPath);
          } catch (_) { /* ignore */ }
        }
      }
      const skip = /(^|\/)(\.gitkeep|README\.md|hub\.json)$/i; const uiOnly = /\.(html?|png|jpe?g|webp|gif|svg|pdf|fig|sketch|xd|psd|ai)$/i; const appCode = /^(index\.html|app\.js|github\.js|demo\.js|styles\.css)$/i;
      let imported = 0;
      for (const blob of blobs) {
        if (blob.path.includes('/.hub/') || knownPaths.has(blob.path) || skip.test(blob.path) || appCode.test(blob.path) || !uiOnly.test(blob.path)) continue;
        const parts = blob.path.split('/');
        let member = memberByName(parts[0]);
        let folderName = '';
        if (member && parts.length >= 3) folderName = parts[1];
        if (!member) member = memberByUsername('enoxentar12-spec'); // root files Abdul Rahman ke
        const fileName = parts[parts.length - 1];
        const now = new Date().toISOString();
        const meta = {
          id: makeId('file'), memberId: member.id, memberName: member.name,
          folderId: folderName ? 'folder-' + slugify(member.name) + '-' + slugify(folderName) : null,
          folderName, title: prettyTitle(fileName),
          fileName, mimeType: mimeFromName(fileName), sizeBytes: blob.size || 0,
          tool: /\.html?$/i.test(fileName) ? 'HTML' : '', status: 'draft',
          tags: ['imported'], notes: 'GitHub repo se import hui file.', sourceUrl: '',
          pinned: false, version: 1, githubPath: blob.path, comments: [],
          uploader: me ? me.id : member.id, createdAt: now, updatedAt: now,
        };
        await putJson(metaPath(member, meta.id), meta, 'hub: import metadata ' + blob.path);
        imported++;
      }
      return { imported };
    }

    return {
      MEMBERS, prettyTitle, DEFAULT_OWNER, DEFAULT_REPO, MAX_FILE_BYTES, WARN_FILE_BYTES,
      settings, repoPath, verifyLogin, startDeviceFlow, pollDeviceFlow,
      bootstrap, createFolder, updateMetadata, uploadFile, uploadVersion,
      importExisting, getRawBytes, deletePath, getTree,
      async renameFolder(folder, newName, filesInFolder) {
        const member = memberByUsername(folder.memberId);
        const clean = String(newName || '').trim().replace(/[\\/:*?"<>|]/g, '-');
        if (!member || !clean) throw new GitHubError('Folder naam theek likho.', 0);
        const markerPath = folderMarkerPath(member, folder.id);
        const existing = await getContentMeta(markerPath);
        await putJson(markerPath,
          { id: folder.id, memberId: member.id, name: clean, createdAt: new Date().toISOString() },
          'hub: folder rename "' + folder.name + '" -> "' + clean + '"', existing && existing.sha);
        for (const f of filesInFolder || []) {
          await updateMetadata(f, (d) => { d.folderName = clean; return d; },
            'hub: folder rename metadata ' + (f.title || f.fileName));
        }
        return { id: folder.id, memberId: member.id, name: clean };
      },
      async deleteFolder(folder, filesInFolder) {
        const member = memberByUsername(folder.memberId);
        if (!member) throw new GitHubError('Member nahi mila.', 0);
        for (const f of filesInFolder || []) {
          await updateMetadata(f, (d) => { d.folderId = null; d.folderName = ''; return d; },
            'hub: folder hata diya ' + (f.title || f.fileName));
        }
        await deletePath(folderMarkerPath(member, folder.id),
          'hub: folder delete "' + folder.name + '"');
      },
      async deleteFile(file) {
        await deletePath(file.githubPath, 'hub: file delete ' + file.githubPath);
        await deletePath(file._metaPath, 'hub: metadata delete ' + (file.title || file.fileName));
      },
      async addComment(file, author, body) {
        const comment = {
          id: makeId('comment'), authorId: author.id, authorName: author.name,
          body: String(body || '').trim(), createdAt: new Date().toISOString(),
        };
        if (!comment.body) throw new GitHubError('Comment khaali hai.', 0);
        const updated = await updateMetadata(file, (data) => {
          data.comments = (data.comments || []).concat([comment]);
          return data;
        }, 'hub: comment on ' + (file.title || file.fileName));
        return { comment, file: updated };
      },
    };
  }

  return {
    MEMBERS, prettyTitle, DEFAULT_OWNER, DEFAULT_REPO, MAX_FILE_BYTES, WARN_FILE_BYTES, STATUSES,
    GitHubError, createClient, memberByUsername, memberByName, slugify,
    bytesToBase64, base64ToBytes, mimeFromName, encodePath,
  };
});
