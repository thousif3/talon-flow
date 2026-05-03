// TALON Phase 2 — Smart Job Filter with Instagram-Algo Learning

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

import { callAdaptiveModel } from './model-config.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const JOBS_FILE     = path.join(__dirname, '../logs/jobs.json');
const OUTPUT_FILE   = path.join(__dirname, '../logs/filtered-jobs.json');
const APPROVED_FILE = path.join(__dirname, '../logs/approved-jobs.json');

async function sendTelegram(msg) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ chat_id: chat, text: msg, parse_mode: 'Markdown' }),
  }).catch(() => {});
}

// ── Full candidate profile ────────────────────────────────────
const PROFILE = `
CANDIDATE: Thousifuddin Shaik
LOCATION: Indianapolis, IN. Open to any US location. Remote/hybrid preferred but not required.
VISA: F-1 international student. CPT eligible. Cannot accept roles requiring security clearance, US citizenship, or permanent work authorization only.

EDUCATION:
- MS Computer Science, Indiana University Indianapolis (Expected Fall 2027)
- BE Computer Science (AI/ML specialization), CBIT Osmania University (June 2025)

CERTIFICATIONS: Certified ScrumMaster (CSM), Certified Scrum Product Owner (CSPO) — Scrum Alliance, June 2025

EXPERIENCE:
1. Chief Placement Coordinator, CBIT (Mar 2024 – Jun 2025)
   - Managed 50+ concurrent recruitment projects for 1,000+ stakeholders
   - Stakeholder management with 50+ corporate partners
   - Data analysis on placement trends, prepared reports for leadership
   - Full project lifecycle management, risk identification, scheduling

2. VP / Technical Project Lead, Neural Nexus Club, CBIT (Nov 2023 – Feb 2025)
   - Led 25-member cross-functional team
   - Delivered two large-scale hackathons (500+ participants)
   - Agile project management, budget management, sponsorship acquisition
   - Process improvement, post-event documentation

3. On-Campus Event Staff, IU Indianapolis (Sep 2025 – Present)
   - Event coordination, operational support, cross-team collaboration

TECHNICAL SKILLS:
- Languages: Python, Java, SQL (PostgreSQL), C
- AI/ML: Machine Learning, Causal AI (DoWhy), LLM concepts, Anomaly Detection
- Data: Pandas, NumPy, Matplotlib, Tableau, Statistical Analysis, Data Mining
- PM Tools: Jira, Confluence, Trello, Asana, MS Project, MS Office Suite, Google Workspace
- Methodologies: Agile, Scrum, Kanban, PMBOK, SDLC, Sprint Planning, Retrospectives
- Other: Git/GitHub, ZeroMQ, Real-time systems, CRM concepts, ATS concepts

KEY PROJECTS:
- Bias Detection System: Causal inference (DoWhy), gender bias in credit scoring, mediation analysis
- Real-Time Networked Whiteboard: Python + ZeroMQ, multi-client architecture, performance benchmarking
- Sales Dashboard: SQL + Python (Pandas) + Tableau, KPI analysis
- AI-Enhanced Healthcare Appointment Platform (current academic project)
- TALON: Self-hosted 18-phase AI job automation pipeline. Stack: Node.js, Ollama, GPT-4o, DeepSeek, Discord, Gmail OAuth2.

TARGET ROLES:
Project Manager Intern, Product Manager Intern, Business Analyst, Systems Analyst,
Process Analyst, PMO Coordinator, Program Analyst, Operations Analyst, IT Coordinator,
Data Analyst Intern, Software Engineer Intern (Python/ML focused), Scrum Master,
IT Project Manager, Strategy Analyst, Consulting Analyst, Training Analyst,
Talent Acquisition Analyst, HR Analyst, Learning & Development Analyst
`;

// ── Hard exclude — remove job entirely ───────────────────────
const HARD_EXCLUDE_PATTERNS = [
  // Trades & construction
  'electrician', 'plumber', 'hvac technician', 'carpenter', 'welder',
  'cdl driver', 'forklift operator', 'field technician', 'lineman',
  'pipefitter', 'ironworker', 'roofer', 'mason', 'glazier',
  // Pure sales / commission
  'door to door', 'cold calling', 'commission only', 'commission-only',
  'insurance agent', 'insurance sales', 'real estate agent',
  'mortgage broker', 'loan officer', 'car sales', 'auto sales',
  // Irrelevant roles
  'truck driver', 'delivery driver', 'warehouse associate',
  'cashier', 'retail associate', 'food service',
  'registered nurse', 'rn student', 'nursing intern',
  'front desk intern', 'hotel intern', 'hospitality intern',
  'counselor intern', 'social worker intern',
  'speech therapist', 'physical therapist',
  'dental intern', 'medical intern', 'clinical intern',
];

const VISA_EXCLUSIONS = ['us citizen','security clearance','must be authorized',
  'no sponsorship','us person required','active clearance','citizen only','clearance required'];

export function checkVisa(text) {
  const lower = text.toLowerCase();
  
  // Explicitly allow if sponsorship is mentioned as available
  if (lower.includes('sponsorship available') || lower.includes('sponsorship is available')) return true;

  // Check for exclusions but allow negations (e.g., "no clearance required")
  return !VISA_EXCLUSIONS.some(term => {
    if (!lower.includes(term)) return false;
    // If it includes the term, check if it's negated
    if (term === 'clearance required' || term === 'security clearance' || term === 'active clearance') {
      const idx = lower.indexOf(term);
      const prefix = lower.slice(Math.max(0, idx - 10), idx);
      if (prefix.includes('no ') || prefix.includes('not ') || prefix.includes('without ')) return false;
    }
    return true;
  });
}

// International sources — skip sponsorship/citizenship checks
const INTERNATIONAL_SOURCES = [
  'mycareersfuture', 'adzuna_india', 'adzuna_canada',
  'adzuna_uk', 'adzuna_uae', 'adzuna_ae', 'adzuna_za',
  'naukri', 'bayt', 'jobbank_canada', 'findajob_uk',
];

// ── Keyword pre-filter ────────────────────────────────────────
const RELEVANT_KEYWORDS = [
  // PM / product
  'project manager', 'product manager', 'program manager',
  'project coordinator', 'program coordinator', 'project analyst',
  'product owner', 'pmo', 'scrum master',
  // BA / analyst
  'business analyst', 'systems analyst', 'process analyst',
  'operations analyst', 'data analyst', 'it analyst',
  'strategy analyst', 'consulting analyst',
  // Tech
  'software engineer', 'software developer', 'it coordinator',
  'it project', 'technical project', 'agile coach',
  'data engineer', 'ml engineer', 'ai engineer',
  // HR / talent (analytical only)
  'talent acquisition', 'hr analyst', 'people analytics',
  'training analyst', 'learning and development',
  // Generic safe intern terms
  'management intern', 'management trainee',
  'digital intern', 'technology intern', 'analytics intern',
  'it intern', 'data intern', 'engineering intern',
  'corporate intern digital', 'tech program manager',
];

function isHardExcluded(job) {
  const text = `${job.title} ${job.description}`.toLowerCase();
  return HARD_EXCLUDE_PATTERNS.some(kw => text.includes(kw));
}

function isForcedIneligible(job) {
  if (INTERNATIONAL_SOURCES.includes(job.source)) return false;
  const text = `${job.title} ${job.description}`.toLowerCase();
  return FORCE_INELIGIBLE_PATTERNS.some(kw => text.includes(kw));
}

function passesPreFilter(job) {
  const text = `${job.title} ${job.description}`.toLowerCase();
  return RELEVANT_KEYWORDS.some(kw => text.includes(kw));
}

// ── Instagram-Algo: Build preference profile from approved jobs ─
// Learns what you've approved and boosts similar jobs automatically.
// More approvals = stronger signal = higher boost.
function buildApprovedProfile() {
  if (!fs.existsSync(APPROVED_FILE)) return null;
  try {
    const approved = JSON.parse(fs.readFileSync(APPROVED_FILE, 'utf-8'));
    if (!approved.length) return null;

    const titleWords = {};
    const companies  = {};
    const sources    = {};
    const locations  = {};

    for (const job of approved) {
      // Extract meaningful title words (2+ chars, skip noise words)
      const noise = new Set(['and', 'the', 'for', 'with', 'in', 'of', 'at', 'to', 'a', 'an', '-']);
      (job.title || '').toLowerCase().split(/\W+/).forEach(w => {
        if (w.length > 2 && !noise.has(w)) titleWords[w] = (titleWords[w] || 0) + 1;
      });

      if (job.company) companies[job.company.toLowerCase()] = (companies[job.company.toLowerCase()] || 0) + 1;
      if (job.source)  sources[job.source.toLowerCase()]    = (sources[job.source.toLowerCase()] || 0) + 1;
      if (job.location) {
        // Extract state/city from location string
        const loc = job.location.toLowerCase().split(',')[0].trim();
        if (loc) locations[loc] = (locations[loc] || 0) + 1;
      }
    }

    return { titleWords, companies, sources, locations, totalApproved: approved.length };
  } catch {
    return null;
  }
}

// ── Apply algo boost to a job's base Ollama score ────────────
// Works like Instagram: more signals matched = higher in your feed.
function applyAlgoBoost(job, baseScore, profile) {
  if (!profile) return baseScore;

  let boost = 0;
  const titleLower = (job.title || '').toLowerCase();
  const companyLower = (job.company || '').toLowerCase();
  const sourceLower = (job.source || '').toLowerCase();
  const locationLower = (job.location || '').toLowerCase();

  // Title word match — strongest signal
  Object.entries(profile.titleWords).forEach(([word, count]) => {
    if (titleLower.includes(word)) boost += Math.min(count * 0.3, 1.5); // cap per word
  });

  // Company match — you approved this company before
  if (profile.companies[companyLower]) {
    boost += Math.min(profile.companies[companyLower] * 0.5, 1.0);
  }

  // Source match — you tend to approve from this source
  if (profile.sources[sourceLower]) {
    boost += Math.min(profile.sources[sourceLower] * 0.2, 0.5);
  }

  // Location match
  Object.keys(profile.locations).forEach(loc => {
    if (locationLower.includes(loc)) boost += 0.3;
  });

  // Cap total boost at +2.0 to avoid overriding Ollama judgment
  const totalBoost = Math.min(boost, 2.0);
  const finalScore = Math.min(10, baseScore + totalBoost);

  return Math.round(finalScore * 10) / 10; // round to 1 decimal
}

function extractJSON(raw) {
  if (raw == null || raw === '') throw new Error('Empty LLM response');
  if (typeof raw === 'object' && raw !== null && typeof raw.content === 'string') {
    raw = raw.content;
  }
  if (typeof raw !== 'string') raw = JSON.stringify(raw);

  // Remove markdown code blocks
  let cleaned = raw.replace(/```json\s*/g, '').replace(/```\s*/g, '').trim();
  
  // Find the first { and try to parse from there
  const start = cleaned.indexOf('{');
  if (start === -1) throw new Error('No JSON object found in: ' + raw.slice(0,100));
  
  cleaned = cleaned.slice(start);
  
  // Try direct parse first
  try { return JSON.parse(cleaned); } catch {}
  
  // Try to fix truncated JSON by counting braces
  let depth = 0;
  let lastComplete = -1;
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] === '{') depth++;
    else if (cleaned[i] === '}') {
      depth--;
      if (depth === 0) { lastComplete = i; break; }
    }
  }
  
  if (lastComplete > 0) {
    try { return JSON.parse(cleaned.slice(0, lastComplete + 1)); } catch {}
  }
  
  // Last resort: extract key fields individually using regex
  const score = parseFloat(raw.match(/"score"\s*:\s*([\d.]+)/)?.[1] || '0');
  const grade = raw.match(/"grade"\s*:\s*"([^"]+)"/)?.[1] || 'F';
  const rec   = raw.match(/"recommendation"\s*:\s*"([^"]+)"/)?.[1] || 'Skip';
  const reason = raw.match(/"reason"\s*:\s*"([^"]+)"/)?.[1] || 'Parsing fallback';
  
  if (score > 0) {
    console.log('  [extractJSON] Used regex fallback — score:', score);
    return {
      score, grade, gate_passed: score >= 7,
      recommendation: rec, reason,
      dimensions: {}
    };
  }
  
  throw new Error('No JSON in LLM response: ' + raw.slice(0, 100));
}

async function scoreCoverLetter(job, clText) {
  if (!clText || clText.length < 50) return null;
  const prompt = `You are a PM/BA hiring manager. Score this cover letter 1-10.
Job: ${job.title} at ${job.company}
Cover Letter (first 400 chars): ${clText.slice(0, 400)}

Score on 3 dimensions:
- Relevance to role (40%): Does it address THIS specific job?
- Skills match (30%): CSM, CSPO, MS CS, PM/BA/Ops keywords present?
- Tone (30%): Professional, confident, not generic?

Return JSON only: {"clScore": N, "clWeak": "one sentence on biggest weakness"}`;

  try {
    const res = await callAdaptiveModel('cl-scoring', prompt, 0, 200);
    const raw = typeof res === 'string' ? res : res?.content;
    const parsed = extractJSON(raw);
    return parsed;
  } catch {
    return null;
  }
}

// ── Ollama scoring ────────────────────────────────────────────
export async function scoreJob(job) {
  const visa_ok = checkVisa(job.description || job.title || '');
  if (!visa_ok) {
    return { score: 0, grade: 'F', gate_passed: false, 
             recommendation: 'Skip', reason: 'Visa exclusion term detected', visa_ok: false };
  }

  const prompt = `You are a job scoring assistant for an F-1 OPT student targeting PM/BA/Operations internships.
Profile: MS CS at IU Indianapolis, CSM certified, CSPO certified, 7 work experiences, strong project management background.

Score this job across 10 dimensions. Return ONLY valid JSON — no markdown, no explanation.

Job Title: ${job.title}
Company: ${job.company}
Location: ${job.location}
Description: ${(job.description || '').slice(0, 600)}

Return exactly this JSON structure:
{
  "score": <weighted average 0-10, two decimals>,
  "grade": <"A+"|"A"|"B+"|"B"|"C"|"F">,
  "gate_passed": <true|false>,
  "dimensions": {
    "role_match": {"score": <1-5>, "gate_pass": <true if >=3>},
    "skills_alignment": {"score": <1-5>, "gate_pass": <true if >=3>},
    "location_fit": <1-5>,
    "company_fit": <1-5>,
    "compensation": <1-5>,
    "growth": <1-5>,
    "culture": <1-5>,
    "urgency": <1-5>,
    "strategic_fit": <1-5>
  },
  "recommendation": <"Apply"|"Review"|"Skip">,
  "reason": "<one sentence max 20 words>"
}

Scoring rules:
- role_match gate: if score < 3, set gate_passed=false and recommendation="Skip"
- skills_alignment gate: if score < 3, set gate_passed=false and recommendation="Skip"  
- score>=8.0 AND gate_passed=true → recommendation="Apply"
- score 7.0-7.9 → recommendation="Review"
- score<7.0 OR gate_passed=false → recommendation="Skip"
- Grade: 9.0-10=A+, 8.5-8.9=A, 8.0-8.4=B+, 7.0-7.9=B, 6.0-6.9=C, below 6=F`;

  try {
    const res = await callAdaptiveModel('scoring', prompt, 0, 800);
    const responseText = typeof res === 'string' ? res : res?.content;
    const result = extractJSON(responseText);

    // Check for existing cover letter
    const clSlug = String(job.id).replace(/[^a-z0-9]/gi, '-');
    const clPath = path.join(__dirname, '../logs/tailored-resumes', `cl_${clSlug}.html`);
    if (fs.existsSync(clPath)) {
      const clText = fs.readFileSync(clPath, 'utf-8').replace(/<[^>]+>/g, ' ').slice(0, 600);
      const clResult = await scoreCoverLetter(job, clText);
      if (clResult) {
        result.clScore = clResult.clScore;
        result.clWeak = clResult.clWeak;
        console.log(`CL Score: ${result.clScore}/10 (${job.title} @ ${job.company})`);
        // Send Telegram warning if CL quality is low
        if (clResult.clScore < 6) {
          await sendTelegram(
            `⚠️ *Low CL Quality Alert*\n*${job.title}* @ ${job.company}\nCL Score: ${clResult.clScore}/10\nWeak: ${clResult.clWeak}\n\nReview before applying: ${job.url}`
          );
        }
      }
    }

    return result;
  } catch (e) {
    return { score: 0, reason: 'LLM error: ' + e.message, recommendation: 'Skip', gate_passed: false };
  }
}

// ── Main ──────────────────────────────────────────────────────
async function runFilter() {
  console.log('🤖 TALON Phase 2 — Smart Job Filter (10-Dimension)\n');

  if (process.argv.includes('--test-one')) {
    const jobs = JSON.parse(fs.readFileSync(JOBS_FILE, 'utf-8'));
    console.log(`🧪 Testing one job: ${jobs[0].title} @ ${jobs[0].company}`);
    const result = await scoreJob(jobs[0]);
    console.log(JSON.stringify(result, null, 2));
    process.exit(0);
  }

  const jobs = JSON.parse(fs.readFileSync(JOBS_FILE, 'utf-8'));

  // Build preference profile from approved jobs (Instagram algo)
  const approvedProfile = buildApprovedProfile();
  if (approvedProfile) {
    console.log(`🧠 Algo profile loaded: ${approvedProfile.totalApproved} approved jobs`);
  }

  const prefiltered = jobs.filter(j => !isHardExcluded(j) && passesPreFilter(j));

  console.log(`📋 Total jobs loaded:        ${jobs.length}`);
  console.log(`🔍 Sending to Ollama:         ${prefiltered.length} jobs\n`);

  const results = [];

  // Score remaining with Ollama + apply algo boost
  for (let i = 0; i < prefiltered.length; i++) {
    const job = prefiltered[i];
    process.stdout.write(`[${i + 1}/${prefiltered.length}] "${job.title}" @ ${job.company}... `);
    const scored = await scoreJob(job);
    
    // Apply algo boost to numeric score
    const algoScore = applyAlgoBoost(job, scored.score, approvedProfile);
    const boosted = algoScore > scored.score;
    
    console.log(`${scored.score}/10 [${scored.grade}] → ${algoScore}/10${boosted ? ' 🔼algo' : ''} | ${scored.recommendation} | ${scored.reason}`);
    
    results.push({
      ...job,
      ...scored,
      score: algoScore,         // final adjusted score
      baseScore: scored.score,  // original LLM score
      algoBoost: parseFloat((algoScore - scored.score).toFixed(1)),
      eligible: algoScore >= 7 && scored.gate_passed !== false
    });

    // Incremental save every 10 jobs
    if ((i + 1) % 10 === 0 || i === prefiltered.length - 1) {
      console.log(`\n💾 Saving incremental results [${i + 1}/${prefiltered.length}]...`);
      const tmp = OUTPUT_FILE + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(results, null, 2));
      fs.renameSync(tmp, OUTPUT_FILE);
    }
  }

  // Sort by algo score descending
  results.sort((a, b) => b.score - a.score);

  const applyCount = results.filter(j => j.recommendation === 'Apply').length;
  const reviewCount = results.filter(j => j.recommendation === 'Review').length;

  console.log(`\n── Summary ──────────────────────────────────`);
  console.log(`✅ Recommend Apply:   ${applyCount}`);
  console.log(`🔍 Recommend Review:  ${reviewCount}`);
  console.log(`🗑️ Total Filtered:     ${results.length}`);

  console.log(`📁 Final results saved to: ${OUTPUT_FILE}`);
}

if (process.argv[1] && process.argv[1].endsWith('filter.mjs')) {
  runFilter().catch(console.error);
}
