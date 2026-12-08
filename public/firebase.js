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

const DAYS = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];

// ---------- الخفارات: الخميس 10 ديسمبر 2026 ثم كل 4 أيام، والجمعة 24 ساعة ----------
// shiftHours: مدة الخفارة العادية يحددها المسؤول (افتراضي 12)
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

// المسؤول فقط: يُستدعى بعد التحقق من جلسة المسؤول في الخادم
export function setUserStatus(key, status) {
  return update(ref(db, "users/" + key), { status });
}

// ---------- الإجازات: الحجز يبقى "بانتظار الموافقة" حتى يوافق المسؤول ----------
// الخفارة تُعتبر محجوزة فقط إذا كانت الحالة approved
export async function requestLeave({ uid, name, type, shiftDate }) {
  const all = (await get(ref(db, "leaves"))).val() || {};
  const list = Object.values(all).filter(l => l.status !== "rejected");
  const month = shiftDate.slice(0, 7);
  if (list.some(l => l.uid === uid && l.month === month)) throw new Error("لديك إجازة في هذا الشهر");
  if (list.some(l => l.shiftDate === shiftDate && l.status === "approved")) throw new Error("هذه الخفارة محجوزة");
  if (list.some(l => l.shiftDate === shiftDate && l.status === "pending")) throw new Error("هذه الخفارة بانتظار موافقة مسؤول");
  const r = push(ref(db, "leaves"));
  await set(r, { uid, name, type, shiftDate, month, status: "pending", createdAt: Date.now() });
}

export function watchLeaves(cb) {
  return onValue(ref(db, "leaves"), s => cb(s.val() || {}));
}

export function setLeaveStatus(id, status) {
  return update(ref(db, "leaves/" + id), { status });
}

// ---------- توزيع الأسرة (1 إلى 20) للباطنية رجال ونساء ----------
// يحفظ في beds/{dept}/{session}: قائمة الموظفين وأرقام الأسرة لكل موظف
export function saveBedPlan(dept, plan) {
  return set(ref(db, "beds/" + dept), plan);
}

export function watchBedPlan(dept, cb) {
  return onValue(ref(db, "beds/" + dept), s => cb(s.val() || null));
}

// توزيع عادل: يقسم 20 سريراً على n موظفاً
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

// ---------- تقسيم الشفت حسب اختيار المسؤول ----------
// hours: مدة الفترة، perSlot: عدد الموظفين بكل فترة، start: بداية الخفارة، len: 12 أو 24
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
