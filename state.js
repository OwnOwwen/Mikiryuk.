/* App state persisted in localStorage */

let state = loadState();

let toastTimer;

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "null");

    if (!saved || typeof saved !== "object") {
      return { ...DEFAULT_STATE };
    }

    const parsedAccounts = saved.accounts && typeof saved.accounts === "object" ? saved.accounts : {};
    const registeredUsers = Array.isArray(saved.registeredUsers)
      ? saved.registeredUsers
      : Object.entries(parsedAccounts).flatMap(([role, account]) => {
          if (!account || typeof account !== "object") {
            return [];
          }
          return [{ ...account, role }];
        });

    return {
      ...DEFAULT_STATE,
      ...saved,
      accounts: parsedAccounts,
      registeredUsers,
      bookings: Array.isArray(saved.bookings) ? saved.bookings : [],
      favorites: Array.isArray(saved.favorites) ? saved.favorites : [],
      requests: Array.isArray(saved.requests) ? saved.requests : [],
      appliedJobs: Array.isArray(saved.appliedJobs) ? saved.appliedJobs : [],
      chatThreads: saved.chatThreads && typeof saved.chatThreads === "object" ? saved.chatThreads : {},
      rescheduleRequests: Array.isArray(saved.rescheduleRequests) ? saved.rescheduleRequests : [],
      platformSettings: {
        ...DEFAULT_PLATFORM_SETTINGS,
        ...(saved.platformSettings || {})
      },
      availability: saved.availability && typeof saved.availability === "object" ? saved.availability : {},
      notifications: Array.isArray(saved.notifications) ? saved.notifications : [],
      quizAttempts: Array.isArray(saved.quizAttempts) ? saved.quizAttempts : []
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

function normalizeRequestEntry(request, fallbackTutorId = null) {
  const studentName = request?.studentName || currentAccount()?.name || "Siswa";
  const studentEmail = request?.studentEmail || currentAccount()?.email || "";
  const tutorId = request?.tutorId || fallbackTutorId || "";
  const tutorEmail = request?.tutorEmail || state.accounts.tutor?.email || "";

  return {
    id: request?.id || `req-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    studentName,
    studentEmail,
    tutorId,
    tutorEmail,
    subject: request?.subject || "Sesi tutoring",
    date: request?.date || "",
    time: request?.time || "",
    status: request?.status || "Baru",
    createdAt: request?.createdAt || new Date().toISOString()
  };
}

function syncRequestState() {
  if (!Array.isArray(state.requests)) {
    state.requests = [];
  }

  const tutorAccount = state.accounts.tutor;
  if (tutorAccount) {
    const tutorRequests = Array.isArray(tutorAccount.requests) ? tutorAccount.requests : [];
    const deduped = [...state.requests.filter((item) => item.tutorEmail === tutorAccount.email || item.tutorId === tutorAccount.id).map((item) => ({ ...item }))];

    tutorRequests.forEach((request) => {
      const matches = deduped.some((item) => item.id === request.id || (item.studentEmail === request.studentEmail && item.tutorEmail === request.tutorEmail && item.date === request.date && item.time === request.time));
      if (!matches) {
        deduped.push({ ...request, tutorEmail: request.tutorEmail || tutorAccount.email, tutorId: request.tutorId || tutorAccount.id });
      }
    });

    tutorAccount.requests = deduped;
    state.requests = deduped.concat(
      state.requests.filter((item) => !(item.tutorEmail === tutorAccount.email || item.tutorId === tutorAccount.id))
    );
  }
}

function saveState() {
  try {
    syncRequestState();
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Prototype tetap berjalan jika localStorage tidak tersedia.
  }
}

function upsertRegisteredAccount(role, account) {
  if (!role || !account || !account.email) {
    return;
  }

  const email = String(account.email).trim().toLowerCase();
  const nextAccount = { ...account, email };

  state.accounts[role] = nextAccount;
  state.registeredUsers = Array.isArray(state.registeredUsers) ? state.registeredUsers : [];
  const existingIndex = state.registeredUsers.findIndex((item) => item.role === role && String(item.email || "").trim().toLowerCase() === email);

  if (existingIndex >= 0) {
    state.registeredUsers[existingIndex] = { ...state.registeredUsers[existingIndex], ...nextAccount, role };
  } else {
    state.registeredUsers.push({ ...nextAccount, role });
  }

  saveState();
}

function currentAccount() {
  if (!state.currentRole) {
    return null;
  }

  return state.accounts[state.currentRole] || null;
}
