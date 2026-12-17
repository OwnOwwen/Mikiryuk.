/* Form handlers and account/booking/job actions */

async function handleRegistration(form) {
  const role = form.dataset.role;
  const data = Object.fromEntries(new FormData(form).entries());
  const name = String(data.name || "").trim();
  const email = String(data.email || "").trim().toLowerCase();
  const terms = form.elements.terms;

  if (!name || !email) {
    showFormError(form, "Nama dan email wajib diisi.");
    return;
  }

  if (!terms || !terms.checked) {
    showFormError(form, "Kamu perlu menyetujui ketentuan MikirYuk.");
    return;
  }

  if (role === "student") {
    data.goal = String(data.goal || "").trim();
  } else {
    const rate = Number(data.rate || 0);

    if (rate < state.platformSettings.minimumSessionPrice) {
      showFormError(
        form,
        `Tarif minimum per sesi adalah ${formatMoney(state.platformSettings.minimumSessionPrice)}.`
      );
      return;
    }
    data.rate = rate;
  }

  try {
    const editing = state.currentRole === role && state.apiToken;
    const result = await apiRequest(editing ? "/api/profile" : "/api/auth/register", {
      method: editing ? "PUT" : "POST",
      body: { ...data, role, name, email }
    });
    if (result.token) state.apiToken = result.token;
    state.currentRole = role;
    state.accounts[role] = result.account;
    saveState();
    try {
      await refreshApiState();
    } catch {
      // Keep the newly registered session if bootstrap fails on a cold serverless instance.
    }
    closeModal();
    go(role === "student" ? "dashboard-siswa" : "dashboard-tutor");
    showToast(role === "student" ? "Akun siswa berhasil disimpan." : "Profil tutor berhasil disimpan.");
  } catch (error) {
    showFormError(form, error.message);
  }
}

function setupTutorRateValidation() {
  const input = document.getElementById("tutor-rate");

  if (!input) return;

  const validate = () => {
    const minimum = Number(input.min) || state.platformSettings.minimumSessionPrice;
    const message = input.value && Number(input.value) < minimum
      ? `Tarif minimum per sesi adalah ${formatMoney(minimum)}.`
      : "";
    const error = input.form.querySelector("[data-form-error]");

    input.setCustomValidity(message);

    if (message) {
      showFormError(input.form, message);
    } else if (error?.textContent.startsWith("Tarif minimum per sesi adalah ")) {
      error.textContent = "";
    }
  };

  input.addEventListener("input", validate);
  validate();
}

async function handleLogin(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  const role = String(data.role || "student");
  const email = String(data.email || "").trim().toLowerCase();
  const password = String(data.password || "");
  if (!password) {
    showFormError(form, "Password wajib diisi.");
    return;
  }

  if (role === "admin" && (email !== "admin" || password !== "1234")) {
    showFormError(form, "Invalid administrator credentials. Please try again.");
    return;
  }

  try {
    const result = await apiRequest("/api/auth/login", {
      method: "POST",
      body: { role, email, password }
    });
    state.apiToken = result.token;
    state.currentRole = role;
    state.accounts[role] = result.account;
    await refreshApiState();
    closeModal();
    go(role === "student" ? "dashboard-siswa" : role === "admin" ? "dashboard-admin" : "dashboard-tutor");
    showToast("Berhasil masuk ke MikirYuk.");
  } catch (error) {
    showFormError(form, error.message);
  }
}

async function handleBooking(form) {
  const student = currentAccount();

  if (!student || state.currentRole !== "student") {
    openLoginModal("student");
    return;
  }

  const data = Object.fromEntries(new FormData(form).entries());
  const tutorId = form.dataset.tutorId;
  const tutor = findTutorProfileById(tutorId) || TUTORS.find((item) => item.id === tutorId);

  if (!tutor) {
    showFormError(form, "Tutor yang dipilih tidak ditemukan.");
    return;
  }

  if (!data.date || !data.time) {
    showFormError(form, "Lengkapi tanggal dan waktu sesi.");
    return;
  }

  const tutorRate = Number(tutor.rate) || 0;

  if (tutorRate < state.platformSettings.minimumSessionPrice) {
    showFormError(
      form,
      `Tutor ini belum memenuhi tarif minimum ${formatMoney(state.platformSettings.minimumSessionPrice)}.`
    );
    return;
  }

  try {
    const result = await apiRequest("/api/bookings", {
      method: "POST",
      body: { tutorId, price: tutorRate, date: String(data.date), time: String(data.time), note: String(data.note || "").trim() }
    });
    replaceBooking(result.booking);

    const requestEntry = normalizeRequestEntry({
      id: `request-${result.booking.id}`,
      tutorId: result.booking.tutorId,
      tutorEmail: result.booking.tutorEmail,
      studentName: result.booking.studentName,
      studentEmail: result.booking.studentEmail,
      subject: result.booking.subject,
      date: result.booking.date,
      time: result.booking.time,
      status: "Baru"
    }, result.booking.tutorId);

    state.requests = Array.isArray(state.requests) ? state.requests : [];
    const existingIndex = state.requests.findIndex((item) => item.id === requestEntry.id || (item.studentEmail === requestEntry.studentEmail && item.tutorEmail === requestEntry.tutorEmail && item.date === requestEntry.date && item.time === requestEntry.time));

    if (existingIndex >= 0) {
      state.requests[existingIndex] = { ...state.requests[existingIndex], ...requestEntry };
    } else {
      state.requests.unshift(requestEntry);
    }

    const tutorAccount = state.accounts.tutor;
    if (tutorAccount) {
      const tutorRequests = Array.isArray(tutorAccount.requests) ? tutorAccount.requests : [];
      const requestExists = tutorRequests.some((item) => item.id === requestEntry.id || (item.studentEmail === requestEntry.studentEmail && item.tutorEmail === requestEntry.tutorEmail && item.date === requestEntry.date && item.time === requestEntry.time));

      if (!requestExists) {
        tutorAccount.requests = [requestEntry, ...tutorRequests];
      }
    }

    saveState();
    closeModal();
    renderRoute();
    showToast("Permintaan sesi berhasil dikirim.");
  } catch (error) {
    showFormError(form, error.message);
  }
}

async function handlePlatformSettings(form) {
  if (state.currentRole !== "admin") {
    showFormError(form, "Hanya administrator yang dapat mengubah pengaturan platform.");
    return;
  }

  const data = Object.fromEntries(new FormData(form).entries());
  const minimumSessionPrice = Number(data.minimumSessionPrice);
  const platformFeePercent = Number(data.platformFeePercent);

  if (!Number.isFinite(minimumSessionPrice) || minimumSessionPrice < 1) {
    showFormError(form, "Tarif minimum harus lebih besar dari Rp0.");
    return;
  }

  if (!Number.isFinite(platformFeePercent) || platformFeePercent < 0 || platformFeePercent > 100) {
    showFormError(form, "Biaya platform harus berada di antara 0% dan 100%.");
    return;
  }

  try {
    const result = await apiRequest("/api/platform-settings", {
      method: "PUT",
      body: { minimumSessionPrice, platformFeePercent }
    });
    state.platformSettings = result.platformSettings;
    saveState();
    renderRoute();
    showToast("Pengaturan platform berhasil disimpan.");
  } catch (error) {
    showFormError(form, error.message);
  }
}

async function startSession(sessionId) {
  const booking = state.bookings.find((item) => item.id === sessionId);

  if (!canAccessBooking(booking) || state.currentRole !== "tutor") {
    showToast("Sesi ini tidak dapat diakses oleh akunmu.", "error");
    return;
  }

  if (booking.status !== "Terjadwal" && booking.status !== "Menunggu konfirmasi") {
    showToast("Sesi ini tidak dapat dimulai.", "error");
    return;
  }

  try {
    const result = await apiRequest(`/api/bookings/${encodeURIComponent(sessionId)}/start`, { method: "POST", body: {} });
    replaceBooking(result.booking);
    saveState();
    renderRoute();
    showToast("Sesi ditandai sedang berlangsung.");
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function completeSession(sessionId) {
  const booking = state.bookings.find((item) => item.id === sessionId);

  if (!canAccessBooking(booking) || state.currentRole !== "tutor") {
    showToast("Sesi ini tidak dapat diakses oleh akunmu.", "error");
    return;
  }

  if (booking.status !== "Berlangsung") {
    showToast("Mulai sesi sebelum menandainya selesai.", "error");
    return;
  }

  try {
    const result = await apiRequest(`/api/bookings/${encodeURIComponent(sessionId)}/complete`, {
      method: "POST",
      body: { confirmed: true }
    });
    replaceBooking(result.booking);
    saveState();
    closeModal();
    renderRoute();
    showToast("Sesi selesai. Siswa kini dapat memberi ulasan.");
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function submitSessionReview(form) {
  const booking = state.bookings.find((item) => item.id === form.dataset.sessionId);
  const account = currentAccount();
  const data = Object.fromEntries(new FormData(form).entries());
  const rating = Number(data.rating);

  if (state.currentRole !== "student" || !canAccessBooking(booking)) {
    showFormError(form, "Hanya siswa pada sesi ini yang dapat memberi ulasan.");
    return;
  }

  if (!booking || booking.status !== "Selesai") {
    showFormError(form, "Ulasan tersedia setelah sesi selesai.");
    return;
  }

  if (booking.review) {
    showFormError(form, "Ulasan untuk sesi ini sudah pernah dikirim.");
    return;
  }

  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    showFormError(form, "Pilih rating antara 1 dan 5 bintang.");
    return;
  }

  try {
    const result = await apiRequest(`/api/bookings/${encodeURIComponent(booking.id)}/review`, {
      method: "POST",
      body: { rating, comment: String(data.comment || "").trim() }
    });
    replaceBooking(result.booking);
    saveState();
    closeModal();
    renderRoute();
    showToast("Terima kasih, ulasanmu berhasil dikirim.");
  } catch (error) {
    showFormError(form, error.message);
  }
}

function normalizeRescheduleRequest(request = {}) {
  return {
    id: request.id || `rs-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`,
    bookingId: request.bookingId,
    requestedBy: request.requestedBy || "student",
    approvals: Array.isArray(request.approvals) ? request.approvals : [],
    proposedDate: request.proposedDate || "",
    proposedTime: request.proposedTime || "",
    previousDate: request.previousDate || "",
    previousTime: request.previousTime || "",
    status: request.status || "pending",
    createdAt: request.createdAt || new Date().toISOString()
  };
}

function submitRescheduleRequest(form) {
  const booking = state.bookings.find((item) => item.id === form.dataset.sessionId);
  const account = currentAccount();

  if (!booking || !account) {
    showToast("Sesi tidak ditemukan atau kamu belum masuk.", "error");
    return;
  }

  if (!canAccessBooking(booking)) {
    showToast("Kamu tidak memiliki akses untuk mengajukan perubahan jadwal.", "error");
    return;
  }

  const nextDate = String(form.elements.date?.value || "").trim();
  const nextTime = String(form.elements.time?.value || "").trim();

  if (!nextDate || !nextTime) {
    showFormError(form, "Pilih tanggal dan waktu baru untuk jadwal sesi.");
    return;
  }

  const pending = state.rescheduleRequests.find((item) => item.bookingId === booking.id && item.status === "pending");

  const request = normalizeRescheduleRequest({
    id: pending?.id || undefined,
    bookingId: booking.id,
    requestedBy: account.role,
    approvals: pending?.approvals || [],
    proposedDate: nextDate,
    proposedTime: nextTime,
    previousDate: booking.date,
    previousTime: booking.time,
    status: "pending",
    createdAt: pending?.createdAt || new Date().toISOString()
  });

  if (!pending) {
    request.approvals = [account.role];
  } else if (!request.approvals.includes(account.role)) {
    request.approvals.push(account.role);
  }

  const existingIndex = state.rescheduleRequests.findIndex((item) => item.bookingId === booking.id && item.status === "pending");
  if (existingIndex >= 0) {
    state.rescheduleRequests[existingIndex] = request;
  } else {
    state.rescheduleRequests.unshift(request);
  }

  saveState();
  closeModal();
  renderRoute();
  showToast("Pengajuan ganti jadwal terkirim. Menunggu persetujuan kedua pihak.");
}

function approveReschedule(requestId) {
  const request = state.rescheduleRequests.find((item) => item.id === requestId);
  const booking = request ? state.bookings.find((item) => item.id === request.bookingId) : null;
  const account = currentAccount();

  if (!request || !booking || !account) {
    showToast("Permintaan jadwal tidak ditemukan.", "error");
    return;
  }

  if (!canAccessBooking(booking) || (account.role !== "student" && account.role !== "tutor")) {
    showToast("Kamu tidak dapat menyetujui perubahan jadwal ini.", "error");
    return;
  }

  if (!request.approvals.includes(account.role)) {
    request.approvals.push(account.role);
  }

  const approvalSet = new Set(request.approvals);
  if (approvalSet.has("student") && approvalSet.has("tutor")) {
    booking.date = request.proposedDate;
    booking.time = request.proposedTime;
    request.status = "approved";
    state.rescheduleRequests = state.rescheduleRequests.filter((item) => item.id !== request.id);
    saveState();
    renderRoute();
    showToast("Jadwal berhasil diubah setelah persetujuan kedua pihak.");
    return;
  }

  saveState();
  renderRoute();
  showToast("Persetujuan kamu sudah tercatat. Tunggu persetujuan pihak lain.");
}

async function handleSessionDocumentation(form) {
  const booking = state.bookings.find((item) => item.id === form.dataset.sessionId);
  const input = form.elements.documents;
  const files = Array.from(input.files || []);
  const allowedTypes = {
    png: ["image/png"],
    jpg: ["image/jpeg"],
    jpeg: ["image/jpeg"],
    gif: ["image/gif"],
    webp: ["image/webp"],
    mp4: ["video/mp4"],
    webm: ["video/webm"],
    mov: ["video/quicktime"],
    pdf: ["application/pdf"],
    doc: ["application/msword"],
    docx: ["application/vnd.openxmlformats-officedocument.wordprocessingml.document"],
    ppt: ["application/vnd.ms-powerpoint"],
    pptx: ["application/vnd.openxmlformats-officedocument.presentationml.presentation"],
    txt: ["text/plain"],
    zip: ["application/zip", "application/x-zip-compressed"]
  };

  if (!canAccessBooking(booking) || !booking || booking.status !== "Selesai") {
    showFormError(form, "Dokumentasi hanya tersedia bagi peserta sesi yang sudah selesai.");
    return;
  }

  if (!files.length) {
    showFormError(form, "Pilih setidaknya satu file untuk diunggah.");
    return;
  }

  if (files.length > 5) {
    showFormError(form, "Unggah maksimal 5 file sekaligus.");
    return;
  }

  if (files.some((file) => file.size > 2 * 1024 * 1024)) {
    showFormError(form, "Ukuran setiap file maksimal 2 MB.");
    return;
  }

  if (files.some((file) => {
    const extension = file.name.split(".").pop().toLowerCase();
    return !allowedTypes[extension] || (file.type && !allowedTypes[extension].includes(file.type));
  })) {
    showFormError(form, "Gunakan gambar, rekaman video, PDF, dokumen Office, TXT, atau ZIP.");
    return;
  }

  try {
    const uploads = await Promise.all(files.map((file) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve({
        name: file.name,
        type: file.type || allowedTypes[file.name.split(".").pop().toLowerCase()][0],
        dataBase64: String(reader.result).split(",")[1]
      });
      reader.onerror = () => reject(new Error("File tidak dapat dibaca."));
      reader.readAsDataURL(file);
    })));

    const result = await apiRequest(`/api/bookings/${encodeURIComponent(booking.id)}/documents`, {
      method: "POST",
      body: { files: uploads }
    });
    replaceBooking(result.booking);
    saveState();
    openSessionDetailsModal(booking.id);
    showToast("Dokumentasi sesi berhasil ditambahkan.");
  } catch (error) {
    showFormError(form, error.message || "File tidak dapat dibaca. Coba unggah kembali.");
  }
}

async function downloadSessionDocument(sessionId, documentId) {
  const booking = state.bookings.find((item) => item.id === sessionId);
  const file = booking?.documents?.find((item) => item.id === documentId);

  if (!canAccessBooking(booking) || !file) {
    showToast("Kamu tidak memiliki akses ke file ini.", "error");
    return;
  }

  try {
    const blob = await apiRequest(`/api/bookings/${encodeURIComponent(sessionId)}/documents/${encodeURIComponent(documentId)}`);
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = file.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (error) {
    showToast(error.message, "error");
  }
}

function applyJob(jobId) {
  if (state.currentRole !== "tutor") {
    if (state.accounts.tutor) {
      showToast("Masuk sebagai tutor untuk melamar lowongan.");
      openLoginModal("tutor");
    } else {
      go("daftar-tutor");
    }
    return;
  }

  if (!state.appliedJobs.includes(jobId)) {
    state.appliedJobs.push(jobId);
  }

  const tutorAccount = currentAccount();
  const job = JOBS.find((item) => item.id === jobId);

  if (tutorAccount && job) {
    const jobRequest = {
      id: `job-request-${jobId}-${Date.now()}`,
      studentName: tutorAccount.name,
      studentEmail: tutorAccount.email,
      tutorId: tutorAccount.id || "tutor",
      tutorEmail: tutorAccount.email,
      subject: job.title,
      date: new Date().toISOString().slice(0, 10),
      time: "Flexible",
      status: "Lamar",
      createdAt: new Date().toISOString()
    };

    state.requests = Array.isArray(state.requests) ? state.requests : [];
    if (!state.requests.some((item) => item.id === jobRequest.id || (item.subject === jobRequest.subject && item.tutorEmail === jobRequest.tutorEmail && item.date === jobRequest.date))) {
      state.requests.unshift(jobRequest);
    }

    const existingRequests = Array.isArray(tutorAccount.requests) ? tutorAccount.requests : [];
    if (!existingRequests.some((item) => item.id === jobRequest.id || (item.subject === jobRequest.subject && item.tutorEmail === jobRequest.tutorEmail && item.date === jobRequest.date))) {
      tutorAccount.requests = [jobRequest, ...existingRequests];
    }
  }

  saveState();
  renderRoute();
  showToast("Lowongan berhasil dilamar.");
}

async function handleAdminCreateUser(form) {
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const result = await apiRequest("/api/admin/users", {
      method: "POST",
      body: {
        role: data.role,
        name: String(data.name || "").trim(),
        email: String(data.email || "").trim().toLowerCase(),
        password: String(data.password || ""),
        subject: String(data.subject || "Matematika").trim(),
        rate: Number(data.rate) || state.platformSettings.minimumSessionPrice,
        verified: true
      }
    });
    state.registeredUsers = result.accounts;
    saveState();
    closeModal();
    renderRoute();
    showToast("Akun baru berhasil disimpan ke accounts.json.");
  } catch (error) {
    showFormError(form, error.message);
  }
}

async function handleAdminEditUser(form) {
  const userId = form.dataset.userId;
  const data = Object.fromEntries(new FormData(form).entries());
  try {
    const payload = {
      name: String(data.name || "").trim(),
      role: data.role,
      status: data.status
    };
    if (data.rate !== undefined) payload.rate = Number(data.rate);
    if (data.newPassword) payload.newPassword = String(data.newPassword);

    const result = await apiRequest(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      body: payload
    });
    state.registeredUsers = result.accounts;
    saveState();
    closeModal();
    renderRoute();
    showToast("Perubahan akun disimpan ke accounts.json.");
  } catch (error) {
    showFormError(form, error.message);
  }
}

async function adminPatchUser(userId, payload, successMessage) {
  try {
    const result = await apiRequest(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: "PATCH",
      body: payload
    });
    state.registeredUsers = result.accounts;
    saveState();
    renderRoute();
    showToast(successMessage);
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function adminDeleteUser(userId) {
  if (!window.confirm("Hapus akun ini secara permanen dari accounts.json?")) return;
  try {
    const result = await apiRequest(`/api/admin/users/${encodeURIComponent(userId)}`, {
      method: "DELETE"
    });
    state.registeredUsers = result.accounts;
    saveState();
    renderRoute();
    showToast("Akun berhasil dihapus.");
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function adminUpdateBookingStatus(sessionId, status) {
  try {
    const result = await apiRequest(`/api/admin/bookings/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: { status }
    });
    state.bookings = result.bookings;
    saveState();
    renderRoute();
    showToast(`Status sesi diperbarui menjadi ${status}.`);
  } catch (error) {
    showToast(error.message, "error");
  }
}

async function adminDeleteBooking(sessionId) {
  if (!window.confirm("Hapus riwayat sesi ini secara permanen?")) return;
  try {
    const result = await apiRequest(`/api/admin/bookings/${encodeURIComponent(sessionId)}`, {
      method: "DELETE"
    });
    state.bookings = result.bookings;
    saveState();
    renderRoute();
    showToast("Sesi berhasil dihapus.");
  } catch (error) {
    showToast(error.message, "error");
  }
}
