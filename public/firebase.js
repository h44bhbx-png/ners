import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, get, set, update, push, onValue } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";
import { getAuth, signInAnonymously, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCI6xXOA1e7q6NK6Lay9gRgA76gZ-_eXIk",
  authDomain: "emergency-566a5.firebaseapp.com",
  databaseURL: "https://emergency-566a5-default-rtdb.firebaseio.com",
  projectId: "emergency-566a5",
  storageBucket: "emergency-566a5.firebasestorage.app",
  messagingSenderId: "851340389453",
  appId: "1:851340389453:web:2d5b54fc99b04c7b2e0004"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getDatabase(app);

export function ensureAuth() {
  return new Promise((resolve, reject) => {
    onAuthStateChanged(auth, u => u ? resolve(u) : signInAnonymously(auth).catch(reject));
  });
}

const keyOf = (phone) => String(phone).replace(/\D/g, "");
const DAYS = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];

// ---------- الخفارات ----------
export function buildShifts(count = 24, normalHours = 12) {
  const start = new Date(Date.UTC(2026, 11, 10));
  const out = [];
  for (let i = 0; i < count; i++) {
    const d = new Date(start);
    d.setUTCDate(start.getUTCDate() + 4 * i);
    const iso = d.toISOString().slice(0, 10);
    const fri = d.getUTCDay() === 5;
    out.push({ date: iso, dayName: DAYS[d.getUTCDay()], hours: fri ? 24 : normalHours, fullDay: fri });
  }
  return out;
}

// ---------- الموظفون ----------
export async function requestAccess(name, dept, phone) {
  await ensureAuth();
  const key = keyOf(phone);
  await update(ref(db, "users/" + key), { name, dept, phone: key, status: "pending", requestedAt: Date.now() });
  return key;
}

export async function checkAccess(phone) {
  await ensureAuth();
  const s = await get(ref(db, "users/" + keyOf(phone)));
  return s.exists() ? { key: keyOf(phone), ...s.val() } : null;
}

export async function watchUsers(cb) {
  await ensureAuth();
  return onValue(ref(db, "users"), s => cb(s.val() || {}));
}

export async function setUserStatus(key, status) {
  await ensureAuth();
  return update(ref(db, "users/" + key), { status });
}

// ---------- الإجازات ----------
export async function requestLeave({ uid, name, type, shiftDate }) {
  await ensureAuth();
  const all = (await get(ref(db, "leaves"))).val() || {};
  const list = Object.values(all).filter(l => l.status !== "rejected");
  const month = shiftDate.slice(0, 7);
  if (list.some(l => l.uid === uid && l.month === month)) throw new Error("لديك إجازة في هذا الشهر");
  if (list.some(l => l.shiftDate === shiftDate && l.status === "approved")) throw new Error("هذه الخفارة محجوزة");
  if (list.some(l => l.shiftDate === shiftDate && l.status === "pending")) throw new Error("هذه الخفارة بانتظار موافقة مسؤول");
  const r = push(ref(db, "leaves"));
  await set(r, { uid, name, type, shiftDate, month, status: "pending", createdAt: Date.now() });
}

export async function watchLeaves(cb) {
  await ensureAuth();
  return onValue(ref(db, "leaves"), s => cb(s.val() || {}));
}

export async function setLeaveStatus(id, status) {
  await ensureAuth();
  return update(ref(db, "leaves/" + id), { status });
}

// ---------- الأسرة ----------
export async function saveBedPlan(dept, plan) {
  await ensureAuth();
  return set(ref(db, "beds/" + dept), plan);
}

export function distributeBeds(staffKeys, bedCount = 20) {
  const n = staffKeys.length;
  if (!n) return {};
  const base = Math.floor(bedCount / n), extra = bedCount % n;
  const out = {};
  let bed = 1;
  staffKeys.forEach((k, i) => {
    const size = base + (i < extra ? 1 : 0);
    out[k] = Array.from({ length: size }, () => bed++);
  });
  return out;
}

// ---------- تقسيم الشفت ----------
export function buildSlots(staffKeys, hours, perSlot, start = 8, len = 24) {
  if (!staffKeys.length || hours < 1) return [];
  const k = Math.min(perSlot, staffKeys.length);
  const count = Math.ceil(len / hours);
  const out = [];
  for (let i = 0; i < count; i++) {
    const a = start + i * hours, b = Math.min(a + hours, start + len);
    out.push({
      from: a % 24, to: b % 24,
      staff: Array.from({ length: k }, (_, j) => staffKeys[(i * k + j) % staffKeys.length])
    });
  }
  return out;
}

// ---------- الشكاوى ----------
export async function sendComplaint({ kind, text, anonymous, uid, name }) {
  await ensureAuth();
  return push(ref(db, "complaints"), {
    kind, text, anonymous: !!anonymous,
    by: anonymous ? null : name,
    uid: anonymous ? null : uid,
    status: "received", createdAt: Date.now()
  });
}

export async function watchComplaints(cb) {
  await ensureAuth();
  return onValue(ref(db, "complaints"), s => cb(s.val() || {}));
}

export async function setComplaintStatus(id, status) {
  await ensureAuth();
  return update(ref(db, "complaints/" + id), { status });
}

// ---------- التبليغات ----------
export async function publishAnnouncement({ body, target, authorName }) {
  await ensureAuth();
  return push(ref(db, "announcements"), { body, target, authorName, createdAt: Date.now() });
}

export async function watchAnnouncements(cb) {
  await ensureAuth();
  return onValue(ref(db, "announcements"), s => cb(s.val() || {}));
}
