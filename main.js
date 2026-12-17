/* Event listeners and app start-up */

document.addEventListener("click", (event) => {
  const target = event.target.closest("[data-action]");

  if (!target) {
    return;
  }

  const action = target.dataset.action;

  if (action === "close-modal") {
    // The backdrop carries this action too. Ignore clicks that started inside
    // the modal itself (inputs, labels, submit buttons) so forms keep working.
    if (target.classList.contains("modal-backdrop") && event.target !== target) {
      return;
    }

    closeModal();
    return;
  }

  if (action === "mobile-toggle") {
    const nav = document.getElementById("nav-links");
    const toggle = document.getElementById("menu-toggle");
    const isOpen = toggle.getAttribute("aria-expanded") === "true";

    toggle.setAttribute("aria-expanded", String(!isOpen));
    toggle.setAttribute("aria-label", isOpen ? "Buka menu" : "Tutup menu");
    nav.classList.toggle("open", !isOpen);
    return;
  }

  if (action === "login") {
    openLoginModal(target.dataset.role || "student");
    return;
  }

  if (action === "account") {
    openAccountModal();
    return;
  }

  if (action === "open-chat") {
    openChatModal(target.dataset.tutorId || null);
    return;
  }

  if (action === "chat-select-tutor") {
    openChatModal(target.dataset.tutorId);
    return;
  }

  if (action === "chat-quick-reply") {
    sendChatMessage(target.dataset.tutorId, target.dataset.message || "Halo!");
    return;
  }

  if (action === "logout") {
    state.currentRole = null;
    state.apiToken = null;
    saveState();
    closeModal();
    go("beranda");
    showToast("Kamu telah keluar dari akun.");
    return;
  }

  if (action === "favorite") {
    const tutorId = target.dataset.tutorId;
    const index = state.favorites.indexOf(tutorId);

    if (index >= 0) {
      state.favorites.splice(index, 1);
      showToast("Tutor dihapus dari favorit.");
    } else {
      state.favorites.push(tutorId);
      showToast("Tutor disimpan ke favorit.");
    }

    saveState();
    renderTutorResults();
    return;
  }

  if (action === "view-tutor") {
    openTutorModal(target.dataset.tutorId);
    return;
  }

  if (action === "book") {
    openBookingModal(target.dataset.tutorId);
    return;
  }

  if (action === "start-session") {
    startSession(target.dataset.sessionId);
    return;
  }

  if (action === "end-session") {
    openEndSessionModal(target.dataset.sessionId);
    return;
  }

  if (action === "session-details") {
    openSessionDetailsModal(target.dataset.sessionId);
    return;
  }

  if (action === "review-session") {
    openReviewModal(target.dataset.sessionId);
    return;
  }

  if (action === "open-reschedule-modal") {
    openRescheduleModal(target.dataset.sessionId);
    return;
  }

  if (action === "approve-reschedule") {
    approveReschedule(target.dataset.requestId);
    return;
  }

  if (action === "download-document") {
    downloadSessionDocument(target.dataset.sessionId, target.dataset.documentId);
    return;
  }

  if (action === "reset-filters") {
    resetTutorFilters();
    return;
  }

  if (action === "apply-job") {
    applyJob(target.dataset.jobId);
  }

  if (action === "admin-open-create-user") {
    openAdminCreateUserModal();
    return;
  }

  if (action === "admin-edit-user") {
    openAdminEditUserModal(target.dataset.userId);
    return;
  }

  if (action === "admin-toggle-verify") {
    adminPatchUser(
      target.dataset.userId,
      { verified: target.dataset.verified === "true" },
      target.dataset.verified === "true" ? "Tutor berhasil diverifikasi." : "Verifikasi tutor dicabut."
    );
    return;
  }

  if (action === "admin-toggle-status") {
    adminPatchUser(
      target.dataset.userId,
      { status: target.dataset.status },
      target.dataset.status === "active" ? "Akun diaktifkan kembali." : "Akun dinonaktifkan."
    );
    return;
  }

  if (action === "admin-delete-user") {
    adminDeleteUser(target.dataset.userId);
    return;
  }

  if (action === "admin-cancel-booking") {
    adminUpdateBookingStatus(target.dataset.sessionId, "Dibatalkan");
    return;
  }

  if (action === "admin-delete-booking") {
    adminDeleteBooking(target.dataset.sessionId);
    return;
  }

  // Features 1,4,5,6
  if (action === "open-availability") { Features.openAvailabilityModal(); return; }
  if (action === "add-slot") { const list=document.getElementById("slot-list"); if(list){ const row=document.createElement("div"); row.className="slot-row"; row.innerHTML=`<input class="form-control" name="day" placeholder="Senin"><input class="form-control" name="start" placeholder="16:00"><input class="form-control" name="end" placeholder="18:00"><button class="btn btn-outline btn-sm" type="button" data-action="remove-slot">Hapus</button>`; list.appendChild(row);} return; }
  if (action === "remove-slot") { target.closest(".slot-row")?.remove(); return; }
  if (action === "open-notifications") { Features.openNotificationsModal(); return; }
  if (action === "mark-read") { const n=state.notifications.find(x=>x.id===target.dataset.id); if(n){n.read=true; saveState(); renderRoute();} return; }
  if (action === "open-quiz") { Features.openQuizModal(target.dataset.quizId); return; }
});

document.addEventListener("submit", async (event) => {
  event.preventDefault();

  if (event.target.id === "register-form") {
    handleRegistration(event.target);
  }

  if (event.target.id === "login-form") {
    handleLogin(event.target);
  }

  if (event.target.id === "booking-form") {
    handleBooking(event.target);
  }

  if (event.target.id === "platform-settings-form") {
    handlePlatformSettings(event.target);
  }

  if (event.target.id === "session-complete-form") {
    completeSession(event.target.dataset.sessionId);
  }

  if (event.target.id === "session-review-form") {
    submitSessionReview(event.target);
  }

  if (event.target.id === "session-documents-form") {
    handleSessionDocumentation(event.target);
  }

  if (event.target.id === "reschedule-form") {
    submitRescheduleRequest(event.target);
  }

  if (event.target.id === "admin-create-user-form") {
    handleAdminCreateUser(event.target);
  }

  if (event.target.id === "admin-edit-user-form") {
    handleAdminEditUser(event.target);
  }

  if (event.target.id === "chat-form") {
    const tutorId = event.target.dataset.tutorId;
    const message = (event.target.querySelector("textarea") || {}).value || "";

    if (!tutorId || !message.trim()) {
      return;
    }

    if (typeof Features !== "undefined" && Features.sendChatMessageRealtime) {
      Features.sendChatMessageRealtime(tutorId, message.trim());
    } else {
      sendChatMessage(tutorId, message.trim());
    }
  }

  if (event.target.id === "availability-form") {
    const rows = [...event.target.querySelectorAll(".slot-row")].map(r=>({day:r.querySelector('[name="day"]').value, start:r.querySelector('[name="start"]').value, end:r.querySelector('[name="end"]').value})).filter(s=>s.day);
    await Features.saveAvailability(rows);
    closeModal(); showToast("Ketersediaan disimpan.");
  }

  if (event.target.id === "quiz-form") {
    await Features.submitQuiz(event.target);
  }
});

document.getElementById("nav-links").addEventListener("click", (event) => {
  if (event.target.closest("a")) {
    closeMobileMenu();
  }
});

window.addEventListener("hashchange", renderRoute);

window.addEventListener(
  "scroll",
  () => {
    document.getElementById("site-header").classList.toggle(
      "scrolled",
      window.scrollY > 12
    );
  },
  { passive: true }
);

document.addEventListener("input", (event) => {
  if (event.target.matches("[data-admin-search]")) {
    state.adminUserSearch = event.target.value;
    renderRoute();
    const input = document.querySelector("[data-admin-search]");
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }
});

document.addEventListener("change", (event) => {
  if (event.target.matches("[data-login-role]")) {
    const isAdmin = event.target.value === "admin";
    const emailInput = event.target.form.querySelector("#login-email");
    emailInput.type = isAdmin ? "text" : "email";
    emailInput.placeholder = isAdmin ? "admin" : "nama@email.com";
    showFormError(event.target.form, "");
  }

  if (event.target.matches("[data-admin-role-filter]")) {
    state.adminUserFilterRole = event.target.value;
    renderRoute();
  }
});

document.getElementById("current-year").textContent = new Date().getFullYear();

async function initializeApp() {
  if (state.apiToken) {
    try {
      await refreshApiState();
    } catch {
      state.apiToken = null;
      state.currentRole = null;
      saveState();
    }
  }
  renderRoute();
}

initializeApp();
