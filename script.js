// ============================================================
// УТИЛИТЫ
// ============================================================

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  }[c]));
}
function deepClone(o) { return JSON.parse(JSON.stringify(o)); }
function genId(prefix) { return prefix + "_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function loadLS(key) { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }
function saveLS(key, val) { try { localStorage.setItem(key, JSON.stringify(val)); } catch {} }

function formatSize(bytes) {
  if (bytes < 1024) return bytes + " Б";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " КБ";
  return (bytes / (1024 * 1024)).toFixed(2) + " МБ";
}

function formatDate(ts) {
  return new Date(ts).toLocaleString("ru-RU", {
    day: "numeric", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit"
  });
}

// ============================================================
// ДАННЫЕ
// ============================================================

const COURSE_KEY = "piozvis-course-v1";
const LECTURES_KEY = "piozvis-lectures-v1";
const PROGRESS_KEY = "piozvis-progress-v3";

let courseData = loadLS(COURSE_KEY) || deepClone(COURSE);
let lecturesData = loadLS(LECTURES_KEY) || deepClone(LECTURES);
let progressData = loadLS(PROGRESS_KEY) || {};
let progressState = {};

function saveCourse() { saveLS(COURSE_KEY, courseData); }
function saveLectures() { saveLS(LECTURES_KEY, lecturesData); }

function saveProgress() {
  const user = getCurrentUser();
  if (!user) return;
  progressData[user.login] = progressState;
  saveLS(PROGRESS_KEY, progressData);
}

function loadProgressForCurrentUser() {
  const user = getCurrentUser();
  if (!user) { progressState = {}; return; }
  progressState = progressData[user.login] || {};
  progressData[user.login] = progressState;
}

// ============================================================
// ФАЙЛЫ (IndexedDB)
// ============================================================

const DB_NAME = "piozvis-files";
const DB_VERSION = 1;
const STORE = "files";

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("topicId", "topicId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function getAllFiles() {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

function addFileRecord(record) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readwrite").objectStore(STORE).put(record);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
}

function deleteFileRecord(id) {
  return openDB().then((db) => new Promise((resolve, reject) => {
    const req = db.transaction(STORE, "readwrite").objectStore(STORE).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  }));
}

let filesByTopic = {};

async function loadFiles() {
  try {
    const all = await getAllFiles();
    filesByTopic = {};
    all.forEach((f) => {
      if (!filesByTopic[f.topicId]) filesByTopic[f.topicId] = [];
      filesByTopic[f.topicId].push(f);
    });
  } catch (err) {
    console.error("Не удалось загрузить файлы:", err);
    filesByTopic = {};
  }
}

async function deleteFilesByTopic(topicId) {
  try {
    const all = await getAllFiles();
    for (const f of all.filter((x) => x.topicId === topicId)) {
      await deleteFileRecord(f.id);
    }
    await loadFiles();
  } catch (err) { console.error(err); }
}

// ============================================================
// МОБИЛЬНОЕ МЕНЮ И АНИМАЦИИ
// ============================================================

const burger = document.getElementById("burger");
const nav = document.getElementById("nav");

burger.addEventListener("click", () => {
  nav.classList.toggle("nav--open");
  burger.classList.toggle("burger--active");
});

nav.addEventListener("click", (event) => {
  if (event.target.tagName === "A") {
    nav.classList.remove("nav--open");
    burger.classList.remove("burger--active");
  }
});

const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.12 }
);
document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));

// ============================================================
// ШАПКА: АВТОРИЗАЦИЯ
// ============================================================

function renderAuthArea() {
  const el = document.getElementById("navAuth");
  if (!el) return;
  const user = getCurrentUser();

  if (!user) {
    el.innerHTML = `<button type="button" class="nav-auth__btn" id="navLoginBtn">Войти</button>`;
    document.getElementById("navLoginBtn").onclick = () => openAuthView("login");
    return;
  }

  const roleLabels = { admin: "админ", assistant: "ассистент", student: "студент" };
  const adminBtn = user.role === "admin"
    ? `<button type="button" class="nav-auth__btn" id="navUsersBtn">Админка</button>`
    : "";

  el.innerHTML = `
    <span class="nav-auth__name">👤 ${escapeHtml(user.displayName)}</span>
    <span class="nav-auth__role">${roleLabels[user.role]}</span>
    ${adminBtn}
    <button type="button" class="nav-auth__btn" id="navLogoutBtn">Выйти</button>
  `;

  document.getElementById("navLogoutBtn").onclick = doLogout;
  const adminEl = document.getElementById("navUsersBtn");
  if (adminEl) adminEl.onclick = () => openAuthView("users");
}

function doLogout() {
  logout();
  refreshAfterAuth();
}

function refreshAfterAuth() {
  if (overlay) closeOverlay();
  if (authOverlay) { authOverlay.hidden = true; document.body.style.overflow = ""; }
  loadProgressForCurrentUser();
  syncRoleUI();
  renderAuthArea();
  renderModules();
  updateProgress();
}

function syncRoleUI() {
  const rp = document.getElementById("resetProgress");
  const rc = document.getElementById("resetCourse");
  if (rp) rp.style.display = isLoggedIn() ? "" : "none";
  if (rc) rc.style.display = isAdmin() ? "" : "none";
}

// ============================================================
// МОДАЛКА АВТОРИЗАЦИИ
// ============================================================

const authOverlay = document.getElementById("authView");
const authOverlayContent = document.getElementById("authViewContent");

function closeAuthView() {
  authOverlay.hidden = true;
  document.body.style.overflow = "";
}

function openAuthView(view) {
  authOverlay.hidden = false;
  document.body.style.overflow = "hidden";
  renderAuthView(view);
}

function renderAuthView(view) {
  if (view === "login") renderLoginView();
  else if (view === "register") renderRegisterView();
  else if (view === "users") renderUsersView();
}

authOverlay.addEventListener("click", (e) => {
  if (e.target === authOverlay) closeAuthView();
});

// ----- Вход -----
function renderLoginView() {
  authOverlayContent.innerHTML = `
    <div class="auth">
      <button type="button" class="overlay__close" id="authCloseBtn">×</button>
      <h2 class="auth__title">Вход</h2>
      <form id="loginForm" class="auth__form">
        <label class="editor__field">
          <span>Логин</span>
          <input type="text" id="loginLogin" autocomplete="username" required />
        </label>
        <label class="editor__field">
          <span>Пароль</span>
          <input type="password" id="loginPassword" autocomplete="current-password" required />
        </label>
        <div class="auth__error" id="loginError" hidden></div>
        <button type="submit" class="btn btn--primary auth__submit">Войти</button>
        <button type="button" class="btn btn--secondary auth__submit" id="gotoRegister">Регистрация</button>
      </form>
      <p class="auth__hint">Демо-аккаунты: <b>admin/admin</b>, <b>assistant/assistant</b>, <b>student/student</b></p>
    </div>
  `;

  document.getElementById("authCloseBtn").onclick = closeAuthView;
  document.getElementById("gotoRegister").onclick = () => openAuthView("register");

  document.getElementById("loginForm").onsubmit = (e) => {
    e.preventDefault();
    const username = document.getElementById("loginLogin").value.trim();
    const password = document.getElementById("loginPassword").value;
    const res = login(username, password);
    if (!res.ok) {
      const err = document.getElementById("loginError");
      err.textContent = res.error;
      err.hidden = false;
      return;
    }
    refreshAfterAuth();
  };
}

// ----- Регистрация -----
function renderRegisterView() {
  authOverlayContent.innerHTML = `
    <div class="auth">
      <button type="button" class="overlay__close" id="authCloseBtn">×</button>
      <h2 class="auth__title">Регистрация</h2>
      <form id="registerForm" class="auth__form">
        <label class="editor__field">
          <span>Логин (от 3 символов) *</span>
          <input type="text" id="regLogin" autocomplete="username" required />
        </label>
        <label class="editor__field">
          <span>Имя (как показывать)</span>
          <input type="text" id="regName" autocomplete="name" />
        </label>
        <label class="editor__field">
          <span>Email (для связи с преподавателем)</span>
          <input type="email" id="regEmail" autocomplete="email" />
        </label>
        <label class="editor__field">
          <span>Пароль (от 3 символов) *</span>
          <input type="password" id="regPassword" autocomplete="new-password" required />
        </label>
        <div class="auth__error" id="regError" hidden></div>
        <button type="submit" class="btn btn--primary auth__submit">Создать и войти</button>
        <button type="button" class="btn btn--secondary auth__submit" id="gotoLogin">У меня есть аккаунт</button>
      </form>
    </div>
  `;

  document.getElementById("authCloseBtn").onclick = closeAuthView;
  document.getElementById("gotoLogin").onclick = () => openAuthView("login");

  document.getElementById("registerForm").onsubmit = (e) => {
    e.preventDefault();
    const username = document.getElementById("regLogin").value.trim();
    const password = document.getElementById("regPassword").value;
    const name = document.getElementById("regName").value.trim();
    const email = document.getElementById("regEmail").value.trim();
    const res = register(username, password, name, email);
    if (!res.ok) {
      const err = document.getElementById("regError");
      err.textContent = res.error;
      err.hidden = false;
      return;
    }
    refreshAfterAuth();
  };
}

// ----- Пользователи (админ) -----
function renderUsersView() {
  if (!isAdmin()) { closeAuthView(); return; }
  const users = listUsers();
  const roleLabels = { admin: "Администратор", assistant: "Ассистент", student: "Студент" };

  const usersHTML = users.map((u) => {
    const isSelf = getCurrentUser()?.login === u.login;
    const roleSelect = isSelf
      ? `<span class="user-row__role-text">${roleLabels[u.role]}</span>`
      : `
        <select class="user-row__role" data-role-for="${escapeHtml(u.login)}">
          ${["admin", "assistant", "student"].map(r =>
            `<option value="${r}" ${r === u.role ? "selected" : ""}>${roleLabels[r]}</option>`
          ).join("")}
        </select>
      `;

    const delBtn = isSelf
      ? `<span class="user-row__you">это вы</span>`
      : `<button type="button" class="btn btn--icon btn--danger topic__btn" data-del-user="${escapeHtml(u.login)}" title="Удалить">✕</button>`;

    const emailLine = u.email
      ? `<div class="user-row__email">${escapeHtml(u.email)}</div>`
      : `<div class="user-row__email user-row__email--none">email не указан</div>`;

    return `
      <li class="user-row ${isSelf ? "user-row--self" : ""}">
        <div class="user-row__info">
          <div class="user-row__name">${escapeHtml(u.displayName)}</div>
          <div class="user-row__login">@${escapeHtml(u.login)}</div>
          ${emailLine}
        </div>
        <div class="user-row__controls">
          <button type="button" class="btn btn--icon topic__btn" data-edit-email="${escapeHtml(u.login)}" title="Изменить email">✎</button>
          ${roleSelect}
          <button type="button" class="btn btn--icon topic__btn" data-contact="${escapeHtml(u.login)}" data-source="users" title="Написать">✉</button>
          ${delBtn}
        </div>
      </li>
    `;
  }).join("");

  authOverlayContent.innerHTML = `
    <div class="users">
      <button type="button" class="overlay__close" id="authCloseBtn">×</button>
      <div class="users__tabs">
        <button class="users__tab users__tab--active" data-tab="users">Пользователи</button>
        <button class="users__tab" data-tab="progress">Прогресс</button>
      </div>
      <h2 class="auth__title">Пользователи</h2>

      <div class="users__add">
        <input type="text" id="addLogin" placeholder="Логин" />
        <input type="password" id="addPassword" placeholder="Пароль" />
        <input type="text" id="addName" placeholder="Имя" />
        <input type="email" id="addEmail" placeholder="Email" />
        <select id="addRole">
          <option value="student">Студент</option>
          <option value="assistant">Ассистент</option>
          <option value="admin">Администратор</option>
        </select>
        <button type="button" class="btn btn--primary" id="addUserBtn">+ Добавить</button>
      </div>

      <div class="auth__error" id="usersError" hidden></div>
      <ul class="users__list">${usersHTML}</ul>
    </div>
  `;

  document.getElementById("authCloseBtn").onclick = closeAuthView;

  authOverlayContent.querySelectorAll("[data-tab]").forEach(tab => {
    tab.onclick = () => {
      if (tab.dataset.tab === "users") renderUsersView();
      else renderUsersProgressView();
    };
  });

  document.getElementById("addUserBtn").onclick = () => {
    const login_ = document.getElementById("addLogin").value.trim();
    const password = document.getElementById("addPassword").value;
    const displayName = document.getElementById("addName").value.trim();
    const email = document.getElementById("addEmail").value.trim();
    const role = document.getElementById("addRole").value;
    const res = addUser(login_, password, role, displayName, email);
    if (!res.ok) {
      const err = document.getElementById("usersError");
      err.textContent = res.error;
      err.hidden = false;
      return;
    }
    renderUsersView();
  };

  authOverlayContent.querySelectorAll("[data-role-for]").forEach((sel) => {
    sel.onchange = () => {
      const res = setUserRole(sel.dataset.roleFor, sel.value);
      if (!res.ok) alert(res.error);
      renderUsersView();
    };
  });

  authOverlayContent.querySelectorAll("[data-edit-email]").forEach((btn) => {
    btn.onclick = () => {
      const login_ = btn.dataset.editEmail;
      const user = authState.users.find(u => u.login === login_);
      const cur = user?.email || "";
      const newEmail = prompt("Введите email для @" + login_, cur);
      if (newEmail === null) return;
      const res = setUserEmail(login_, newEmail);
      if (!res.ok) { alert(res.error); return; }
      renderUsersView();
    };
  });

  authOverlayContent.querySelectorAll("[data-contact]").forEach((btn) => {
    btn.onclick = () => openContactModal(btn.dataset.contact, btn.dataset.source || "users");
  });

  authOverlayContent.querySelectorAll("[data-del-user]").forEach((btn) => {
    btn.onclick = () => {
      const login_ = btn.dataset.delUser;
      if (!confirm(`Удалить пользователя @${login_}? Его прогресс также будет удалён.`)) return;
      const res = deleteUser(login_);
      if (!res.ok) { alert(res.error); return; }
      delete progressData[login_];
      saveLS(PROGRESS_KEY, progressData);
      renderUsersView();
    };
  });
}

// ----- Прогресс всех пользователей (админ) -----
function renderUsersProgressView() {
  if (!isAdmin()) { closeAuthView(); return; }
  const users = listUsers();
  const totalTopics = courseData.reduce((s, m) => s + m.topics.length, 0);
  const totalModules = courseData.length;
  const roleLabels = { admin: "Администратор", assistant: "Ассистент", student: "Студент" };

  const cards = users.length ? users.map((u) => {
    const up = progressData[u.login] || {};
    const passedTopics = Object.values(up).filter(p => p.passed).length;
    const percent = totalTopics ? Math.round(passedTopics / totalTopics * 100) : 0;
    const completeModules = courseData.filter(m =>
      m.topics.length > 0 && m.topics.every(t => up[t.id]?.passed)
    ).length;

    const modulesPills = courseData.map(m => {
      const total = m.topics.length;
      const passed = m.topics.filter(t => up[t.id]?.passed).length;
      const cls = total > 0 && passed === total ? "done" : passed > 0 ? "progress" : "empty";
      return `<span class="prog-mod prog-mod--${cls}" title="${escapeHtml(m.title)}">${m.icon} ${passed}/${total}</span>`;
    }).join("");

    const emailLine = u.email
      ? escapeHtml(u.email)
      : `<span class="prog-card__no-email">email не указан</span>`;

    return `
      <li class="prog-card">
        <div class="prog-card__head">
          <div class="prog-card__who">
            <div class="prog-card__name">${escapeHtml(u.displayName)}</div>
            <div class="prog-card__login">@${escapeHtml(u.login)} · ${roleLabels[u.role]}</div>
            <div class="prog-card__email">${emailLine}</div>
          </div>
          <button type="button" class="btn btn--secondary topic__btn" data-contact="${escapeHtml(u.login)}" data-source="progress">✉ Написать</button>
        </div>
        <div class="prog-card__bar-wrap">
          <div class="prog-card__bar"><div style="width:${percent}%"></div></div>
          <span class="prog-card__percent">${percent}%</span>
        </div>
        <div class="prog-card__meta">
          Тем пройдено: <b>${passedTopics}</b> из ${totalTopics}
          · Модулей завершено: <b>${completeModules}</b> из ${totalModules}
        </div>
        <div class="prog-card__modules">${modulesPills}</div>
      </li>
    `;
  }).join("") : `<p class="triples__empty">Пользователей пока нет.</p>`;

  authOverlayContent.innerHTML = `
    <div class="users">
      <button type="button" class="overlay__close" id="authCloseBtn">×</button>
      <div class="users__tabs">
        <button class="users__tab" data-tab="users">Пользователи</button>
        <button class="users__tab users__tab--active" data-tab="progress">Прогресс</button>
      </div>
      <h2 class="auth__title">Прогресс пользователей</h2>
      <p class="test__hint">Данные обновляются в реальном времени из локального хранилища.</p>
      <ul class="prog-list">${cards}</ul>
    </div>
  `;

  document.getElementById("authCloseBtn").onclick = closeAuthView;

  authOverlayContent.querySelectorAll("[data-tab]").forEach(tab => {
    tab.onclick = () => {
      if (tab.dataset.tab === "users") renderUsersView();
      else renderUsersProgressView();
    };
  });

  authOverlayContent.querySelectorAll("[data-contact]").forEach((btn) => {
    btn.onclick = () => openContactModal(btn.dataset.contact, "progress");
  });
}

// ----- Модалка «Написать пользователю» -----
function openContactModal(loginName, source = "users") {
  const user = authState.users.find(u => u.login === loginName);
  if (!user) return;

  const subject = "ПиОЗвИС: сообщение от администратора";
  const body = `Здравствуйте, ${user.displayName}!\n\n`;

  authOverlayContent.innerHTML = `
    <div class="auth">
      <button type="button" class="overlay__close" id="authCloseBtn">×</button>
      <h2 class="auth__title">Написать пользователю</h2>

      <div class="contact-target">
        <div class="contact-target__name">${escapeHtml(user.displayName)}</div>
        <div class="contact-target__login">@${escapeHtml(user.login)}</div>
        <div class="contact-target__email ${user.email ? "" : "contact-target__email--none"}">
          ${user.email ? escapeHtml(user.email) : "email не указан"}
        </div>
      </div>

      ${!user.email ? `<p class="contact-warn">У пользователя не указан email. Вы можете скопировать текст сообщения и отправить вручную.</p>` : ""}

      <div class="editor__field">
        <span>Тема</span>
        <input type="text" id="contactSubject" value="${escapeHtml(subject)}" />
      </div>
      <div class="editor__field">
        <span>Сообщение</span>
        <textarea id="contactBody" rows="6">${escapeHtml(body)}</textarea>
      </div>
      <div class="auth__error" id="contactError" hidden></div>
      <div class="editor__actions">
        <button type="button" class="btn btn--primary" id="contactSend">Открыть в почтовом клиенте</button>
        <button type="button" class="btn btn--secondary" id="contactCopy">Скопировать email</button>
        <button type="button" class="btn btn--secondary" id="contactBack">← Назад</button>
      </div>
    </div>
  `;

  document.getElementById("authCloseBtn").onclick = closeAuthView;
  document.getElementById("contactBack").onclick = () => {
    if (source === "users") renderUsersView();
    else renderUsersProgressView();
  };

  document.getElementById("contactSend").onclick = () => {
    if (!user.email) {
      const err = document.getElementById("contactError");
      err.textContent = "У пользователя нет email. Укажите его в списке пользователей (кнопка ✎) или скопируйте текст сообщения вручную.";
      err.hidden = false;
      return;
    }
    const subj = document.getElementById("contactSubject").value;
    const body = document.getElementById("contactBody").value;
    const mailto = `mailto:${encodeURIComponent(user.email)}?subject=${encodeURIComponent(subj)}&body=${encodeURIComponent(body)}`;
    window.location.href = mailto;
  };

  document.getElementById("contactCopy").onclick = async () => {
    if (!user.email) { alert("У пользователя нет email"); return; }
    try {
      await navigator.clipboard.writeText(user.email);
      alert("Email скопирован: " + user.email);
    } catch {
      const inp = document.createElement("input");
      inp.value = user.email;
      document.body.appendChild(inp);
      inp.select();
      try { document.execCommand("copy"); } catch {}
      document.body.removeChild(inp);
      alert("Email скопирован: " + user.email);
    }
  };
}

// ============================================================
// ПРОГРЕСС И СПИСОК МОДУЛЕЙ
// ============================================================

function isTopicPassed(id) { return progressState[id]?.passed === true; }

const modulesGrid = document.getElementById("modulesGrid");

function renderModules() {
  const canEdit = canEditContent();
  const loggedIn = isLoggedIn();

  const pp = document.getElementById("progressPanel");
  if (pp) pp.hidden = !loggedIn;

  if (!loggedIn) {
    modulesGrid.innerHTML = `
      <div class="modules-lock">
        <div class="modules-lock__icon">🔒</div>
        <h3 class="modules-lock__title">Доступ к модулям закрыт</h3>
        <p class="modules-lock__text">
          Учебные модули, лекции и тесты доступны только зарегистрированным пользователям.
          Войдите или создайте аккаунт, чтобы начать обучение.
        </p>
        <div class="modules-lock__actions">
          <button type="button" class="btn btn--primary" id="lockLoginBtn">Войти</button>
          <button type="button" class="btn btn--secondary" id="lockRegisterBtn">Регистрация</button>
        </div>
      </div>
    `;
    document.getElementById("lockLoginBtn").onclick = () => openAuthView("login");
    document.getElementById("lockRegisterBtn").onclick = () => openAuthView("register");
    return;
  }

  const cards = courseData.map((mod) => {
    const total = mod.topics.length;
    const passed = mod.topics.filter((t) => isTopicPassed(t.id)).length;
    const percent = total ? Math.round((passed / total) * 100) : 0;
    const complete = total > 0 && passed === total;

    const editBtns = canEdit ? `
      <button class="module__edit" data-edit-module="${mod.id}" title="Редактировать">✎</button>
      <button class="module__delete" data-delete-module="${mod.id}" title="Удалить">✕</button>
    ` : "";

    return `
      <article class="module ${complete ? "module--complete" : ""}" data-module="${mod.id}">
        ${editBtns}
        <div class="module__head">
          <div class="module__icon">${escapeHtml(mod.icon)}</div>
          <div class="module__badge" ${complete ? "" : "hidden"}>✓</div>
        </div>
        <h3>${escapeHtml(mod.title)}</h3>
        <p>${escapeHtml(mod.short)}</p>
        <div class="module__mini">
          <div class="module__mini-bar"><div style="width:${percent}%"></div></div>
          <span class="module__mini-label">${passed}/${total} тем</span>
        </div>
        <button type="button" class="btn btn--primary module__open" data-open="${mod.id}">
          Открыть модуль →
        </button>
      </article>
    `;
  }).join("");

  const addCard = canEdit ? `
    <article class="module module--add">
      <button class="module__add-btn" id="addModuleBtn">
        <div class="module__add-icon">+</div>
        <div class="module__add-text">Добавить модуль</div>
      </button>
    </article>
  ` : "";

  modulesGrid.innerHTML = cards + addCard;
}

function updateProgress() {
  const totalTopics = courseData.reduce((s, m) => s + m.topics.length, 0);
  const passedTopics = courseData.reduce(
    (s, m) => s + m.topics.filter((t) => isTopicPassed(t.id)).length, 0
  );
  const completeModules = courseData.filter(
    (m) => m.topics.length > 0 && m.topics.every((t) => isTopicPassed(t.id))
  ).length;

  const percent = totalTopics ? Math.round((passedTopics / totalTopics) * 100) : 0;

  document.getElementById("progressValue").textContent = percent + "%";
  document.getElementById("progressFill").style.width = percent + "%";
  document.getElementById("progressTopics").textContent =
    `Пройдено тем: ${passedTopics} из ${totalTopics}`;
  document.getElementById("progressModules").textContent =
    `Модулей завершено: ${completeModules} из ${courseData.length}`;

  const certBtn = document.getElementById("certificateBtn");
  if (certBtn) {
    const allDone = totalTopics > 0 && passedTopics === totalTopics;
    certBtn.style.display = allDone && isLoggedIn() ? "" : "none";
  }
}

// ============================================================
// ОВЕРЛЕЙ МОДУЛЯ
// ============================================================

const overlay = document.getElementById("moduleView");
const overlayContent = document.getElementById("moduleViewContent");

let currentModuleId = null;
let currentView = "topics";
let currentTopicId = null;
let currentLectureIndex = 0;

function closeOverlay() {
  overlay.hidden = true;
  document.body.style.overflow = "";
  currentModuleId = null;
  currentView = "topics";
  currentTopicId = null;
  currentLectureIndex = 0;
}

async function openModule(modId) {
  if (!isLoggedIn()) { openAuthView("login"); return; }
  currentModuleId = modId;
  currentView = "topics";
  currentTopicId = null;
  currentLectureIndex = 0;
  overlay.hidden = false;
  document.body.style.overflow = "hidden";
  await loadFiles();
  renderModuleView();
}

function renderModuleView() {
  if (!currentModuleId) return;
  const mod = courseData.find((m) => m.id === currentModuleId);
  if (!mod) { closeOverlay(); return; }

  if (currentView === "test" && currentTopicId) renderTestView(mod, currentTopicId);
  else if (currentView === "lectures" && currentTopicId) renderLecturesView(mod, currentTopicId);
  else if (currentView === "lecture" && currentTopicId) renderLectureView(mod, currentTopicId);
  else if (currentView === "files" && currentTopicId) renderFilesView(mod, currentTopicId);
  else renderTopicsView(mod);
}

// ============================================================
// СПИСОК ТЕМ МОДУЛЯ
// ============================================================

function renderTopicsView(mod) {
  const canEdit = canEditContent();

  const topicsHTML = mod.topics.length
    ? mod.topics.map((topic, idx) => {
        const res = progressState[topic.id];
        const passed = res?.passed === true;
        let status, statusClass;

        if (passed) {
          status = `✓ Пройден (${res.score}/${res.total})`;
          statusClass = "topic__status--pass";
        } else if (res) {
          status = `✗ Не сдан (${res.score}/${res.total})`;
          statusClass = "topic__status--fail";
        } else {
          status = "Не пройден";
          statusClass = "topic__status--none";
        }

        const lectures = lecturesData[topic.id] || [];
        const files = filesByTopic[topic.id] || [];
        const hasTest = topic.test && topic.test.length > 0;

        let testBtn = "";
        if (hasTest) {
          const label = res ? "Пройти заново" : "Пройти тест";
          testBtn = `<button type="button" class="btn btn--primary topic__btn" data-test="${topic.id}">${label}</button>`;
        } else if (canEdit) {
          testBtn = `<button type="button" class="btn btn--primary topic__btn" data-test="${topic.id}">Добавить тест</button>`;
        }

        const editBtns = canEdit ? `
          <button type="button" class="btn btn--icon topic__btn" data-edit-topic="${topic.id}" title="Редактировать">✎</button>
          <button type="button" class="btn btn--icon btn--danger topic__btn" data-delete-topic="${topic.id}" title="Удалить">✕</button>
        ` : "";

        return `
          <li class="topic">
            <div class="topic__info">
              <span class="topic__num">${idx + 1}</span>
              <div>
                <div class="topic__title">${escapeHtml(topic.title)}</div>
                <div class="topic__status ${statusClass}">${status}</div>
              </div>
            </div>
            <div class="topic__actions">
              <button type="button" class="btn btn--secondary topic__btn" data-lectures="${topic.id}">
                Лекции${lectures.length ? ` (${lectures.length})` : ""}
              </button>
              <button type="button" class="btn btn--secondary topic__btn" data-files="${topic.id}">
                📎 Файлы${files.length ? ` (${files.length})` : ""}
              </button>
              ${testBtn}
              ${editBtns}
            </div>
          </li>
        `;
      }).join("")
    : `<p class="triples__empty">В модуле пока нет тем.${canEdit ? " Нажмите «+ Добавить тему»." : ""}</p>`;

  const addBtn = canEdit
    ? `<div class="topics__add-wrap"><button type="button" class="btn btn--secondary topics__add" id="addTopicBtn">+ Добавить тему</button></div>`
    : "";

  overlayContent.innerHTML = `
    <div class="module-view">
      <button type="button" class="overlay__close" id="closeModuleBtn">×</button>
      <div class="module-view__head">
        <div class="module__icon module__icon--lg">${escapeHtml(mod.icon)}</div>
        <div>
          <h2>${escapeHtml(mod.title)}</h2>
          <p>${escapeHtml(mod.short)}</p>
        </div>
      </div>
      <ul class="topics">${topicsHTML}</ul>
      ${addBtn}
    </div>
  `;

  document.getElementById("closeModuleBtn").addEventListener("click", closeOverlay);
  const addTopicBtn = document.getElementById("addTopicBtn");
  if (addTopicBtn) addTopicBtn.addEventListener("click", () => openTopicEditor(mod.id, null));

  overlayContent.querySelectorAll("[data-test]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const tid = btn.dataset.test;
      const t = mod.topics.find((x) => x.id === tid);
      if (t && t.test && t.test.length > 0) {
        currentView = "test";
        currentTopicId = tid;
        renderModuleView();
      } else {
        openTestEditor(mod.id, tid);
      }
    });
  });

  overlayContent.querySelectorAll("[data-lectures]").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentView = "lectures";
      currentTopicId = btn.dataset.lectures;
      currentLectureIndex = 0;
      renderModuleView();
    });
  });

  overlayContent.querySelectorAll("[data-files]").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentView = "files";
      currentTopicId = btn.dataset.files;
      renderModuleView();
    });
  });

  overlayContent.querySelectorAll("[data-edit-topic]").forEach((btn) => {
    btn.addEventListener("click", () => openTopicEditor(mod.id, btn.dataset.editTopic));
  });

  overlayContent.querySelectorAll("[data-delete-topic]").forEach((btn) => {
    btn.addEventListener("click", () => deleteTopic(mod.id, btn.dataset.deleteTopic));
  });
}

// ============================================================
// СПИСОК ЛЕКЦИЙ ТЕМЫ
// ============================================================

function renderLecturesView(mod, topicId) {
  const topic = mod.topics.find((t) => t.id === topicId);
  if (!topic) return;

  const canEdit = canEditContent();
  const lectures = lecturesData[topicId] || [];

  const itemsHTML = lectures.length
    ? lectures.map((lec, i) => `
        <li class="lecture-item">
          <div class="lecture-item__num">${i + 1}</div>
          <div class="lecture-item__title">${escapeHtml(lec.t)}</div>
          <div class="lecture-item__actions">
            <button type="button" class="btn btn--primary topic__btn" data-lecture="${i}">Читать →</button>
            ${canEdit ? `
              <button type="button" class="btn btn--icon topic__btn" data-edit-lecture="${i}" title="Редактировать">✎</button>
              <button type="button" class="btn btn--icon btn--danger topic__btn" data-delete-lecture="${i}" title="Удалить">✕</button>
            ` : ""}
          </div>
        </li>
      `).join("")
    : `<p class="triples__empty">Лекций пока нет.${canEdit ? " Нажмите «+ Добавить лекцию»." : ""}</p>`;

  const addBtn = canEdit
    ? `<div class="topics__add-wrap"><button type="button" class="btn btn--secondary topics__add" id="addLectureBtn">+ Добавить лекцию</button></div>`
    : "";

  overlayContent.innerHTML = `
    <div class="lectures">
      <button type="button" class="overlay__close" id="closeModuleBtn">×</button>
      <button type="button" class="test__back" id="backToTopics">← К списку тем</button>
      <h2 class="test__title">${escapeHtml(topic.title)}</h2>
      <p class="test__hint">Лекции по теме.</p>
      <ul class="lectures-list">${itemsHTML}</ul>
      ${addBtn}
    </div>
  `;

  document.getElementById("closeModuleBtn").addEventListener("click", closeOverlay);
  document.getElementById("backToTopics").addEventListener("click", () => {
    currentView = "topics";
    currentTopicId = null;
    renderModuleView();
  });
  const addLectureBtn = document.getElementById("addLectureBtn");
  if (addLectureBtn) addLectureBtn.addEventListener("click", () => openLectureEditor(topicId, null));

  overlayContent.querySelectorAll("[data-lecture]").forEach((btn) => {
    btn.addEventListener("click", () => {
      currentLectureIndex = Number(btn.dataset.lecture);
      currentView = "lecture";
      renderModuleView();
    });
  });

  overlayContent.querySelectorAll("[data-edit-lecture]").forEach((btn) => {
    btn.addEventListener("click", () => openLectureEditor(topicId, Number(btn.dataset.editLecture)));
  });

  overlayContent.querySelectorAll("[data-delete-lecture]").forEach((btn) => {
    btn.addEventListener("click", () => deleteLecture(topicId, Number(btn.dataset.deleteLecture)));
  });
}

// ============================================================
// ПРОСМОТР ОДНОЙ ЛЕКЦИИ
// ============================================================

function renderLectureView(mod, topicId) {
  const topic = mod.topics.find((t) => t.id === topicId);
  if (!topic) return;

  const canEdit = canEditContent();
  const lectures = lecturesData[topicId] || [];
  const lec = lectures[currentLectureIndex];
  if (!lec) return;

  const bulletsHTML = lec.b.map((line) => `<li>${escapeHtml(line)}</li>`).join("");
  const keyHTML = lec.k ? `
    <div class="lecture__key">
      <div class="lecture__key-label">Главное</div>
      <div class="lecture__key-text">${escapeHtml(lec.k)}</div>
    </div>
  ` : "";

  const editBtns = canEdit ? `
    <div class="lecture__actions">
      <button type="button" class="test__edit" id="editCurrentLecture">✎ Редактировать</button>
      <button type="button" class="test__edit lecture__delete" id="deleteCurrentLecture">✕ Удалить</button>
    </div>
  ` : "";

  const prevBtn = currentLectureIndex > 0
    ? `<button type="button" class="btn btn--secondary topic__btn" id="prevLecture">← Предыдущая</button>`
    : "";
  const nextBtn = currentLectureIndex < lectures.length - 1
    ? `<button type="button" class="btn btn--primary topic__btn" id="nextLecture">Следующая →</button>`
    : "";

  overlayContent.innerHTML = `
    <div class="lecture">
      <button type="button" class="overlay__close" id="closeModuleBtn">×</button>
      <button type="button" class="test__back" id="backToLectures">← К списку лекций</button>
      <button type="button" class="test__back" id="backToTopics">← К списку тем</button>
      ${editBtns}

      <h2 class="lecture__title">${escapeHtml(lec.t)}</h2>
      <p class="lecture__topic">Тема: ${escapeHtml(topic.title)}</p>

      <ul class="lecture__body">${bulletsHTML}</ul>
      ${keyHTML}

      <div class="lecture__nav">${prevBtn}${nextBtn}</div>
    </div>
  `;

  document.getElementById("closeModuleBtn").addEventListener("click", closeOverlay);
  document.getElementById("backToLectures").addEventListener("click", () => {
    currentView = "lectures";
    renderModuleView();
  });
  document.getElementById("backToTopics").addEventListener("click", () => {
    currentView = "topics";
    currentTopicId = null;
    renderModuleView();
  });

  const editCur = document.getElementById("editCurrentLecture");
  if (editCur) editCur.onclick = () => openLectureEditor(topicId, currentLectureIndex, "lecture");
  const delCur = document.getElementById("deleteCurrentLecture");
  if (delCur) delCur.onclick = () => deleteLecture(topicId, currentLectureIndex);

  const prevEl = document.getElementById("prevLecture");
  if (prevEl) prevEl.addEventListener("click", () => {
    currentLectureIndex -= 1;
    renderModuleView();
  });

  const nextEl = document.getElementById("nextLecture");
  if (nextEl) nextEl.addEventListener("click", () => {
    currentLectureIndex += 1;
    renderModuleView();
  });
}

// ============================================================
// ФАЙЛЫ ТЕМЫ
// ============================================================

function renderFilesView(mod, topicId) {
  const topic = mod.topics.find((t) => t.id === topicId);
  if (!topic) return;

  const canEdit = canEditContent();
  const files = filesByTopic[topicId] || [];

  const filesHTML = files.length
    ? files.slice().sort((a, b) => b.uploadedAt - a.uploadedAt).map((f) => `
        <li class="file-item">
          <div class="file-item__icon">📎</div>
          <div class="file-item__info">
            <div class="file-item__name" title="${escapeHtml(f.name)}">${escapeHtml(f.name)}</div>
            <div class="file-item__meta">${formatSize(f.size)} · ${formatDate(f.uploadedAt)}</div>
          </div>
          <div class="file-item__actions">
            <button type="button" class="btn btn--secondary topic__btn" data-download="${f.id}">Скачать</button>
            ${canEdit ? `<button type="button" class="btn btn--danger topic__btn" data-delete-file="${f.id}">Удалить</button>` : ""}
          </div>
        </li>
      `).join("")
    : `<p class="files-empty">Файлы ещё не загружены.${canEdit ? "" : " Загружать файлы могут только ассистент и администратор."}</p>`;

  const uploadBlock = canEdit ? `
    <div class="files-upload">
      <input type="file" id="fileInput" accept=".doc,.docx,.pdf,.txt,.rtf,.odt" hidden />
      <button type="button" class="btn btn--primary" id="uploadBtn">📤 Загрузить файл</button>
      <span class="files-upload__hint">До 10 МБ · .doc, .docx, .pdf, .txt</span>
    </div>
  ` : "";

  overlayContent.innerHTML = `
    <div class="files-view">
      <button type="button" class="overlay__close" id="closeModuleBtn">×</button>
      <button type="button" class="test__back" id="backToTopics">← К списку тем</button>
      <h2 class="test__title">${escapeHtml(topic.title)}</h2>
      <p class="test__hint">Учебные материалы. Файлы хранятся локально в вашем браузере.</p>
      ${uploadBlock}
      <ul class="files-list">${filesHTML}</ul>
    </div>
  `;

  document.getElementById("closeModuleBtn").addEventListener("click", closeOverlay);
  document.getElementById("backToTopics").addEventListener("click", () => {
    currentView = "topics";
    currentTopicId = null;
    renderModuleView();
  });

  const fileInput = document.getElementById("fileInput");
  const uploadBtn = document.getElementById("uploadBtn");
  if (uploadBtn && fileInput) {
    uploadBtn.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", async (e) => {
      const file = e.target.files[0];
      fileInput.value = "";
      if (!file) return;
      if (file.size > 10 * 1024 * 1024) { alert("Файл слишком большой. Максимум 10 МБ."); return; }
      try {
        await addFileRecord({
          id: "f_" + Date.now() + "_" + Math.random().toString(36).slice(2),
          topicId: topicId,
          name: file.name,
          size: file.size,
          type: file.type,
          data: file.slice(0, file.size, file.type),
          uploadedAt: Date.now(),
        });
        await loadFiles();
        renderModuleView();
      } catch (err) {
        console.error(err);
        alert("Не удалось сохранить файл.");
      }
    });
  }

  overlayContent.querySelectorAll("[data-download]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const f = (filesByTopic[topicId] || []).find((x) => x.id === btn.dataset.download);
      if (!f) return;
      const url = URL.createObjectURL(f.data);
      const a = document.createElement("a");
      a.href = url;
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
  });

  overlayContent.querySelectorAll("[data-delete-file]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      if (!confirm("Удалить файл?")) return;
      try {
        await deleteFileRecord(btn.dataset.deleteFile);
        await loadFiles();
        renderModuleView();
      } catch (err) {
        console.error(err);
        alert("Не удалось удалить файл.");
      }
    });
  });
}

// ============================================================
// ТЕСТ ПО ТЕМЕ
// ============================================================

function renderTestView(mod, topicId) {
  const topic = mod.topics.find((t) => t.id === topicId);
  if (!topic) return;

  if (!isLoggedIn()) {
    overlayContent.innerHTML = `
      <div class="test">
        <button type="button" class="overlay__close" id="closeModuleBtn">×</button>
        <button type="button" class="test__back" id="testBack">← К списку тем</button>
        <h2 class="test__title">${escapeHtml(topic.title)}</h2>
        <p class="test__hint">Войдите, чтобы пройти тест и сохранить результат.</p>
        <div class="test__empty-actions">
          <button type="button" class="btn btn--primary" id="gotoLoginBtn">Войти</button>
        </div>
      </div>
    `;
    document.getElementById("closeModuleBtn").onclick = closeOverlay;
    document.getElementById("testBack").onclick = () => {
      currentView = "topics"; currentTopicId = null; renderModuleView();
    };
    document.getElementById("gotoLoginBtn").onclick = () => openAuthView("login");
    return;
  }

  if (!topic.test || topic.test.length === 0) {
    overlayContent.innerHTML = `
      <div class="test">
        <button type="button" class="overlay__close" id="closeModuleBtn">×</button>
        <button type="button" class="test__back" id="testBack">← К списку тем</button>
        <h2 class="test__title">${escapeHtml(topic.title)}</h2>
        <p class="test__hint">Тест по этой теме ещё не добавлен.</p>
        ${canEditContent() ? `<div class="test__empty-actions"><button type="button" class="btn btn--primary" id="addTestBtn">+ Добавить тест</button></div>` : ""}
      </div>
    `;
    document.getElementById("closeModuleBtn").onclick = closeOverlay;
    document.getElementById("testBack").onclick = () => {
      currentView = "topics"; currentTopicId = null; renderModuleView();
    };
    const addTestBtn = document.getElementById("addTestBtn");
    if (addTestBtn) addTestBtn.onclick = () => openTestEditor(mod.id, topicId);
    return;
  }

  const questionsHTML = topic.test.map((q, qi) => `
    <div class="test__question" data-q="${qi}">
      <p class="test__q"><span class="test__num">${qi + 1}.</span> ${escapeHtml(q.q)}</p>
      <div class="test__opts">
        ${q.opts.map((o, oi) => `
          <label class="test__opt">
            <input type="radio" name="q${qi}" value="${oi}" />
            <span>${escapeHtml(o)}</span>
          </label>
        `).join("")}
      </div>
    </div>
  `).join("");

  const editBtn = canEditContent()
    ? `<button type="button" class="test__edit" id="editTestBtn">✎ Редактировать тест</button>`
    : "";

  overlayContent.innerHTML = `
    <div class="test">
      <button type="button" class="overlay__close" id="closeModuleBtn">×</button>
      <button type="button" class="test__back" id="testBack">← К списку тем</button>
      ${editBtn}
      <h2 class="test__title">${escapeHtml(topic.title)}</h2>
      <p class="test__hint">Ответьте на все вопросы и нажмите «Проверить». Для зачёта нужно ≥ 60% правильных ответов.</p>
      <form id="testForm">
        ${questionsHTML}
        <div class="test__actions">
          <button type="submit" class="btn btn--primary" id="testSubmit">Проверить</button>
        </div>
      </form>
      <div id="testResult"></div>
    </div>
  `;

  document.getElementById("closeModuleBtn").onclick = closeOverlay;
  document.getElementById("testBack").onclick = () => {
    currentView = "topics"; currentTopicId = null; renderModuleView();
  };
  const editTestBtn = document.getElementById("editTestBtn");
  if (editTestBtn) editTestBtn.onclick = () => openTestEditor(mod.id, topicId);

  const form = document.getElementById("testForm");

  form.onsubmit = (e) => {
    e.preventDefault();
    const unanswered = topic.test.some(
      (_, qi) => !form.querySelector(`input[name="q${qi}"]:checked`)
    );
    if (unanswered) { alert("Ответьте на все вопросы перед проверкой."); return; }

    let score = 0;
    const details = topic.test.map((q, qi) => {
      const selected = Number(form.querySelector(`input[name="q${qi}"]:checked`).value);
      const correct = selected === q.right;
      if (correct) score += 1;
      return { q, selected, correct };
    });

    const total = topic.test.length;
    const passed = score / total >= 0.6;

    progressState[topic.id] = { passed, score, total };
    saveProgress();

    details.forEach((d, qi) => {
      const qEl = form.querySelector(`.test__question[data-q="${qi}"]`);
      qEl.querySelectorAll(".test__opt").forEach((label, oi) => {
        label.querySelector("input").disabled = true;
        if (oi === d.q.right) label.classList.add("test__opt--right");
        if (oi === d.selected && !d.correct) label.classList.add("test__opt--wrong");
      });
      const why = document.createElement("p");
      why.className = "test__why " + (d.correct ? "test__why--ok" : "test__why--fail");
      why.textContent = (d.correct ? "✓ Верно. " : "✗ Неверно. ") + d.q.why;
      qEl.append(why);
    });

    document.getElementById("testResult").innerHTML = `
      <div class="test__result ${passed ? "test__result--pass" : "test__result--fail"}">
        <div class="test__score"><b>${score}</b> / ${total}</div>
        <div class="test__verdict">${passed ? "✓ Тест пройден!" : "✗ Тест не пройден"}</div>
        <div class="test__verdict-sub">
          ${passed ? "Тема зачтена. Можно переходить к следующей." : "Попробуйте ещё раз — нужно ≥ 60% правильных ответов."}
        </div>
        <div class="test__result-actions">
          <button type="button" class="btn btn--secondary" id="testRetry">Пройти заново</button>
          <button type="button" class="btn btn--primary" id="testBackToTopics">К темам модуля</button>
        </div>
      </div>
    `;

    document.getElementById("testSubmit").hidden = true;
    document.getElementById("testRetry").onclick = () => renderModuleView();
    document.getElementById("testBackToTopics").onclick = () => {
      currentView = "topics"; currentTopicId = null; renderModuleView();
    };

    renderModules();
    updateProgress();
  };
}

// ============================================================
// РЕДАКТОРЫ
// ============================================================

function openModuleEditor(modId = null) {
  if (!canEditContent()) return;
  const mod = modId ? courseData.find((m) => m.id === modId) : null;
  const isNew = !mod;
  const data = mod
    ? { icon: mod.icon, title: mod.title, short: mod.short }
    : { icon: "📘", title: "", short: "" };

  overlay.hidden = false;
  document.body.style.overflow = "hidden";

  overlayContent.innerHTML = `
    <div class="editor">
      <button type="button" class="overlay__close" id="editorClose">×</button>
      <h2 class="editor__title">${isNew ? "Новый модуль" : "Редактировать модуль"}</h2>
      <form id="editorForm" class="editor__form">
        <label class="editor__field">
          <span>Иконка (эмодзи)</span>
          <input type="text" id="fIcon" value="${escapeHtml(data.icon)}" maxlength="4" />
        </label>
        <label class="editor__field">
          <span>Название *</span>
          <input type="text" id="fTitle" value="${escapeHtml(data.title)}" required />
        </label>
        <label class="editor__field">
          <span>Краткое описание</span>
          <textarea id="fShort" rows="3">${escapeHtml(data.short)}</textarea>
        </label>
        <div class="editor__actions">
          <button type="submit" class="btn btn--primary">Сохранить</button>
          <button type="button" class="btn btn--secondary" id="editorCancel">Отмена</button>
        </div>
      </form>
    </div>
  `;

  const close = () => { renderModules(); updateProgress(); closeOverlay(); };
  document.getElementById("editorClose").onclick = close;
  document.getElementById("editorCancel").onclick = close;

  document.getElementById("editorForm").onsubmit = (e) => {
    e.preventDefault();
    const icon = document.getElementById("fIcon").value.trim() || "📘";
    const title = document.getElementById("fTitle").value.trim();
    const short = document.getElementById("fShort").value.trim();
    if (!title) { alert("Введите название модуля"); return; }
    if (isNew) {
      courseData.push({ id: genId("mod"), icon, title, short, topics: [] });
    } else {
      mod.icon = icon; mod.title = title; mod.short = short;
    }
    saveCourse();
    close();
  };
}

function openTopicEditor(modId, topicId = null) {
  if (!canEditContent()) return;
  const mod = courseData.find((m) => m.id === modId);
  if (!mod) return;
  const topic = topicId ? mod.topics.find((t) => t.id === topicId) : null;
  const isNew = !topic;
  const data = topic ? { title: topic.title } : { title: "" };

  overlay.hidden = false;
  document.body.style.overflow = "hidden";

  overlayContent.innerHTML = `
    <div class="editor">
      <button type="button" class="overlay__close" id="editorClose">×</button>
      <h2 class="editor__title">${isNew ? "Новая тема" : "Редактировать тему"}</h2>
      <form id="editorForm" class="editor__form">
        <label class="editor__field">
          <span>Название темы *</span>
          <input type="text" id="fTitle" value="${escapeHtml(data.title)}" required />
        </label>
        <div class="editor__actions">
          <button type="submit" class="btn btn--primary">Сохранить</button>
          <button type="button" class="btn btn--secondary" id="editorCancel">Отмена</button>
        </div>
      </form>
    </div>
  `;

  const close = () => { currentView = "topics"; currentTopicId = null; renderModuleView(); renderModules(); updateProgress(); };
  document.getElementById("editorClose").onclick = close;
  document.getElementById("editorCancel").onclick = close;

  document.getElementById("editorForm").onsubmit = (e) => {
    e.preventDefault();
    const title = document.getElementById("fTitle").value.trim();
    if (!title) { alert("Введите название темы"); return; }
    if (isNew) {
      mod.topics.push({ id: genId("top"), title, test: [] });
    } else {
      topic.title = title;
    }
    saveCourse();
    close();
  };
}

function openLectureEditor(topicId, lectureIndex = null, returnView = "lectures") {
  if (!canEditContent()) return;
  const lectures = lecturesData[topicId] || [];
  const lec = lectureIndex !== null ? lectures[lectureIndex] : null;
  const isNew = !lec;
  const data = lec ? { t: lec.t, b: lec.b, k: lec.k || "" } : { t: "", b: [""], k: "" };

  overlay.hidden = false;
  document.body.style.overflow = "hidden";

  overlayContent.innerHTML = `
    <div class="editor">
      <button type="button" class="overlay__close" id="editorClose">×</button>
      <h2 class="editor__title">${isNew ? "Новая лекция" : "Редактировать лекцию"}</h2>
      <form id="editorForm" class="editor__form">
        <label class="editor__field">
          <span>Название лекции *</span>
          <input type="text" id="fTitle" value="${escapeHtml(data.t)}" required />
        </label>
        <label class="editor__field">
          <span>Тезисы (каждый с новой строки)</span>
          <textarea id="fBody" rows="8">${escapeHtml(data.b.join("\n"))}</textarea>
        </label>
        <label class="editor__field">
          <span>Главное (необязательно)</span>
          <textarea id="fKey" rows="2">${escapeHtml(data.k)}</textarea>
        </label>
        <div class="editor__actions">
          <button type="submit" class="btn btn--primary">Сохранить</button>
          <button type="button" class="btn btn--secondary" id="editorCancel">Отмена</button>
        </div>
      </form>
    </div>
  `;

  const close = () => {
    currentView = returnView;
    currentTopicId = topicId;
    renderModuleView();
  };
  document.getElementById("editorClose").onclick = close;
  document.getElementById("editorCancel").onclick = close;

  document.getElementById("editorForm").onsubmit = (e) => {
    e.preventDefault();
    const t = document.getElementById("fTitle").value.trim();
    const bodyRaw = document.getElementById("fBody").value;
    const k = document.getElementById("fKey").value.trim();
    if (!t) { alert("Введите название лекции"); return; }
    const b = bodyRaw.split("\n").map((s) => s.trim()).filter((s) => s.length > 0);
    if (b.length === 0) { alert("Добавьте хотя бы один тезис"); return; }
    if (!lecturesData[topicId]) lecturesData[topicId] = [];
    if (isNew) lecturesData[topicId].push({ t, b, k });
    else lecturesData[topicId][lectureIndex] = { t, b, k };
    saveLectures();
    close();
  };
}

function openTestEditor(modId, topicId) {
  if (!canEditContent()) return;
  const mod = courseData.find((m) => m.id === modId);
  if (!mod) return;
  const topic = mod.topics.find((t) => t.id === topicId);
  if (!topic) return;

  let test = deepClone(topic.test || []);

  overlay.hidden = false;
  document.body.style.overflow = "hidden";

  const closeEditor = () => {
    currentView = "test";
    currentTopicId = topicId;
    renderModuleView();
    renderModules();
    updateProgress();
  };

  function renderEditor() {
    const questionsHTML = test.length
      ? test.map((q, qi) => `
          <div class="qedit">
            <div class="qedit__head">
              <b>Вопрос ${qi + 1}</b>
              <button type="button" class="qedit__remove" data-remove-q="${qi}">✕ Удалить вопрос</button>
            </div>
            <label class="editor__field">
              <span>Текст вопроса</span>
              <input type="text" data-q="${qi}" data-field="q" value="${escapeHtml(q.q)}" />
            </label>
            <div class="qedit__opts">
              ${q.opts.map((o, oi) => `
                <div class="qedit__opt">
                  <input type="radio" name="right_${qi}" value="${oi}" data-q="${qi}" data-field="right" ${oi === q.right ? "checked" : ""} title="Правильный ответ" />
                  <input type="text" data-q="${qi}" data-opt="${oi}" value="${escapeHtml(o)}" placeholder="Вариант ${oi + 1}" />
                </div>
              `).join("")}
            </div>
            <label class="editor__field">
              <span>Пояснение к ответу</span>
              <input type="text" data-q="${qi}" data-field="why" value="${escapeHtml(q.why || "")}" />
            </label>
          </div>
        `).join("")
      : `<p class="triples__empty">Вопросов пока нет. Нажмите «+ Добавить вопрос».</p>`;

    overlayContent.innerHTML = `
      <div class="editor editor--wide">
        <button type="button" class="overlay__close" id="editorClose">×</button>
        <h2 class="editor__title">Редактировать тест: ${escapeHtml(topic.title)}</h2>
        <p class="test__hint">Отметьте правильный ответ радиокнопкой слева от варианта.</p>
        <form id="editorForm">
          <div id="questionsContainer">${questionsHTML}</div>
          <div class="editor__actions">
            <button type="button" class="btn btn--secondary" id="addQuestion">+ Добавить вопрос</button>
            <button type="submit" class="btn btn--primary">Сохранить</button>
            <button type="button" class="btn btn--secondary" id="editorCancel">Отмена</button>
          </div>
        </form>
      </div>
    `;

    document.getElementById("editorClose").onclick = closeEditor;
    document.getElementById("editorCancel").onclick = closeEditor;

    document.getElementById("addQuestion").onclick = () => {
      test.push({ q: "", opts: ["", "", ""], right: 0, why: "" });
      renderEditor();
    };

    overlayContent.querySelectorAll("[data-remove-q]").forEach((btn) => {
      btn.onclick = () => { test.splice(Number(btn.dataset.removeQ), 1); renderEditor(); };
    });
    overlayContent.querySelectorAll("[data-field='q']").forEach((inp) => {
      inp.oninput = () => { test[Number(inp.dataset.q)].q = inp.value; };
    });
    overlayContent.querySelectorAll("[data-opt]").forEach((inp) => {
      inp.oninput = () => { test[Number(inp.dataset.q)].opts[Number(inp.dataset.opt)] = inp.value; };
    });
    overlayContent.querySelectorAll("[data-field='why']").forEach((inp) => {
      inp.oninput = () => { test[Number(inp.dataset.q)].why = inp.value; };
    });
    overlayContent.querySelectorAll("[data-field='right']").forEach((inp) => {
      inp.onchange = () => { test[Number(inp.dataset.q)].right = Number(inp.value); };
    });

    document.getElementById("editorForm").onsubmit = (e) => {
      e.preventDefault();
      for (const q of test) {
        if (!q.q.trim()) { alert("Заполните текст всех вопросов"); return; }
        if (q.opts.some((o) => !o.trim())) { alert("Заполните все варианты ответов"); return; }
        if (!q.why.trim()) { alert("Добавьте пояснение к каждому вопросу"); return; }
      }
      topic.test = test;
      saveCourse();
      closeEditor();
    };
  }

  renderEditor();
}

// ============================================================
// УДАЛЕНИЕ
// ============================================================

async function deleteModule(modId) {
  if (!canEditContent()) return;
  const mod = courseData.find((m) => m.id === modId);
  if (!mod) return;
  if (!confirm(`Удалить модуль «${mod.title}»? Все темы, лекции, тесты и файлы модуля также будут удалены.`)) return;

  for (const t of mod.topics) {
    delete lecturesData[t.id];
    for (const login_ in progressData) delete progressData[login_][t.id];
    await deleteFilesByTopic(t.id);
  }
  courseData = courseData.filter((m) => m.id !== modId);
  saveCourse(); saveLectures(); saveLS(PROGRESS_KEY, progressData);
  renderModules(); updateProgress();
}

async function deleteTopic(modId, topicId) {
  if (!canEditContent()) return;
  const mod = courseData.find((m) => m.id === modId);
  if (!mod) return;
  const topic = mod.topics.find((t) => t.id === topicId);
  if (!topic) return;
  if (!confirm(`Удалить тему «${topic.title}»? Лекции, тест и файлы также будут удалены.`)) return;

  mod.topics = mod.topics.filter((t) => t.id !== topicId);
  delete lecturesData[topicId];
  delete progressState[topicId];
  for (const login_ in progressData) delete progressData[login_][topicId];
  await deleteFilesByTopic(topicId);
  saveCourse(); saveLectures(); saveLS(PROGRESS_KEY, progressData);
  renderModuleView(); renderModules(); updateProgress();
}

function deleteLecture(topicId, lectureIndex) {
  if (!canEditContent()) return;
  const lectures = lecturesData[topicId] || [];
  const lec = lectures[lectureIndex];
  if (!lec) return;
  if (!confirm(`Удалить лекцию «${lec.t}»?`)) return;
  lectures.splice(lectureIndex, 1);
  saveLectures();
  currentView = "lectures";
  currentTopicId = topicId;
  renderModuleView();
}

// ============================================================
// СОБЫТИЯ
// ============================================================
document.getElementById("exportCourse").addEventListener("click", exportCourse);
document.getElementById("importCourse").addEventListener("click", () => {
  document.getElementById("importCourseFile").click();
});
document.getElementById("importCourseFile").addEventListener("change", (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (file) importCourseFile(file);
});

modulesGrid.addEventListener("click", (e) => {
  const open = e.target.closest("[data-open]");
  if (open) { openModule(open.dataset.open); return; }
  const edit = e.target.closest("[data-edit-module]");
  if (edit) { openModuleEditor(edit.dataset.editModule); return; }
  const del = e.target.closest("[data-delete-module]");
  if (del) { deleteModule(del.dataset.deleteModule); return; }
  if (e.target.closest("#addModuleBtn")) { openModuleEditor(null); return; }
});

document.getElementById("certificateBtn").addEventListener("click", openCertificate);


overlay.addEventListener("click", (e) => { if (e.target === overlay) closeOverlay(); });

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!overlay.hidden) closeOverlay();
    else if (authOverlay && !authOverlay.hidden) closeAuthView();
  }
});

document.getElementById("resetProgress").addEventListener("click", () => {
  if (!isLoggedIn()) return;
  if (!confirm("Сбросить ваш прогресс по курсу?")) return;
  progressState = {};
  saveProgress();
  renderModules();
  updateProgress();
});

document.getElementById("resetCourse").addEventListener("click", () => {
  if (!isAdmin()) return;
  if (!confirm("Сбросить ВЕСЬ курс (модули, темы, лекции, тесты) к исходным? Прогресс всех пользователей также будет удалён.")) return;
  courseData = deepClone(COURSE);
  lecturesData = deepClone(LECTURES);
  progressData = {};
  progressState = {};
  saveCourse(); saveLectures(); saveLS(PROGRESS_KEY, progressData);
  closeOverlay();
  renderModules(); updateProgress();
});

// ============================================================
// ЭКСПОРТ / ИМПОРТ КУРСА
// ============================================================

function exportCourse() {
  if (!canEditContent()) return;
  const data = {
    version: 1,
    exportedAt: new Date().toISOString(),
    course: courseData,
    lectures: lecturesData
  };
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `piozvis-course-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function importCourseFile(file) {
  if (!canEditContent()) return;
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = JSON.parse(e.target.result);
      if (!data.course || !data.lectures) {
        alert("Неверный формат файла. Ожидаются поля course и lectures.");
        return;
      }
      if (!Array.isArray(data.course)) {
        alert("Поле course должно быть массивом.");
        return;
      }
      if (!confirm("Импортировать курс? Текущие модули, темы, лекции и тесты будут заменены.")) return;
      courseData = data.course;
      lecturesData = data.lectures;
      saveCourse();
      saveLectures();
      closeOverlay();
      renderModules();
      updateProgress();
      alert("Курс импортирован. Прогресс пользователей сохранён.");
    } catch (err) {
      alert("Ошибка чтения файла: " + err.message);
    }
  };
  reader.readAsText(file);
}

// ============================================================
// ИНИЦИАЛИЗАЦИЯ
// ============================================================

loadProgressForCurrentUser();
renderAuthArea();
renderModules();
updateProgress();

function syncRoleUI() {
  const rp = document.getElementById("resetProgress");
  const rc = document.getElementById("resetCourse");
  const ex = document.getElementById("exportCourse");
  const im = document.getElementById("importCourse");
  if (rp) rp.style.display = isLoggedIn() ? "" : "none";
  if (rc) rc.style.display = isAdmin() ? "" : "none";
  if (ex) ex.style.display = canEditContent() ? "" : "none";
  if (im) im.style.display = canEditContent() ? "" : "none";
}

// ============================================================
// СЕРТИФИКАТ
// ============================================================

function openCertificate() {
  const user = getCurrentUser();
  if (!user) return;

  const totalTopics = courseData.reduce((s, m) => s + m.topics.length, 0);
  const passedTopics = courseData.reduce(
    (s, m) => s + m.topics.filter((t) => isTopicPassed(t.id)).length, 0
  );

  if (totalTopics === 0 || passedTopics < totalTopics) {
    alert("Сертификат доступен после прохождения всех тем курса.");
    return;
  }

  const date = new Date().toLocaleDateString("ru-RU", {
    day: "numeric", month: "long", year: "numeric"
  });

  authOverlay.hidden = false;
  document.body.style.overflow = "hidden";

  authOverlayContent.innerHTML = `
    <div class="certificate">
      <button type="button" class="overlay__close no-print" id="certClose1">×</button>

      <div class="certificate__seal">🎓</div>
      <div class="certificate__eyebrow">Сертификат об окончании</div>
      <h2 class="certificate__title">Представление и обработка знаний<br>в информационных системах</h2>

      <div class="certificate__line"></div>

      <p class="certificate__text">Настоящим подтверждается, что</p>
      <div class="certificate__name">${escapeHtml(user.displayName)}</div>
      <p class="certificate__text">успешно прошёл(ла) полный курс обучения</p>

      <div class="certificate__stats">
        <div><b>${totalTopics}</b><span>тем пройдено</span></div>
        <div><b>${courseData.length}</b><span>модулей</span></div>
        <div><b>100%</b><span>прогресс</span></div>
      </div>

      <div class="certificate__date">${date}</div>

      <div class="certificate__actions no-print">
        <button type="button" class="btn btn--primary" id="certPrint">🖨 Распечатать</button>
        <button type="button" class="btn btn--secondary" id="certClose2">Закрыть</button>
      </div>
    </div>
  `;

  document.getElementById("certClose1").onclick = closeAuthView;
  document.getElementById("certClose2").onclick = closeAuthView;
  document.getElementById("certPrint").onclick = () => window.print();
}