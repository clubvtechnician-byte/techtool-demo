// Shift codes and geometry. Times are minutes within the day; a shift that ends
// at or before its start crosses midnight and belongs to the day it started.
import { fmtTime } from './dates.js';

const DUTY_START = 360; // 06:00
const DAY = 1440;

const h = hour => hour * 60;

export const DEFAULT_SHIFT_CODES = [
  { code: 'A',  start: h(6),  end: h(14) },
  { code: 'A1', start: h(10), end: h(18) },
  { code: 'A2', start: h(12), end: h(20) },
  { code: 'A3', start: h(8),  end: h(16) },
  { code: 'A4', start: h(7),  end: h(15) },
  { code: 'B',  start: h(14), end: h(22) },
  { code: 'C2', start: h(18), end: h(2) },
  { code: 'C1', start: h(20), end: h(4) },
  { code: 'C',  start: h(22), end: h(6) },
];

export const WORK_CODE_ORDER = ['A', 'A1', 'A2', 'A3', 'A4', 'B', 'C', 'C1', 'C2'];

export const LEAVE_CODES = [
  { code: 'OFF',  label: 'Day-off' },
  { code: 'OFFB', label: 'Off bù' },
  { code: 'PH',   label: 'Public Holiday' },
  { code: 'PR',   label: 'Public Holiday remain' },
  { code: 'OL',   label: 'Off in lieu' },
  { code: 'PHC',  label: 'Public Holiday chính' },
  { code: 'BTr',  label: 'Business Trip/Bike tour/Outing' },
  { code: 'UP',   label: 'Unpay' },
  { code: 'AL',   label: 'Annual leave' },
];

export const REQUESTABLE_LEAVE = ['AL', 'OFF', 'OFFB', 'OL', 'UP'];

export function isLeave(code) {
  const c = String(code).trim();
  return LEAVE_CODES.some(l => l.code === c);
}

export function findShift(codes, code) {
  return codes.find(s => s.code === code);
}

// Offsets in minutes from 06:00 of the duty day; `to` is at most 1440.
export function dutyWindow(sc) {
  const from = (sc.start - DUTY_START + DAY) % DAY;
  const length = (sc.end - sc.start + DAY) % DAY || DAY;
  return { from, to: Math.min(from + length, DAY) };
}

const round2 = n => Math.round(n * 100) / 100;

export function barGeometry(sc) {
  const { from, to } = dutyWindow(sc);
  return { leftPct: round2((from / DAY) * 100), widthPct: round2(((to - from) / DAY) * 100) };
}

export function shiftState(sc, nowOffset) {
  const { from, to } = dutyWindow(sc);
  if (nowOffset >= to) return 'past';
  if (nowOffset >= from) return 'now';
  return 'next';
}

export function fmtRange(sc) {
  return `${fmtTime(sc.start)}–${fmtTime(sc.end)}`;
}
