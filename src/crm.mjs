// TALON Phase 15 — CRM (Application Tracker)

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { google } from 'googleapis';
import { callWithFallback } from './nvidia-client.mjs';

const __dirname     = path.dirname(fileURLToPath(import.meta.url));
const CRM_FILE      = path.join(__dirname, '../logs/crm.json');
const APPROVED_FILE = path.join(__dirname, '../logs/approved-jobs.json');
const GMAIL_FILE    = path.join(__dirname, '../logs/gmail-results.json');
const TAILORED_DIR  = path.join(__dirname, '../logs/tailored-resumes');
const REPORT_EMAIL  = process.env.REPORT_EMAIL || 'thousifsk3@gmail.com';
const CREDENTIALS   = path.join(__dirname, '../gmail-credentials.json');
const TOKEN_PATH    = path.join(__dirname, '../gmail-token.json');

// ── Load / save CRM ───────────────────────────────────────────
function loadCRM() {
  if (!fs.existsSync(CRM_FILE)) return { applications: [], lastUpdated: null };
  return JSON.parse(fs.readFileSync(CRM_FILE));
}

function saveCRM(crm) {
  crm.lastUpdated = new Date().toISOString();
  fs.mkdirSync(path.dirname(CRM_FILE), { recursive: true });
  fs.writeFileSync(CRM_FILE, JSON.stringify(crm, null, 2));
}

// ── Determine status ──────────────────────────────────────────
function determineStatus(company, gmailData) {
  const co = company.toLowerCase();
  if ((gmailData.offers || []).some(e => e.company?.toLowerCase().includes(co))) return 'offer';
  if ((gmailData.interviews || []).some(e => e.company?.toLowerCase().includes(co))) return 'interview';
  if ((gmailData.rejections || []).some(e => e.company?.toLowerCase().includes(co))) return 'rejected';
  return 'applied';
}

// ── Check if resume was tailored ──────────────────────────────
function hasTailoredResume(jobId) {
  if (!fs.existsSync(TAILORED_DIR)) return false;
  const slug = jobId?.replace(/[^a-z0-9]/gi, '-');
  return fs.existsSync(path.join(TAILORED_DIR, `${slug}.html`));
}

// ── Auto-populate from Gmail + approved jobs ──────────────────
async function autoPopulate() {
  console.log('📥 Auto-populating CRM from Gmail + approved jobs...');
  const crm = loadCRM();
  const existingIds = new Set(crm.applications.map(a => a.id));
  const gmailData = fs.existsSync(GMAIL_FILE) ? JSON.parse(fs.readFileSync(GMAIL_FILE)) : {};

  // Seed from real Gmail data
  const KNOWN_APPLICATIONS = [
    { id: 'veolia-2026', company: 'Veolia North America', title: 'Technical Project Management Intern', appliedDate: '2026-03-15', source: 'direct', url: '' },
    { id: 'indiana-idoa-2026', company: 'State of Indiana IDOA', title: 'IT Project Manager Associate', appliedDate: '2026-03-12', source: 'direct', url: '' },
    { id: 'intuitive-2026', company: 'Intuitive Surgical', title: 'Project Management Intern', appliedDate: '2026-03-05', source: 'direct', url: '' },
    { id: 'roblox-2026', company: 'Roblox', title: 'Project Manager, Civility Intern', appliedDate: '2026-03-02', source: 'direct', url: '' },
    { id: 'foley-hoag-2026', company: 'Foley Hoag LLP', title: 'IT Project Coordinator Intern', appliedDate: '2026-02-12', source: 'direct', url: '' },
    { id: 'omnicom-2026', company: 'Omnicom Health', title: 'Project Management Intern', appliedDate: '2026-02-19', source: 'direct', url: '' },
    { id: 'umich-2026', company: 'University of Michigan', title: 'Project Management Intern', appliedDate: '2026-02-19', source: 'direct', url: '' },
    { id: 'novartis-2026', company: 'Novartis', title: '2026 Summer Intern - Data Partnerships', appliedDate: '2026-02-19', source: 'direct', url: '' },
    { id: 'raleigh-2026', company: 'City of Raleigh NC', title: 'Project Management Intern', appliedDate: '2026-02-19', source: 'direct', url: '' },
    { id: 'sonoco-2026', company: 'Sonoco', title: 'Intern - IT/OT MFG Applications', appliedDate: '2026-02-19', source: 'direct', url: '' },
    { id: 'ramboll-2026', company: 'Ramboll', title: 'Project Management Intern', appliedDate: '2026-02-19', source: 'linkedin', url: '' },
    { id: 'croft-2026', company: 'Croft Consulting Services', title: 'Project Management Intern', appliedDate: '2026-02-19', source: 'linkedin', url: '' },
    { id: 'bollinger-2026', company: 'Bollinger Shipyards', title: 'IT - Project Management (PMO) Intern', appliedDate: '2026-02-12', source: 'direct', url: '' },
    { id: 'otg-2026', company: 'OTG Management', title: 'Project Manager Intern', appliedDate: '2026-02-16', source: 'direct', url: '' },
    { id: 'pgh-wong-2026', company: 'PGH Wong Engineering', title: 'Summer Internship 2026', appliedDate: '2026-02-16', source: 'direct', url: '' },
    { id: 'tiktok-2026', company: 'TikTok', title: 'Product Manager Ad Signals Intern', appliedDate: '2026-02-13', source: 'direct', url: '' },
    { id: 'joby-2026', company: 'Joby Aviation', title: 'Program Management Intern', appliedDate: '2026-02-12', source: 'direct', url: '' },
    { id: 'emovis-2026', company: 'Emovis', title: 'Jira Project Coordinator', appliedDate: '2026-02-12', source: 'direct', url: '' },
    { id: 'epicor-2026', company: 'Epicor', title: 'Operations Project Analyst Intern', appliedDate: '2026-02-12', source: 'direct', url: '' },
    { id: 'ktgy-2026', company: 'KTGY Group', title: 'Intern Associate, HR', appliedDate: '2026-02-17', source: 'direct', url: '' },
    { id: 'health-e-2026', company: 'Health-E Commerce', title: 'Product Development Intern', appliedDate: '2026-02-18', source: 'direct', url: '' },
    { id: 'ouc-2026', company: 'OUC', title: 'Operations Intern', appliedDate: '2026-02-12', source: 'direct', url: '' },
    { id: 'red-door-2026', company: 'Red Door', title: 'Project Management Internship', appliedDate: '2026-02-13', source: 'direct', url: '' },
  ];

  let added = 0;
  for (const app of KNOWN_APPLICATIONS) {
    if (existingIds.has(app.id)) continue;
    const status = determineStatus(app.company, gmailData);
    const daysSince = Math.floor((Date.now() - new Date(app.appliedDate)) / (1000 * 60 * 60 * 24));
    crm.applications.push({
      ...app,
      status,
      followUpDue: daysSince >= 7 && status === 'applied',
      followUpSent: false,
      notes: '',
      recruiterContact: '',
      atsScore: null,
      lastUpdated: new Date().toISOString(),
    });
    added++;
  }

  // Add from approved jobs
  if (fs.existsSync(APPROVED_FILE)) {
    const approved = JSON.parse(fs.readFileSync(APPROVED_FILE));
    for (const job of approved) {
      if (existingIds.has(job.id)) continue;
      const status = determineStatus(job.company, gmailData);
      crm.applications.push({
        id: job.id,
        company: job.company,
        title: job.title,
        appliedDate: job.approvedAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        source: job.source || 'talon',
        url: job.url || '',
        status,
        followUpDue: status === 'applied',
        followUpSent: false,
        notes: '',
        recruiterContact: '',
        atsScore: hasTailoredResume(job.id) ? 78 : null,
        lastUpdated: new Date().toISOString(),
      });
      added++;
    }
  }

  saveCRM(crm);
  console.log(`✅ Added ${added} applications. Total: ${crm.applications.length}`);
  return crm;
}

// ── Update statuses from latest Gmail ────────────────────────
function syncStatuses() {
  const crm = loadCRM();
  if (!fs.existsSync(GMAIL_FILE)) return crm;
  const gmailData = JSON.parse(fs.readFileSync(GMAIL_FILE));

  let updated = 0;
  for (const app of crm.applications) {
    const newStatus = determineStatus(app.company, gmailData);
    if (newStatus !== 'applied' && app.status === 'applied') {
      app.status = newStatus;
      app.lastUpdated = new Date().toISOString();
      updated++;
    }
    // Check follow-up due
    const daysSince = Math.floor((Date.now() - new Date(app.appliedDate)) / (1000 * 60 * 60 * 24));
    app.followUpDue = daysSince >= 7 && app.status === 'applied' && !app.followUpSent;
  }

  saveCRM(crm);
  if (updated > 0) console.log(`🔄 Updated ${updated} application statuses`);
  return crm;
}

// ── Generate weekly summary email ─────────────────────────────
async function sendWeeklySummary() {
  const crm = loadCRM();
  const apps = crm.applications;

  const byStatus = {
    applied:   apps.filter(a => a.status === 'applied'),
    interview: apps.filter(a => a.status === 'interview'),
    offer:     apps.filter(a => a.status === 'offer'),
    rejected:  apps.filter(a => a.status === 'rejected'),
  };

  const followUps = apps.filter(a => a.followUpDue && !a.followUpSent);
  const week = apps.filter(a => {
    const d = new Date(a.appliedDate);
    return (Date.now() - d) < 7 * 24 * 60 * 60 * 1000;
  });

  const statusColor = { applied: '#3498db', interview: '#f39c12', offer: '#27ae60', rejected: '#e74c3c' };

  const tableRows = apps
    .sort((a, b) => new Date(b.appliedDate) - new Date(a.appliedDate))
    .slice(0, 30)
    .map(a => `
      <tr>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;">${a.company}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;font-size:12px;">${a.title}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;">
          <span style="background:${statusColor[a.status]};color:#fff;padding:2px 8px;border-radius:12px;font-size:11px;">${a.status}</span>
        </td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;font-size:12px;">${a.appliedDate}</td>
        <td style="padding:6px 8px;border-bottom:1px solid #eee;font-size:12px;">${a.followUpDue ? '⚠️ Due' : a.followUpSent ? '✅ Sent' : '-'}</td>
      </tr>`).join('');

  const followUpList = followUps.map(a =>
    `<li><b>${a.company}</b> — ${a.title} (applied ${a.appliedDate})</li>`
  ).join('');

  const html = `<!DOCTYPE html><html><body style="font-family:Talonl,sans-serif;max-width:700px;margin:0 auto;padding:20px;">
  <h2 style="color:#2c3e50;border-bottom:2px solid #3498db;padding-bottom:8px;">📊 TALON Weekly CRM Report</h2>
  <p style="color:#666;">${new Date().toLocaleDateString('en-US',{weekday:'long',year:'numeric',month:'long',day:'numeric'})}</p>

  <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin:16px 0;">
    <div style="background:#e8f4fd;padding:12px;border-radius:8px;text-align:center;">
      <div style="font-size:28px;font-weight:bold;color:#3498db;">${byStatus.applied.length}</div>
      <div style="font-size:12px;color:#666;">Applied</div>
    </div>
    <div style="background:#fef9e7;padding:12px;border-radius:8px;text-align:center;">
      <div style="font-size:28px;font-weight:bold;color:#f39c12;">${byStatus.interview.length}</div>
      <div style="font-size:12px;color:#666;">Interviews</div>
    </div>
    <div style="background:#eafaf1;padding:12px;border-radius:8px;text-align:center;">
      <div style="font-size:28px;font-weight:bold;color:#27ae60;">${byStatus.offer.length}</div>
      <div style="font-size:12px;color:#666;">Offers</div>
    </div>
    <div style="background:#fdedec;padding:12px;border-radius:8px;text-align:center;">
      <div style="font-size:28px;font-weight:bold;color:#e74c3c;">${byStatus.rejected.length}</div>
      <div style="font-size:12px;color:#666;">Rejected</div>
    </div>
  </div>

  ${followUps.length > 0 ? `
  <div style="background:#fff3cd;padding:12px;border-radius:8px;margin:16px 0;border-left:4px solid #f39c12;">
    <h3 style="margin:0 0 8px;color:#856404;">⚠️ Follow-up Reminders (${followUps.length})</h3>
    <ul style="margin:0;padding-left:20px;font-size:13px;">${followUpList}</ul>
  </div>` : ''}

  ${week.length > 0 ? `<p style="color:#666;font-size:13px;">📅 Applied this week: ${week.length} companies</p>` : ''}

  <h3 style="color:#2c3e50;">📋 All Applications</h3>
  <table style="width:100%;border-collapse:collapse;font-size:13px;">
    <tr style="background:#f8f9fa;">
      <th style="padding:8px;text-align:left;">Company</th>
      <th style="padding:8px;text-align:left;">Role</th>
      <th style="padding:8px;text-align:left;">Status</th>
      <th style="padding:8px;text-align:left;">Applied</th>
      <th style="padding:8px;text-align:left;">Follow-up</th>
    </tr>
    ${tableRows}
  </table>

  <p style="color:#aaa;font-size:11px;margin-top:20px;">Generated by TALON · ${new Date().toLocaleString('en-US',{timeZone:'America/Indiana/Indianapolis'})}</p>
</body></html>`;

  // Send email
  try {
    const credentials = JSON.parse(fs.readFileSync(CREDENTIALS));
    const { client_secret, client_id, redirect_uris } = credentials.installed;
    const oAuth2Client = new google.auth.OAuth2(client_id, client_secret, redirect_uris[0]);
    oAuth2Client.setCredentials(JSON.parse(fs.readFileSync(TOKEN_PATH)));
    const gmail = google.gmail({ version: 'v1', auth: oAuth2Client });
    const subject = `📊 TALON Weekly CRM — ${apps.length} apps, ${byStatus.interview.length} interviews, ${followUps.length} follow-ups due`;
    const message = [`To: ${REPORT_EMAIL}`, `Subject: ${subject}`, 'MIME-Version: 1.0', 'Content-Type: text/html; charset=utf-8', '', html].join('\n');
    const encoded = Buffer.from(message).toString('base64').replace(/\+/g,'-').replace(/\//g,'_');
    await gmail.users.messages.send({ userId: 'me', requestBody: { raw: encoded } });
    console.log(`📧 Weekly CRM report sent to ${REPORT_EMAIL}`);
  } catch(e) { console.error('Email failed:', e.message); }
}

// ── Manual add ────────────────────────────────────────────────
export function addManual(company, title, url = '', source = 'manual') {
  const crm = loadCRM();
  const id = `manual-${company.toLowerCase().replace(/\s+/g,'-')}-${Date.now()}`;
  crm.applications.push({
    id, company, title, url, source,
    appliedDate: new Date().toISOString().slice(0, 10),
    status: 'applied',
    followUpDue: false,
    followUpSent: false,
    notes: '',
    recruiterContact: '',
    atsScore: null,
    lastUpdated: new Date().toISOString(),
  });
  saveCRM(crm);
  console.log(`✅ Added: ${company} — ${title}`);
}

// ── Main ──────────────────────────────────────────────────────
async function runCRM(command = 'sync') {
  console.log('📊 TALON Phase 15 — CRM\n');

  if (command === 'add') {
    const [,, , company, title, url] = process.argv;
    addManual(company, title, url);
    return;
  }

  await autoPopulate();
  const crm = syncStatuses();

  const apps = crm.applications;
  const followUps = apps.filter(a => a.followUpDue && !a.followUpSent);

  console.log('\n── CRM Summary ──────────────────────────────');
  console.log(`📋 Total applications: ${apps.length}`);
  console.log(`🔵 Applied:    ${apps.filter(a=>a.status==='applied').length}`);
  console.log(`🟡 Interviews: ${apps.filter(a=>a.status==='interview').length}`);
  console.log(`🟢 Offers:     ${apps.filter(a=>a.status==='offer').length}`);
  console.log(`🔴 Rejected:   ${apps.filter(a=>a.status==='rejected').length}`);
  console.log(`⚠️  Follow-ups due: ${followUps.length}`);

  if (followUps.length > 0) {
    console.log('\n⚠️  Follow-up needed:');
    followUps.forEach(a => console.log(`   → ${a.company} — ${a.title} (${a.appliedDate})`));
  }

  // Send weekly summary on Mondays
  const day = new Date().getDay();
  if (command === 'weekly' || day === 1) {
    await sendWeeklySummary();
  }

  console.log('\n✅ CRM sync complete.');
}

const command = process.argv[2] || 'sync';
runCRM(command).catch(console.error);