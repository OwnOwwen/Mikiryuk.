/* Features 1,4,5,6 - additive layer */
(function(global){
  "use strict";

  // Feature 1: Real-time Chat (polling)
  let chatPollTimer = null;
  function startChatPolling(peerId){
    stopChatPolling();
    if(!peerId) return;
    chatPollTimer = setInterval(async ()=>{
      try{
        const res = await apiRequest(`/api/chat?peer=${encodeURIComponent(peerId)}`);
        const serverMsgs = res.messages || [];
        if(serverMsgs.length){
          const mapped = serverMsgs.map(m=>({role: m.role, text: m.text, sentAt: m.sentAt}));
          state.chatThreads[getChatThreadKey(peerId)] = mapped;
          saveState();
          const chatThreadEl = document.querySelector(".chat-thread");
          if(chatThreadEl){
            chatThreadEl.innerHTML = mapped.map(m=>`<div class="chat-message ${m.role===state.currentRole?"me":"them"}"><span class="chat-bubble">${escapeHtml(m.text)}</span></div>`).join("");
            chatThreadEl.scrollTop = chatThreadEl.scrollHeight;
          }
        }
      }catch(e){}
    }, 3000);
  }
  function stopChatPolling(){ if(chatPollTimer){ clearInterval(chatPollTimer); chatPollTimer=null; } }
  async function sendChatMessageRealtime(peerId, text){
    sendChatMessage(peerId, text);
    try{ await apiRequest("/api/chat", {method:"POST", body:{peer: resolveChatPeerEmail(peerId), text}}); }catch(e){}
    startChatPolling(peerId);
  }

  // Feature 4: Availability
  function openAvailabilityModal(){
    const slots = state.availability[currentAccount()?.email] || [];
    openModal(`
      <div class="modal-header"><div><span class="eyebrow"><span class="eyebrow-dot"></span>Kalender Ketersediaan</span><h2>Atur slot mengajar</h2></div><button class="modal-close" type="button" data-action="close-modal">×</button></div>
      <form id="availability-form">
        <div id="slot-list">${slots.map((s,i)=>`<div class="slot-row"><input class="form-control" name="day" value="${escapeHtml(s.day)}" placeholder="Senin"><input class="form-control" name="start" value="${escapeHtml(s.start)}" placeholder="16:00"><input class="form-control" name="end" value="${escapeHtml(s.end)}" placeholder="18:00"><button class="btn btn-outline btn-sm" type="button" data-action="remove-slot" data-index="${i}">Hapus</button></div>`).join("")}</div>
        <button class="btn btn-outline btn-sm" type="button" data-action="add-slot">+ Tambah slot</button>
        <div class="form-error" data-form-error></div>
        <div class="form-actions"><button class="btn btn-primary" type="submit">Simpan Ketersediaan</button></div>
      </form>
    `, "wide");
  }
  async function saveAvailability(slots){
    state.availability[currentAccount().email]=slots; saveState();
    try{ await apiRequest("/api/availability", {method:"POST", body:{slots}}); }catch(e){}
  }

  // Feature 5: Notifications
  function addNotification(userEmail, type, title, body){
    const n = {id:`notif-${Date.now()}-${Math.random().toString(16).slice(2,6)}`, userEmail, type, title, body, read:false, createdAt:new Date().toISOString()};
    state.notifications.push(n); saveState(); return n;
  }
  function openNotificationsModal(){
    const my = state.notifications.filter(n=>n.userEmail===currentAccount()?.email).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
    openModal(`
      <div class="modal-header"><div><span class="eyebrow"><span class="eyebrow-dot"></span>Notifikasi</span><h2>Pengingat & Info</h2></div><button class="modal-close" type="button" data-action="close-modal">×</button></div>
      ${my.length ? my.map(n=>`<div class="document-entry"><div><strong>${escapeHtml(n.title)}</strong><small>${escapeHtml(n.body)} · ${escapeHtml(formatTimestamp(n.createdAt))}</small></div>${n.read?`<span class="status-pill green">Dibaca</span>`:`<button class="btn btn-outline btn-sm" type="button" data-action="mark-read" data-id="${escapeHtml(n.id)}">Tandai dibaca</button>`}</div>`).join("") : `<p class="form-help">Belum ada notifikasi.</p>`}
    `, "wide");
  }
  function checkSessionReminders(){
    const account = currentAccount(); if(!account) return;
    const todayStr = dateOffset(0);
    state.bookings.filter(b=> (b.studentEmail===account.email||b.tutorEmail===account.email) && b.date===todayStr && b.status!=="Selesai").forEach(b=>{
      const exists = state.notifications.some(n=>n.body.includes(b.id) && n.userEmail===account.email);
      if(!exists) addNotification(account.email, "reminder", "Pengingat sesi hari ini", `Sesi ${b.subject} pukul ${b.time} hari ini. ID: ${b.id}`);
    });
  }

  // Feature 6: Quiz
  function openQuizModal(quizId){
    const quiz = QUIZZES.find(q=>q.id===quizId); if(!quiz) return;
    openModal(`
      <div class="modal-header"><div><span class="eyebrow"><span class="eyebrow-dot"></span>Kuis & Tryout</span><h2>${escapeHtml(quiz.title)}</h2><p>${escapeHtml(quiz.description)}</p></div><button class="modal-close" type="button" data-action="close-modal">×</button></div>
      <form id="quiz-form" data-quiz-id="${escapeHtml(quizId)}">
        ${quiz.questions.map((q,i)=>`<fieldset class="quiz-q"><legend><strong>${i+1}. ${escapeHtml(q.q)}</strong></legend>${q.options.map((opt,oi)=>`<label class="quiz-opt"><input type="radio" name="q${i}" value="${oi}" required> ${escapeHtml(opt)}</label>`).join("")}</fieldset>`).join("")}
        <div class="form-error" data-form-error></div>
        <div class="form-actions"><button class="btn btn-primary" type="submit">Kumpulkan Jawaban</button></div>
      </form>
      <div id="quiz-result"></div>
    `, "wide");
  }
  async function submitQuiz(form){
    const quiz = QUIZZES.find(q=>q.id===form.dataset.quizId); if(!quiz) return;
    const data = Object.fromEntries(new FormData(form).entries());
    let score=0; const answers=[];
    quiz.questions.forEach((q,i)=>{ const ans=Number(data[`q${i}`]); answers.push(ans); if(ans===q.answer) score++; });
    const attempt = {id:`attempt-${Date.now()}`, quizId:quiz.id, studentEmail:currentAccount()?.email, score, total:quiz.questions.length, answers, createdAt:new Date().toISOString()};
    state.quizAttempts.push(attempt); saveState();
    try{ await apiRequest("/api/quiz/attempts", {method:"POST", body:attempt}); }catch(e){}
    const el = document.getElementById("quiz-result");
    if(el) el.innerHTML = `<div class="tip-card"><h3>Skor: ${score}/${quiz.questions.length}</h3><p class="tip-text">${score===quiz.questions.length?"Sempurna! Pertahankan.": score>=3?"Bagus, terus latihan.":"Ayo review materi dan coba lagi."}</p></div>`;
    showToast(`Kuis selesai: ${score}/${quiz.questions.length}`);
  }

  global.Features = {
    startChatPolling, stopChatPolling, sendChatMessageRealtime,
    openAvailabilityModal, saveAvailability,
    addNotification, openNotificationsModal, checkSessionReminders,
    openQuizModal, submitQuiz
  };
})(typeof window!=="undefined"?window:globalThis);
