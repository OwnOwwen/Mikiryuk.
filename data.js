/* Static data and app-wide constants */

const STORAGE_KEY = "mikiryuk-app-v1";

const DEFAULT_PLATFORM_SETTINGS = {
  minimumSessionPrice: 50000,
  platformFeePercent: 10
};

const DEFAULT_STATE = {
  currentRole: null,
  apiToken: null,
  accounts: {},
  registeredUsers: [],
  bookings: [],
  favorites: [],
  requests: [],
  appliedJobs: [],
  chatThreads: {},
  rescheduleRequests: [],
  platformSettings: { ...DEFAULT_PLATFORM_SETTINGS },
  // Features 1,4,5,6 (additive)
  availability: {},
  notifications: [],
  quizAttempts: []
};

const TUTORS = [
  {
    id: "nadia",
    name: "Nadia Putri",
    initials: "NP",
    subject: "Matematika",
    levels: "SMP & SMA",
    modes: ["Online", "Offline"],
    city: "Jakarta Selatan",
    rating: 4.9,
    reviews: 128,
    rate: 85000,
    badge: "Favorit",
    color: "coral",
    bio: "Tutor privat Matematika online untuk SMP & SMA. Membantu siswa memahami konsep matematika dengan contoh yang sederhana dan latihan bertahap.",
    tags: ["Les Matematika Online", "Integral", "Aljabar", "UTBK"]
  },
  {
    id: "raka",
    name: "Raka Aditya",
    initials: "RA",
    subject: "Bahasa Inggris",
    levels: "SD hingga SMA",
    modes: ["Online"],
    city: "Bandung",
    rating: 4.8,
    reviews: 96,
    rate: 70000,
    badge: "Populer",
    color: "mint",
    bio: "Guru les Bahasa Inggris online untuk SD hingga SMA. Fokus pada speaking, grammar, dan persiapan IELTS dengan pendekatan yang komunikatif.",
    tags: ["Les Bahasa Inggris Online", "Speaking", "IELTS", "Grammar"]
  },
  {
    id: "salsa",
    name: "Salsa Nurhaliza",
    initials: "SN",
    subject: "Bahasa Indonesia",
    levels: "SMP & SMA",
    modes: ["Online", "Offline"],
    city: "Yogyakarta",
    rating: 5.0,
    reviews: 74,
    rate: 65000,
    badge: "Rating tinggi",
    color: "purple",
    bio: "Tutor privat Bahasa Indonesia online untuk SMP & SMA. Membantu siswa menulis lebih terstruktur, percaya diri, dan lebih berani menyampaikan pendapat.",
    tags: ["Les Bahasa Indonesia Online", "Menulis", "Literasi", "Presentasi"]
  },
  {
    id: "dimas",
    name: "Dimas Alfarizi",
    initials: "DA",
    subject: "IPA",
    levels: "SMP",
    modes: ["Online", "Offline"],
    city: "Surabaya",
    rating: 4.9,
    reviews: 112,
    rate: 75000,
    badge: "Tersedia",
    color: "yellow",
    bio: "Tutor privat IPA online untuk SMP. Mengubah konsep sains yang abstrak menjadi penjelasan yang mudah dipahami dan menyenangkan.",
    tags: ["Les IPA Online", "Fisika", "Biologi", "IPA"]
  },
  {
    id: "maya",
    name: "Maya Lestari",
    initials: "ML",
    subject: "Informatika",
    levels: "SMP hingga Kuliah",
    modes: ["Online"],
    city: "Jakarta Utara",
    rating: 4.8,
    reviews: 83,
    rate: 90000,
    badge: "Kode",
    color: "purple",
    bio: "Tutor privat Informatika & coding online untuk SMP hingga Kuliah. Membantu siswa memahami coding, teknologi, dan keterampilan digital untuk proyek sekolah maupun masa depan.",
    tags: ["Les Informatika Online", "Python", "HTML", "Logika"]
  },
  {
    id: "fajar",
    name: "Fajar Pratama",
    initials: "FP",
    subject: "Persiapan Tes",
    levels: "SMA",
    modes: ["Online", "Offline"],
    city: "Medan",
    rating: 4.9,
    reviews: 141,
    rate: 95000,
    badge: "Sangat diminati",
    color: "coral",
    bio: "Tutor privat persiapan UTBK SNBT & tryout online untuk SMA. Membantu siswa menyusun strategi belajar dan persiapan ujian dengan target yang terukur.",
    tags: ["Persiapan UTBK SNBT", "Tryout Online", "Tes Akademik", "SNBT"]
  }
];

const JOBS = [
  {
    id: "job-matematika",
    title: "Lowongan Tutor Privat Matematika SMA",
    category: "Les Matematika Online",
    level: "SMA",
    mode: "Online / Offline",
    salary: "Rp80.000–Rp120.000/sesi",
    icon: "∑"
  },
  {
    id: "job-inggris",
    title: "Lowongan Guru Les Bahasa Inggris Online",
    category: "Les Bahasa Inggris Online",
    level: "SD hingga SMA",
    mode: "Online",
    salary: "Rp60.000–Rp95.000/sesi",
    icon: "EN"
  },
  {
    id: "job-ipa",
    title: "Lowongan Tutor Privat IPA SMP",
    category: "Les IPA Online",
    level: "SMP",
    mode: "Online / Offline",
    salary: "Rp65.000–Rp100.000/sesi",
    icon: "⚛"
  }
];

const filters = {
  search: "",
  subject: "",
  mode: "",
  maxPrice: 150000
};

// Feature 6: Quiz & Tryout data
const QUIZZES = [
  {
    id: "quiz-matematika-dasar",
    title: "Kuis Matematika Online Dasar",
    subject: "Les Matematika Online",
    level: "SMP",
    description: "Kuis online latihan aljabar dan operasi dasar",
    questions: [
      { q: "Jika 3x + 5 = 20, maka x = ?", options: ["3", "5", "7", "10"], answer: 1 },
      { q: "Hasil dari 2^3 + 4^2 = ?", options: ["16", "24", "32", "40"], answer: 1 },
      { q: "Faktor dari x^2 - 9 adalah ?", options: ["(x-3)(x+3)", "(x-9)(x+1)", "(x-3)^2", "(x+9)(x-1)"], answer: 0 },
      { q: "Nilai dari 15% dari 200 adalah ?", options: ["20", "25", "30", "35"], answer: 2 },
      { q: "Jika y = 2x + 3 dan x = 4, maka y = ?", options: ["9", "10", "11", "12"], answer: 2 }
    ]
  },
  {
    id: "quiz-bahasa-inggris",
    title: "Kuis Bahasa Inggris Online Dasar",
    subject: "Les Bahasa Inggris Online",
    level: "SMA",
    description: "Kuis online grammar dan vocabulary dasar",
    questions: [
      { q: "She ___ to school every day.", options: ["go", "goes", "going", "gone"], answer: 1 },
      { q: "The past tense of 'teach' is ?", options: ["teached", "taught", "teaching", "teaches"], answer: 1 },
      { q: "Which is correct? 'I have ___ a book.'", options: ["read", "reads", "reading", "reader"], answer: 0 },
      { q: "Synonym of 'happy' is ?", options: ["sad", "joyful", "angry", "tired"], answer: 1 },
      { q: "If I ___ rich, I would travel the world.", options: ["am", "was", "were", "be"], answer: 2 }
    ]
  },
  {
    id: "quiz-ipa",
    title: "Kuis IPA Online Dasar",
    subject: "Les IPA Online",
    level: "SMP",
    description: "Kuis online fisika dan biologi dasar",
    questions: [
      { q: "Satuan gaya dalam SI adalah ?", options: ["Joule", "Newton", "Watt", "Pascal"], answer: 1 },
      { q: "Organel sel yang menghasilkan energi adalah ?", options: ["Nukleus", "Ribosom", "Mitokondria", "Vakuola"], answer: 2 },
      { q: "Kecepatan cahaya di ruang hampa adalah ?", options: ["300 km/s", "300.000 km/s", "150.000 km/s", "30.000 km/s"], answer: 1 },
      { q: "Fotosintesis terjadi di ?", options: ["Mitokondria", "Kloroplas", "Nukleus", "Sitoplasma"], answer: 1 },
      { q: "Hukum Newton 2: F = ?", options: ["m/v", "m x a", "m + a", "m / a"], answer: 1 }
    ]
  }
];
