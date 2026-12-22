'use strict';

// The gap check. Plain functions over normalised Jira issues and Confluence
// pages (see src/lib/normalize.js), driven by the evidence rules in
// controls.json. No API calls here, so every rule is unit-tested.

const { daysBetween, addDays, todayUtc } = require('../lib/dates');
const { findField, isBlankValue, storageTableRows } = require('../lib/text');

const STATUS = { PASS: 'Pass', PARTIAL: 'Partial', GAP: 'Gap' };

function ref(item) {
  return {
    source: item.source,
    key: item.key,
    title: item.title,
    url: item.url,
    date: item.evidenceDate,
  };
}

function withLabels(items, labels) {
  const wanted = (labels || []).map((l) => l.toLowerCase());
  return items.filter((it) => it.labels.some((l) => wanted.includes(l)));
}

function latest(items) {
  return items.reduce((best, it) => (!best || (it.evidenceDate || '') > (best.evidenceDate || '') ? it : best), null);
}

function ageOf(item, today) {
  return item.evidenceDate ? daysBetween(item.evidenceDate, today) : null;
}

function labelText(labels) {
  return labels.map((l) => `"${l}"`).join(' or ');
}

function isMajorIncident(issue) {
  return issue.labels.some((l) => /^sev-?[12]$/.test(l)) || /\bsev ?[12]\b/i.test(issue.title);
}

/**
 * Periodic evidence: the newest qualifying item must fall inside the window.
 * Returns { fresh, latest, finding } where finding is set when nothing is fresh.
 */
function checkWindow(kind, cfg, items, today) {
  const candidates = kind === 'jira' && cfg.must_be_done ? items.filter((i) => i.done) : items;
  const fresh = candidates.filter((i) => {
    const age = ageOf(i, today);
    return age !== null && age <= cfg.window_days;
  });
  const newest = latest(candidates);
  if (fresh.length) return { fresh, latest: newest, finding: null };
  const what = kind === 'jira'
    ? `${cfg.must_be_done ? 'completed ' : ''}Jira ticket labelled ${labelText(cfg.labels)}`
    : `Confluence page labelled ${labelText(cfg.labels)}`;
  const message = newest
    ? `The latest ${what} ("${newest.title}") is ${ageOf(newest, today)} days old; it must be ${cfg.window_days} days or newer.`
    : `No ${what} was found.`;
  return { fresh, latest: newest, finding: { message, refs: newest ? [ref(newest)] : [] } };
}

function checkPerEventJira(control, cfg, issues, today, defaultWindow, findings) {
  // Open items are always in scope; done items only if their evidence date is
  // inside the default evidence window.
  const inScope = issues.filter((i) => {
    if (!i.done) return true;
    const age = ageOf(i, today);
    return age === null || age <= defaultWindow;
  });

  for (const issue of inScope) {
    if (cfg.max_days_open !== undefined) {
      const end = issue.done ? issue.resolutionDate : today;
      const open = issue.created && end ? daysBetween(issue.created, end) : null;
      if (issue.done && !end) {
        // Never count a finished ticket as still open: that would add a day every day.
        findings.push({
          severity: 'warning',
          message: `${issue.key} "${issue.title}" is done but has no closing date, so how long it was open can't be checked.`,
          refs: [ref(issue)],
        });
      } else if (open !== null && open > cfg.max_days_open) {
        findings.push({
          severity: 'gap',
          message: `${issue.key} "${issue.title}" ${issue.done ? 'was' : 'has been'} open ${open} days; the limit is ${cfg.max_days_open}.`,
          refs: [ref(issue)],
        });
      }
    }

    // The remaining checks apply to finished work only when must_be_done is set.
    if (cfg.must_be_done && !issue.done) continue;

    const missing = [];
    if (cfg.requires_approver_field && isBlankValue(findField(issue.text, 'Approver'))) missing.push('named approver');
    if (cfg.requires_linked_test && isBlankValue(findField(issue.text, 'Test'))) missing.push('test record');
    if (missing.length) {
      findings.push({
        severity: 'gap',
        message: `${issue.key} "${issue.title}" has no ${missing.join(' and no ')}.`,
        refs: [ref(issue)],
      });
    }

    if (cfg.sla_days_by_priority && !issue.done) {
      const sla = cfg.sla_days_by_priority[issue.priority];
      if (sla !== undefined && issue.evidenceDate) {
        const fixBy = addDays(issue.evidenceDate, sla);
        const late = daysBetween(fixBy, today);
        if (late > 0) {
          findings.push({
            severity: 'gap',
            message: `${issue.key} "${issue.title}" (${issue.priority}) was due for a fix by ${fixBy}, ${late} days ago (SLA ${sla} days).`,
            refs: [ref(issue)],
          });
        } else {
          findings.push({
            severity: 'info',
            message: `${issue.key} "${issue.title}" (${issue.priority}) is open and within SLA; fix by ${fixBy}.`,
            refs: [ref(issue)],
          });
        }
      }
    }
  }
  return inScope;
}

function checkPostmortems(cfg, incidents, pages, today, findings) {
  const limit = cfg.within_days_of_resolution;
  for (const incident of incidents.filter((i) => i.done && isMajorIncident(i))) {
    const issueText = `${incident.title}\n${incident.text}`.toLowerCase();
    const pm = pages.find((p) => issueText.includes(String(p.title).toLowerCase())
      || (incident.key && p.text.includes(incident.key)));
    const resolved = incident.evidenceDate;
    if (!pm) {
      const since = resolved ? daysBetween(resolved, today) : null;
      if (since !== null && limit !== undefined && since <= limit) {
        findings.push({
          severity: 'warning',
          message: `${incident.key} "${incident.title}" has no postmortem yet; it is due by ${addDays(resolved, limit)}.`,
          refs: [ref(incident)],
        });
      } else {
        findings.push({
          severity: 'gap',
          message: `${incident.key} "${incident.title}" has no linked postmortem page${since !== null ? `, ${since} days after it was resolved` : ''}.`,
          refs: [ref(incident)],
        });
      }
      continue;
    }
    const lag = resolved && pm.evidenceDate ? daysBetween(resolved, pm.evidenceDate) : null;
    if (limit !== undefined && lag !== null && lag > limit) {
      findings.push({
        severity: 'gap',
        message: `The postmortem for ${incident.key} ("${pm.title}") came ${lag} days after resolution; the limit is ${limit}.`,
        refs: [ref(incident), ref(pm)],
      });
    } else {
      findings.push({
        severity: 'info',
        message: `${incident.key} has its postmortem "${pm.title}"${lag !== null ? ` ${lag} days after resolution` : ''}.`,
        refs: [ref(incident), ref(pm)],
      });
    }
  }
}

function checkPolicyPages(cfg, pages, today, findings) {
  for (const page of pages) {
    const age = ageOf(page, today);
    const problems = [];
    if (age === null) problems.push('has no review date');
    else if (age > cfg.window_days) problems.push(`was last reviewed ${age} days ago (limit ${cfg.window_days})`);
    if (cfg.requires_owner && isBlankValue(page.owner)) problems.push('has no named owner');
    if (problems.length) {
      findings.push({ severity: 'gap', message: `"${page.title}" ${problems.join(' and ')}.`, refs: [ref(page)] });
    }
  }
}

function checkVendorCoverage(registerPages, reviews, findings) {
  const register = latest(registerPages);
  if (!register) return;
  const vendors = storageTableRows(register.storage).map((cells) => cells[0]).filter(Boolean);
  for (const vendor of vendors) {
    const name = vendor.toLowerCase();
    const review = reviews.find((r) => `${r.title}\n${r.text}`.toLowerCase().includes(name));
    if (!review) {
      findings.push({
        severity: 'gap',
        message: `"${vendor}" is in the vendor register but has no completed review ticket in the window.`,
        refs: [ref(register)],
      });
    }
  }
}

/**
 * Check one control.
 * @param control  an entry from controls.json
 * @param evidence { issues: NormalisedIssue[], pages: NormalisedPage[] }
 * @param opts     { today?: 'YYYY-MM-DD', defaultWindowDays?: number }
 */
function evaluateControl(control, evidence, opts = {}) {
  const today = opts.today || todayUtc();
  const defaultWindow = opts.defaultWindowDays || 90;
  const jiraCfg = control.evidence.jira;
  const confCfg = control.evidence.confluence;
  const issues = jiraCfg ? withLabels(evidence.issues || [], jiraCfg.labels) : [];
  const pages = confCfg ? withLabels(evidence.pages || [], confCfg.labels) : [];
  const findings = [];
  let used = [];

  // 1. Periodic evidence (window_days without per-page checks).
  const periodic = [];
  if (jiraCfg && jiraCfg.window_days !== undefined) periodic.push(checkWindow('jira', jiraCfg, issues, today));
  if (confCfg && confCfg.window_days !== undefined && !confCfg.requires_owner) {
    periodic.push(checkWindow('confluence', confCfg, pages, today));
  }
  const stale = periodic.filter((p) => p.finding);
  // Every periodic source stale: a gap. Only some stale: partial evidence.
  const periodicSeverity = stale.length && stale.length === periodic.length ? 'gap' : 'warning';
  for (const p of periodic) {
    if (p.finding) findings.push({ severity: periodicSeverity, ...p.finding });
    used = used.concat(p.fresh.length ? p.fresh : p.latest ? [p.latest] : []);
  }

  // 2. Per-event and continuous Jira evidence.
  if (jiraCfg && jiraCfg.window_days === undefined) {
    const inScope = checkPerEventJira(control, jiraCfg, issues, today, defaultWindow, findings);
    used = used.concat(inScope);
    if (!inScope.length && control.frequency !== 'continuous') {
      findings.push({
        severity: 'warning',
        message: `No Jira tickets labelled ${labelText(jiraCfg.labels)} in the last ${defaultWindow} days, so there is nothing to test.`,
        refs: [],
      });
    }
  }

  // 3. Rules that join the two products.
  if (confCfg && confCfg.link_from_issue) {
    checkPostmortems(confCfg, issues, pages, today, findings);
    used = used.concat(pages.filter((p) => findings.some((f) => f.refs.some((r) => r.key === p.key))));
  }
  if (confCfg && confCfg.requires_owner) {
    checkPolicyPages(confCfg, pages, today, findings);
    used = used.concat(pages);
    if (!pages.length) {
      findings.push({ severity: 'gap', message: `No Confluence page labelled ${labelText(confCfg.labels)} was found.`, refs: [] });
    }
  }
  if (jiraCfg && jiraCfg.covers_register_vendors) {
    const reviews = issues.filter((i) => i.done && ageOf(i, today) !== null && ageOf(i, today) <= jiraCfg.window_days);
    checkVendorCoverage(pages, reviews, findings);
  }

  const hasGap = findings.some((f) => f.severity === 'gap');
  const hasWarning = findings.some((f) => f.severity === 'warning');
  const status = hasGap ? STATUS.GAP : hasWarning ? STATUS.PARTIAL : STATUS.PASS;

  const seen = new Set();
  const evidenceRefs = used
    .filter((it) => it && !seen.has(`${it.source}:${it.key}`) && seen.add(`${it.source}:${it.key}`))
    .sort((a, b) => String(b.evidenceDate || '').localeCompare(String(a.evidenceDate || '')))
    .map(ref);

  const problem = findings.find((f) => f.severity === 'gap') || findings.find((f) => f.severity === 'warning');
  const newest = evidenceRefs[0];
  const summary = problem
    ? problem.message
    : evidenceRefs.length
      ? `${evidenceRefs.length} piece${evidenceRefs.length === 1 ? '' : 's'} of evidence, newest ${newest.date || 'undated'}.`
      : 'No exceptions found.';

  return {
    id: control.id,
    name: control.name,
    soc2: control.soc2 || [],
    iso27001: control.iso27001 || [],
    frequency: control.frequency,
    status,
    summary,
    gapHint: control.gap_hint,
    findings,
    evidence: evidenceRefs,
  };
}

/** Check every control. Returns { today, counts, results }. */
function evaluateAll(controlsDoc, evidence, opts = {}) {
  const today = opts.today || todayUtc();
  const defaultWindowDays = opts.defaultWindowDays || controlsDoc.evidence_window_days_default || 90;
  const only = opts.controlIds && opts.controlIds.length ? new Set(opts.controlIds.map((c) => c.toUpperCase())) : null;
  const results = controlsDoc.controls
    .filter((c) => !only || only.has(c.id.toUpperCase()))
    .map((c) => evaluateControl(c, evidence, { today, defaultWindowDays }));
  const counts = { Pass: 0, Partial: 0, Gap: 0 };
  for (const r of results) counts[r.status] += 1;
  return { today, counts, results };
}

/** Every Jira and Confluence label the controls look at. */
function labelsFor(controlsDoc) {
  const jira = new Set();
  const confluence = new Set();
  for (const c of controlsDoc.controls) {
    ((c.evidence.jira && c.evidence.jira.labels) || []).forEach((l) => jira.add(l));
    ((c.evidence.confluence && c.evidence.confluence.labels) || []).forEach((l) => confluence.add(l));
  }
  return { jira: [...jira], confluence: [...confluence] };
}

module.exports = { evaluateControl, evaluateAll, labelsFor, STATUS };
