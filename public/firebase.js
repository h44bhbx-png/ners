import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getDatabase, ref, get, set, update, push, onValue } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-database.js";

const firebaseConfig = {
  apiKey: "AIzaSyCI6xXOA1e7q6NK6Lay9gRgA76gZ-_eXIk",
  authDomain: "emergency-566a5.firebaseapp.com",
  databaseURL: "https://emergency-566a5-default-rtdb.firebaseio.com",
  projectId: "emergency-566a5",
  storageBucket: "emergency-566a5.firebasestorage.app",
  messagingSenderId: "851340389453",
  appId: "1:851340389453:web:2d5b54fc99b04c7b2e0004"
};

const db = getDatabase(initializeApp(firebaseConfig));
const keyOf = (phone) => String(phone).replace(/\D/g, "");

// ---------- الخفارات: الخميس 10 ديسمبر 2026 ثم كل 4 أيام، والجمعة 24 ساعة ----------
const DAYS = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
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

// ---------- طلبات الدخول للموظفين ----------
export async function requestAccess(name, dept, phone) {
  const key = keyOf(phone);
  await update(ref(db, "users/" + key), { name, dept, phone: key, status: "pending", requestedAt: Date.now() });
  return key;
}

export async function checkAccess(phone) {
  const s = await get(ref(db, "users/" + keyOf(phone)));
  return s.exists() ? { key: keyOf(phone), ...s.val() } : null;
}

export function watchUsers(cb) {
  return onValue(ref(db, "users"), s => cb(s.val() || {}));
}

export function setUserStatus(key, status) {
  return update(ref(db, "users/" + key), { status });
}

// ---------- الإجازات: نوع واحد، إجازة واحدة للموظف في الشهر، والخفارة المحجوزة لا تتكرر ----------
export async function requestLeave({ uid, name, type, shiftDate }) {
  const all = (await get(ref(db, "leaves"))).val() || {};
  const list = Object.values(all).filter(l => l.status !== "rejected");
  const month = shiftDate.slice(0, 7);
  if (list.some(l => l.uid === uid && l.month === month)) throw new Error("لديك إجازة في هذا الشهر");
  if (list.some(l => l.shiftDate === shiftDate)) throw new Error("هذه الخفارة محجوزة");
  const r = push(ref(db, "leaves"));
  await set(r, { uid, name, type, shiftDate, month, status: "pending", createdAt: Date.now() });
}

export function watchLeaves(cb) {
  return onValue(ref(db, "leaves"), s => cb(s.val() || {}));
}

export function setLeaveStatus(id, status) {
  return update(ref(db, "leaves/" + id), { status });
}

// ---------- الشكاوى والملاحظات ----------
export function sendComplaint({ kind, text, anonymous, uid, name }) {
  return push(ref(db, "complaints"), {
    kind, text, anonymous: !!anonymous,
    by: anonymous ? null : name,
    uid: anonymous ? null : uid,
    status: "received", createdAt: Date.now()
  });
}

export function watchComplaints(cb) {
  return onValue(ref(db, "complaints"), s => cb(s.val() || {}));
}

export function setComplaintStatus(id, status) {
  return update(ref(db, "complaints/" + id), { status });
}

// ---------- التبليغات ----------
export function publishAnnouncement({ body, target, authorName }) {
  return push(ref(db, "announcements"), { body, target, authorName, createdAt: Date.now() });
}

export function watchAnnouncements(cb) {
  return onValue(ref(db, "announcements"), s => cb(s.val() || {}));
}
