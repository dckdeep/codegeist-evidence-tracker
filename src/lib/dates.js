'use strict';

// All dates are handled as UTC calendar days in YYYY-MM-DD form, so a check
// gives the same answer wherever the Forge function happens to run.

const DAY_MS = 24 * 60 * 60 * 1000;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})/;

/** Returns the calendar day of a date-like value as YYYY-MM-DD, or null. */
function toDay(value) {
  if (!value) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const text = String(value).trim();
  // A bare date, or a timestamp that starts with one (Jira writes
  // 2026-12-18T10:00:00.000+0000): keep the day as written.
  const m = ISO_DAY.exec(text);
  if (m) {
    const day = `${m[1]}-${m[2]}-${m[3]}`;
    const check = new Date(`${day}T00:00:00Z`);
    return Number.isNaN(check.getTime()) || check.toISOString().slice(0, 10) !== day ? null : day;
  }
  const parsed = new Date(text);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (positive when `to` is later). */
function daysBetween(from, to) {
  const a = toDay(from);
  const b = toDay(to);
  if (!a || !b) return null;
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY_MS);
}

function addDays(day, days) {
  const d = toDay(day);
  if (!d) return null;
  return new Date(Date.parse(`${d}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

function todayUtc() {
  return new Date().toISOString().slice(0, 10);
}

module.exports = { toDay, daysBetween, addDays, todayUtc };
