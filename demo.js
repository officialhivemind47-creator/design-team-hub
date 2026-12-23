'use strict';
/*
 * DEMO / OFFLINE SAMPLE DATA — sirf UI review ke liye.
 * Ye asal team data nahi hai, aur demo mode mein kuch bhi save nahi hota.
 */
(function () {
  const now = Date.now();
  const day = 24 * 60 * 60 * 1000;
  const iso = (daysAgo) => new Date(now - daysAgo * day).toISOString();

  const members = [
    { id: 'm-abdul', githubUsername: 'enoxentar12-spec', name: 'Abdul Rahman', role: 'admin', title: 'Design Lead', color: '#0e9f6e' },
    { id: 'm-abbas', githubUsername: 'jis27290-svg', name: 'Abbas', role: 'member', title: 'Designer', color: '#7c5cff' },
    { id: 'm-saqib', githubUsername: 'saqiniazi028-creator', name: 'Saqib', role: 'member', title: 'Designer', color: '#f59e0b' },
    { id: 'm-danyal', githubUsername: 'officialhivemind47-creator', name: 'Danyal', role: 'member', title: 'Designer / Repo owner', color: '#0ea5e9' },
  ];

  const folders = [
    { id: 'f-abdul-ui', memberId: 'm-abdul', name: 'UI Designs' },
    { id: 'f-abdul-brand', memberId: 'm-abdul', name: 'Brand & Icons' },
    { id: 'f-abbas-ui', memberId: 'm-abbas', name: 'UI Designs' },
    { id: 'f-saqib-social', memberId: 'm-saqib', name: 'Social Posts' },
    { id: 'f-danyal-web', memberId: 'm-danyal', name: 'Web Screens' },
  ];

  const files = [
    {
      id: 'file-period-tracker', memberId: 'm-abdul', folderId: 'f-abdul-ui',
      title: 'Period Tracker UI — Final', fileName: 'femcura-ui-final.html',
      mimeType: 'text/html', sizeBytes: 184320, tool: 'HTML', status: 'approved',
      tags: ['ui', 'period tracker', 'html', 'final'],
      notes: 'HTML draft — final board, saari screens ek saath. (Demo sample)',
      sourceUrl: '', pinned: true, version: 3, syncStatus: 'synced',
      githubPath: 'femcura-ui-final.html', commentCount: 2,
      createdAt: iso(6), updatedAt: iso(1),
    },
    {
      id: 'file-qirat', memberId: 'm-abdul', folderId: 'f-abdul-ui',
      title: 'Qirat App UI — HTML Board', fileName: 'qirat-app.html',
      mimeType: 'text/html', sizeBytes: 512000, tool: 'HTML', status: 'in-review',
      tags: ['ui', 'qirat', 'html'],
      notes: 'Qirat app ki screens ka board + live prototype. (Demo sample)',
      sourceUrl: '', pinned: true, version: 5, syncStatus: 'pending',
      githubPath: 'Abdul Rahman/qirat-app.html', commentCount: 1,
      createdAt: iso(4), updatedAt: iso(0),
    },
    {
      id: 'file-abbas-draft', memberId: 'm-abbas', folderId: 'f-abbas-ui',
      title: 'Dashboard Concept — Draft (Sample)', fileName: 'dashboard-concept.png',
      mimeType: 'image/png', sizeBytes: 92160, tool: 'Figma', status: 'draft',
      tags: ['dashboard', 'concept'], notes: 'Demo sample file.',
      sourceUrl: '', pinned: false, version: 1, syncStatus: 'synced',
      githubPath: 'Abbas/dashboard-concept.png', commentCount: 0,
      createdAt: iso(3), updatedAt: iso(2),
    },
    {
      id: 'file-saqib-post', memberId: 'm-saqib', folderId: 'f-saqib-social',
      title: 'Social Post Pack — Notes (Sample)', fileName: 'post-pack-notes.md',
      mimeType: 'text/markdown', sizeBytes: 4096, tool: 'Canva', status: 'in-review',
      tags: ['social', 'posts'], notes: 'Demo sample file.',
      sourceUrl: '', pinned: false, version: 2, syncStatus: 'synced',
      githubPath: 'Saqib/post-pack-notes.md', commentCount: 0,
      createdAt: iso(5), updatedAt: iso(3),
    },
    {
      id: 'file-danyal-web', memberId: 'm-danyal', folderId: 'f-danyal-web',
      title: 'Landing Page Mockup (Sample)', fileName: 'landing-mockup.html',
      mimeType: 'text/html', sizeBytes: 61440, tool: 'HTML', status: 'delivered',
      tags: ['web', 'landing'], notes: 'Demo sample file.',
      sourceUrl: '', pinned: false, version: 1, syncStatus: 'synced',
      githubPath: 'Danyal/landing-mockup.html', commentCount: 0,
      createdAt: iso(8), updatedAt: iso(4),
    },
  ];

  const comments = {
    'file-period-tracker': [
      { id: 'c1', authorName: 'Abbas', body: 'Board bohot saaf lag raha hai. (Demo comment)', createdAt: iso(1) },
      { id: 'c2', authorName: 'Abdul Rahman', body: 'Final version yahi hai, isi ko follow karo. (Demo comment)', createdAt: iso(1) },
    ],
    'file-qirat': [
      { id: 'c3', authorName: 'Saqib', body: 'Light theme check kar liya. (Demo comment)', createdAt: iso(0) },
    ],
  };

  const activity = [
    { id: 'a1', actorName: 'Abdul Rahman', action: 'uploaded', entityType: 'file', entityId: 'file-qirat', detail: 'Qirat App UI — HTML Board (demo)', createdAt: iso(0) },
    { id: 'a2', actorName: 'Abdul Rahman', action: 'approved', entityType: 'file', entityId: 'file-period-tracker', detail: 'Period Tracker UI — Final (demo)', createdAt: iso(1) },
    { id: 'a3', actorName: 'Abbas', action: 'commented', entityType: 'file', entityId: 'file-period-tracker', detail: 'Comment add kiya (demo)', createdAt: iso(1) },
  ];

  // Sample preview bodies so demo previews render without GitHub login.
  function sampleHtml(title, subtitle) {
    return '<!DOCTYPE html><html><head><meta charset="utf-8"><style>' +
      'body{font-family:system-ui,sans-serif;margin:0;background:#f4fbf7;color:#123}' +
      '.phone{max-width:412px;margin:24px auto;background:#fff;border-radius:28px;padding:28px;box-shadow:0 12px 40px rgba(0,0,0,.12)}' +
      'h1{color:#0e9f6e;font-size:26px;margin:0 0 8px}p{color:#456;line-height:1.5}' +
      '.chip{display:inline-block;background:#e6f7ef;color:#0b7a55;border-radius:999px;padding:4px 12px;font-size:13px}' +
      '</style></head><body><div class="phone"><span class="chip">DEMO PREVIEW</span>' +
      '<h1>' + title + '</h1><p>' + subtitle + '</p>' +
      '<p>Ye sirf sample preview hai — asal file GitHub repo se aayegi.</p></div></body></html>';
  }

  const previewBodies = {
    'file-period-tracker': sampleHtml('Period Tracker UI — Final', 'FemCura board ki demo jhalak.'),
    'file-qirat': sampleHtml('Qirat App UI', 'Qirat screens board ki demo jhalak.'),
    'file-danyal-web': sampleHtml('Landing Page Mockup', 'Demo landing page.'),
    'file-saqib-post': '# Social Post Pack — Notes (Sample)\n\n- Demo markdown preview\n- Asal file GitHub repo se aayegi\n',
  };

  window.HubDemo = {
    me: members[0],
    members, folders, files, activity, comments, previewBodies,
  };
})();
