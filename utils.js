/* Small helper functions (formatting, escaping, dates) */

function escapeHtml(value = "") {
  const entities = {
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;"
  };

  return String(value).replace(/[&<>"']/g, (character) => entities[character]);
}

function formatMoney(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0
  })
    .format(value || 0)
    .replace("IDR", "Rp");
}

function formatDate(value) {
  if (!value) {
    return "Belum ditentukan";
  }

  const date = new Date(`${value}T00:00:00`);

  if (Number.isNaN(date.getTime())) {
    return String(value);
  }

  return new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric"
  }).format(date);
}

function calculateSessionAmounts(price, feePercent = state.platformSettings.platformFeePercent) {
  const sessionPrice = Math.max(0, Number(price) || 0);
  const platformFee = Math.round(sessionPrice * (Number(feePercent) || 0) / 100);

  return {
    price: sessionPrice,
    platformFee,
    tutorEarnings: sessionPrice - platformFee,
    studentTotal: sessionPrice
  };
}

function sessionAmounts(booking) {
  const amounts = calculateSessionAmounts(
    booking.price,
    booking.platformFeePercent ?? state.platformSettings.platformFeePercent
  );

  return {
    ...amounts,
    platformFee: Number.isFinite(Number(booking.platformFee))
      ? Number(booking.platformFee)
      : amounts.platformFee,
    tutorEarnings: Number.isFinite(Number(booking.tutorEarnings))
      ? Number(booking.tutorEarnings)
      : amounts.tutorEarnings,
    studentTotal: Number.isFinite(Number(booking.studentTotal))
      ? Number(booking.studentTotal)
      : amounts.studentTotal
  };
}

function feeBreakdownMarkup(price, feePercent = state.platformSettings.platformFeePercent) {
  const amounts = calculateSessionAmounts(price, feePercent);

  return `
    <p style="margin: 0 0 10px; font-size: 0.72rem; color: var(--muted); line-height: 1.5; letter-spacing: 0.01em;">
      Biaya platform dipotong dari penghasilan tutor. Siswa membayar harga sesi yang ditampilkan.
    </p>
    <dl class="fee-breakdown">
      <div><dt>Harga sesi</dt><dd>${formatMoney(amounts.price)}</dd></div>
      <div><dt>Biaya platform (${Number(feePercent)}%)</dt><dd>${formatMoney(amounts.platformFee)}</dd></div>
      <div><dt>Penghasilan tutor</dt><dd>${formatMoney(amounts.tutorEarnings)}</dd></div>
      <div class="fee-total"><dt>Total dibayar siswa</dt><dd>${formatMoney(amounts.studentTotal)}</dd></div>
    </dl>
  `;
}

function canAccessBooking(booking) {
  const account = currentAccount();

  if (!booking || !account) return false;
  if (state.currentRole === "admin") return true;
  if (state.currentRole === "student") {
    return booking.studentEmail === account.email;
  }
  return state.currentRole === "tutor" && booking.tutorEmail === account.email;
}

async function apiRequest(path, options = {}) {
  const headers = new Headers(options.headers || {});
  let body = options.body;

  if (state.apiToken) headers.set("Authorization", `Bearer ${state.apiToken}`);
  if (body !== undefined && typeof body !== "string") {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(body);
  }

  const response = await fetch(path, { ...options, headers, body });
  const contentType = response.headers.get("content-type") || "";

  if (!response.ok) {
    let message = "Permintaan tidak dapat diproses.";

    if (contentType.includes("application/json")) {
      const errorBody = await response.json().catch(() => null);
      if (errorBody && errorBody.error) {
        message = errorBody.error;
      }
    } else {
      const text = await response.text().catch(() => "");
      if (response.status === 404 || response.status === 405) {
        message = "Layanan API tidak tersedia pada server ini.";
      } else if (text && text.length < 200 && !text.trim().startsWith("<")) {
        message = text.trim();
      }
    }

    throw new Error(message);
  }

  return contentType.includes("application/json")
    ? await response.json()
    : await response.blob();
}

async function refreshApiState() {
  const snapshot = await apiRequest("/api/bootstrap");
  state.currentRole = snapshot.account.role;
  state.accounts[snapshot.account.role] = snapshot.account;
  state.platformSettings = snapshot.platformSettings;
  state.bookings = snapshot.bookings;

  if (snapshot.account.role === "admin" && Array.isArray(snapshot.accounts)) {
    state.registeredUsers = snapshot.accounts;
    try {
      const overview = await apiRequest("/api/admin/overview");
      state.registeredUsers = overview.accounts || snapshot.accounts;
      state.adminStats = overview.stats || null;
      state.bookings = overview.bookings || snapshot.bookings;
    } catch {
      // Fallback to bootstrap snapshot
    }
  }

  saveState();
  return snapshot;
}

function replaceBooking(booking) {
  const index = state.bookings.findIndex((item) => item.id === booking.id);
  if (index < 0) state.bookings.unshift(booking);
  else state.bookings[index] = booking;
}

function formatTimestamp(value) {
  if (!value) return "Belum tersedia";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Belum tersedia";

  return new Intl.DateTimeFormat("id-ID", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

function dateOffset(days) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

function initials(name = "") {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join("")
    .toUpperCase();
}

function ensureAccountIds() {
  if (state.accounts.student && !state.accounts.student.id) {
    state.accounts.student.id = `student-${String(state.accounts.student.email || "student").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  }

  if (state.accounts.tutor && !state.accounts.tutor.id) {
    state.accounts.tutor.id = `tutor-${String(state.accounts.tutor.email || "tutor").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  }
}

function getRecommendationProfiles() {
  ensureAccountIds();

  const realProfiles = [];

  if (state.accounts.tutor) {
    realProfiles.push({
      id: state.accounts.tutor.id || `tutor-${String(state.accounts.tutor.email || "tutor").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      name: state.accounts.tutor.name || "Tutor",
      initials: initials(state.accounts.tutor.name || "Tutor"),
      subject: state.accounts.tutor.subject || "Tutor",
      levels: state.accounts.tutor.level || "Semua level",
      modes: Array.isArray(state.accounts.tutor.mode)
        ? state.accounts.tutor.mode
        : [String(state.accounts.tutor.mode || "Online")],
      city: state.accounts.tutor.city || "Akun terdaftar",
      rating: Number(state.accounts.tutor.rating) || 4.9,
      reviews: Number(state.accounts.tutor.reviews) || 1,
      rate: Number(state.accounts.tutor.rate) || 0,
      badge: "Akun terdaftar",
      color: "mint",
      bio: state.accounts.tutor.bio || "Tutor yang sudah terdaftar di MikirYuk.",
      tags: [state.accounts.tutor.subject || "Tutor", "Akun asli"],
      recordType: "tutor",
      role: "Tutor"
    });
  }

  return [...TUTORS, ...realProfiles].filter((profile, index, list) => {
    const firstMatch = list.findIndex((item) => item.id === profile.id);
    return firstMatch === index;
  });
}

function findTutorProfileById(tutorId) {
  const tutorProfile = TUTORS.find((item) => item.id === tutorId);
  if (tutorProfile) {
    return tutorProfile;
  }

  const accountTutor = state.accounts.tutor;
  if (accountTutor && (accountTutor.id === tutorId || `tutor-${String(accountTutor.email || "tutor").toLowerCase().replace(/[^a-z0-9]+/g, "-")}` === tutorId)) {
    return {
      id: accountTutor.id || `tutor-${String(accountTutor.email || "tutor").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      name: accountTutor.name,
      initials: initials(accountTutor.name || "Tutor"),
      subject: accountTutor.subject || "Tutor",
      levels: accountTutor.level || "Semua level",
      modes: Array.isArray(accountTutor.mode) ? accountTutor.mode : [String(accountTutor.mode || "Online")],
      city: accountTutor.city || "Akun terdaftar",
      rating: Number(accountTutor.rating) || 4.9,
      reviews: Number(accountTutor.reviews) || 1,
      rate: Number(accountTutor.rate) || 0,
      badge: "Akun terdaftar",
      color: "mint",
      bio: accountTutor.bio || "Tutor yang sudah terdaftar di MikirYuk.",
      tags: [accountTutor.subject || "Tutor", "Akun asli"],
      recordType: "tutor"
    };
  }

  const accountStudent = state.accounts.student;
  if (accountStudent && (accountStudent.id === tutorId || `student-${String(accountStudent.email || "student").toLowerCase().replace(/[^a-z0-9]+/g, "-")}` === tutorId)) {
    return {
      id: accountStudent.id || `student-${String(accountStudent.email || "student").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      name: accountStudent.name,
      initials: initials(accountStudent.name || "Murid"),
      subject: "Murid aktif",
      levels: accountStudent.level || "Siswa",
      modes: ["Online"],
      city: "Akun terdaftar",
      rating: 5,
      reviews: 1,
      rate: 0,
      badge: "Akun asli",
      color: "purple",
      bio: accountStudent.goal || "Siswa yang sudah pernah login ke MikirYuk.",
      tags: ["Murid", "Akun asli"],
      recordType: "student"
    };
  }

  return null;
}
