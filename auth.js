// ============================================================
// ДЕМО-АВТОРИЗАЦИЯ (клиентская, не является защитой!)
// ============================================================

const AUTH_KEY = "piozvis-auth-v1";

const SEED_USERS = [
  { login: "admin", password: "admin", role: "admin", displayName: "Администратор", email: "admin@piozvis.edu" },
  { login: "assistant", password: "assistant", role: "assistant", displayName: "Ассистент", email: "assistant@piozvis.edu" },
  { login: "student", password: "student", role: "student", displayName: "Студент", email: "student@piozvis.edu" }
];

let authState = (() => {
  try {
    const stored = JSON.parse(localStorage.getItem(AUTH_KEY));
    if (stored && Array.isArray(stored.users)) return stored;
  } catch {}
  return { users: SEED_USERS.map(u => ({ ...u })), currentUser: null };
})();

// Миграция: у пользователей, созданных до добавления email, поле отсутствует
function migrateUsers() {
  if (!Array.isArray(authState.users)) return;
  authState.users.forEach(u => {
    if (u.email === undefined) {
      if (["admin", "assistant", "student"].includes(u.login)) {
        u.email = u.login + "@piozvis.edu";
      } else {
        u.email = "";
      }
    }
  });
}
migrateUsers();
saveAuth();

function saveAuth() {
  try { localStorage.setItem(AUTH_KEY, JSON.stringify(authState)); } catch {}
}

function isValidEmail(e) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
}

function getCurrentUser() {
  if (!authState.currentUser) return null;
  return authState.users.find(u => u.login === authState.currentUser) || null;
}

function getRole() {
  const user = getCurrentUser();
  return user ? user.role : "guest";
}

function isAdmin() { return getRole() === "admin"; }
function isAssistant() { return getRole() === "assistant"; }
function isStudent() { return getRole() === "student"; }
function isLoggedIn() { return getRole() !== "guest"; }
function canEditContent() { return isAdmin() || isAssistant(); }

function login(username, password) {
  const user = authState.users.find(u => u.login === username);
  if (!user) return { ok: false, error: "Пользователь не найден" };
  if (user.password !== password) return { ok: false, error: "Неверный пароль" };
  authState.currentUser = username;
  saveAuth();
  return { ok: true, user };
}

function logout() {
  authState.currentUser = null;
  saveAuth();
}

function register(username, password, displayName, email) {
  username = (username || "").trim();
  password = password || "";
  email = (email || "").trim();
  if (username.length < 3) return { ok: false, error: "Логин — минимум 3 символа" };
  if (password.length < 3) return { ok: false, error: "Пароль — минимум 3 символа" };
  if (email && !isValidEmail(email)) return { ok: false, error: "Некорректный email" };
  if (authState.users.find(u => u.login === username)) return { ok: false, error: "Логин занят" };
  const user = {
    login: username, password, role: "student",
    displayName: (displayName || username).trim(), email
  };
  authState.users.push(user);
  authState.currentUser = username;
  saveAuth();
  return { ok: true, user };
}

function listUsers() {
  return authState.users.map(u => ({
    login: u.login, role: u.role,
    displayName: u.displayName, email: u.email || ""
  }));
}

function setUserRole(loginName, newRole) {
  if (!["admin", "assistant", "student"].includes(newRole)) return { ok: false, error: "Неверная роль" };
  const user = authState.users.find(u => u.login === loginName);
  if (!user) return { ok: false, error: "Пользователь не найден" };
  if (loginName === authState.currentUser && newRole !== "admin") return { ok: false, error: "Нельзя снять роль с себя" };
  user.role = newRole;
  saveAuth();
  return { ok: true };
}

function setUserEmail(loginName, email) {
  const user = authState.users.find(u => u.login === loginName);
  if (!user) return { ok: false, error: "Пользователь не найден" };
  email = (email || "").trim();
  if (email && !isValidEmail(email)) return { ok: false, error: "Некорректный email" };
  user.email = email;
  saveAuth();
  return { ok: true };
}

function deleteUser(loginName) {
  if (loginName === authState.currentUser) return { ok: false, error: "Нельзя удалить себя" };
  authState.users = authState.users.filter(u => u.login !== loginName);
  saveAuth();
  return { ok: true };
}

function addUser(loginName, password, role, displayName, email) {
  loginName = (loginName || "").trim();
  password = password || "";
  email = (email || "").trim();
  if (!loginName || !password) return { ok: false, error: "Заполните логин и пароль" };
  if (email && !isValidEmail(email)) return { ok: false, error: "Некорректный email" };
  if (authState.users.find(u => u.login === loginName)) return { ok: false, error: "Логин занят" };
  if (!["admin", "assistant", "student"].includes(role)) return { ok: false, error: "Неверная роль" };
  authState.users.push({
    login: loginName, password, role,
    displayName: (displayName || loginName).trim(), email
  });
  saveAuth();
  return { ok: true };
}

function resetAuth() {
  authState = { users: SEED_USERS.map(u => ({ ...u })), currentUser: null };
  saveAuth();
}