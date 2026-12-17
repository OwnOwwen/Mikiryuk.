/* Hash router and navigation */

function go(route) {
  const target = route.startsWith("#") ? route : `#${route}`;

  if (window.location.hash === target) {
    renderRoute();
  } else {
    window.location.hash = target;
  }
}

function renderRoute() {
  const rawRoute = window.location.hash.replace(/^#/, "") || "beranda";
  const route = rawRoute.split("?")[0];
  const app = document.getElementById("main-content");
  const account = currentAccount();

  let page = "";
  let title = "Les Privat Online & Bimbel Online Terbaik";

  switch (route) {
    case "beranda":
      page = landingPage();
      title = "Les Privat Online & Bimbel Online Terbaik untuk SD, SMP, SMA";
      break;

    case "cari-tutor":
      page = findTutorPage();
      title = "Cari Tutor Privat Online & Offline Terbaik";
      break;

    case "daftar-siswa":
      page = registerPage("student");
      title = "Daftar Les Privat Online & Bimbel Online";
      break;

    case "daftar-tutor":
      page = registerPage("tutor");
      title = "Daftar Jadi Tutor Privat & Guru Les Online";
      break;

    case "lowongan":
      page = lowonganPage();
      title = "Lowongan Tutor Privat & Guru Les Online";
      break;

    case "dashboard-siswa":
      page = state.currentRole === "student" && account
        ? studentDashboard()
        : authGate("student");
      title = "Dashboard siswa";
      break;

    case "dashboard-tutor":
      page = state.currentRole === "tutor" && account
        ? tutorDashboard()
        : authGate("tutor");
      title = "Dashboard tutor";
      break;

    case "dashboard-admin":
      page = state.currentRole === "admin" && account
        ? adminDashboard()
        : authGate("admin");
      title = "Pengaturan platform";
      break;

    case "masuk":
      openLoginModal("student");
      go("beranda");
      return;

    case "cara-belajar":
      page = landingPage();
      title = "Cara Belajar Les Privat Online & Bimbel Online";
      break;

    case "kuis":
      page = quizPage();
      title = "Kuis Online & Tryout Online Gratis";
      break;

    case "notifikasi":
      page = notificationsPage();
      title = "Notifikasi";
      break;

    default:
      page = landingPage();
      title = "Les Privat Online & Bimbel Online Terbaik untuk SD, SMP, SMA";
  }

  app.innerHTML = page;
  document.title = `${title} — MikirYuk`;
  renderHeader();

  if (route === "cari-tutor") {
    setupTutorFilters();
  }

  if (route === "daftar-tutor") {
    setupTutorRateValidation();
  }

  if (route === "notifikasi" && account) {
    Features.checkSessionReminders();
  }

  if (route === "cara-belajar") {
    const section = document.getElementById("layanan");
    if (section) {
      section.scrollIntoView();
      return;
    }
  }

  window.scrollTo(0, 0);
}
