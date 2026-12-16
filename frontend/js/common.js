(function (global) {
  const TOKEN_KEY = 'pm_jwt_token';
  const USER_KEY = 'pm_user';

  let socketInstance = null;
  let cachedNotifications = [];
  let cachedUnreadCount = 0;

  function getBackendOrigin() {
    if (
      window.location.protocol === 'file:' ||
      (window.location.hostname === 'localhost' && window.location.port && window.location.port !== '5001') ||
      (window.location.hostname === '127.0.0.1' && window.location.port && window.location.port !== '5001')
    ) {
      return 'http://localhost:5001';
    }
    return '';
  }

  function apiUrl(path) {
    return `${getBackendOrigin()}${path}`;
  }

  function getToken() {
    return localStorage.getItem(TOKEN_KEY);
  }

  function getUser() {
    try {
      const raw = localStorage.getItem(USER_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function setAuth(token, user) {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  }

  function clearAuth() {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    if (socketInstance) {
      socketInstance.disconnect();
      socketInstance = null;
    }
  }

  function isLoggedIn() {
    return Boolean(getToken() && getUser());
  }

  function requireAuth() {
    if (!isLoggedIn()) {
      window.location.href = 'login.html';
      return false;
    }
    return true;
  }

  async function apiFetch(path, options = {}) {
    const headers = {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    };

    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const res = await fetch(apiUrl(path), {
      ...options,
      headers,
    });

    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      if (res.status === 401 && path !== '/api/auth/login' && path !== '/api/auth/register') {
        clearAuth();
        window.location.href = 'login.html';
      }
      throw new Error(data.message || `Request failed (${res.status})`);
    }

    return data;
  }

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function getInitials(name) {
    return String(name || 'U')
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || '')
      .join('');
  }

  function renderAvatar(user, sizeClass = 'w-7 h-7 text-xs') {
    const color = user?.avatarColor || '#4f46e5';
    const initials = getInitials(user?.name || 'U');
    return `
      <span
        title="${escapeHtml(user?.name || 'User')}"
        style="background-color: ${escapeHtml(color)}"
        class="inline-flex items-center justify-center rounded-full text-white font-bold flex-shrink-0 ${sizeClass}"
      >
        ${escapeHtml(initials)}
      </span>
    `;
  }

  function formatDate(dateVal) {
    if (!dateVal) return '';
    const d = new Date(dateVal);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  function formatTimeAgo(dateVal) {
    const d = new Date(dateVal);
    if (Number.isNaN(d.getTime())) return '';
    const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
    if (diffSec < 60) return 'just now';
    const diffMin = Math.floor(diffSec / 60);
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return `${Math.floor(diffHr / 24)}d ago`;
  }

  function showToast(message, type = 'success') {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'toast-container';
      container.className = 'fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm';
      document.body.appendChild(container);
    }

    const colorClass =
      type === 'error'
        ? 'bg-rose-600 text-white'
        : type === 'info'
        ? 'bg-slate-800 text-white'
        : 'bg-emerald-600 text-white';

    const el = document.createElement('div');
    el.className = `toast-enter px-4 py-3 rounded-xl shadow-lg text-sm font-medium ${colorClass}`;
    el.textContent = message;
    container.appendChild(el);
    setTimeout(() => el.remove(), 3500);
  }

  function initSocket() {
    if (!isLoggedIn() || typeof global.io !== 'function') return null;
    if (socketInstance) return socketInstance;

    const origin = getBackendOrigin();
    socketInstance = origin
      ? global.io(origin, { auth: { token: getToken() } })
      : global.io({ auth: { token: getToken() } });

    socketInstance.on('notification:new', (notification) => {
      cachedNotifications = [notification, ...cachedNotifications];
      cachedUnreadCount += 1;
      updateNotificationUI();
      showToast(notification.message, 'info');
      window.dispatchEvent(new CustomEvent('notifications:updated', { detail: notification }));
    });

    return socketInstance;
  }

  async function loadNotifications() {
    if (!isLoggedIn()) return;
    try {
      const data = await apiFetch('/api/notifications');
      cachedNotifications = data.notifications || [];
      cachedUnreadCount = Number(data.unreadCount || 0);
      updateNotificationUI();
    } catch {
      // Ignore transient errors on initial load
    }
  }

  function updateNotificationUI() {
    const badge = document.getElementById('notif-badge');
    const listEl = document.getElementById('notif-list');

    if (badge) {
      badge.textContent = cachedUnreadCount > 9 ? '9+' : String(cachedUnreadCount);
      badge.classList.toggle('hidden', cachedUnreadCount <= 0);
    }

    if (listEl) {
      if (cachedNotifications.length === 0) {
        listEl.innerHTML = `
          <div class="px-4 py-6 text-center text-sm text-slate-500">
            You&apos;re all caught up! No notifications yet.
          </div>
        `;
        return;
      }

      listEl.innerHTML = cachedNotifications
        .slice(0, 15)
        .map(
          (n) => `
          <div
            data-notif-item="${escapeHtml(n._id)}"
            data-notif-project="${escapeHtml(n.project || '')}"
            class="px-4 py-3 border-b border-slate-100 last:border-b-0 cursor-pointer hover:bg-slate-50 transition-colors ${
              n.read ? 'bg-white' : 'bg-indigo-50/50'
            }"
          >
            <div class="flex items-start gap-2.5">
              <span class="mt-1.5 w-2 h-2 rounded-full flex-shrink-0 ${n.read ? 'bg-slate-200' : 'bg-indigo-600'}"></span>
              <div class="flex-1 min-w-0">
                <p class="text-xs sm:text-sm text-slate-800 ${n.read ? 'font-normal' : 'font-semibold'} leading-snug">
                  ${escapeHtml(n.message)}
                </p>
                <p class="text-[11px] text-slate-400 mt-1">${formatTimeAgo(n.createdAt)}</p>
              </div>
            </div>
          </div>
        `
        )
        .join('');

      listEl.querySelectorAll('[data-notif-item]').forEach((item) => {
        item.addEventListener('click', async () => {
          const id = item.dataset.notifItem;
          const projId = item.dataset.notifProject;
          try {
            const res = await apiFetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
              method: 'PUT',
            });
            cachedUnreadCount = Number(res.unreadCount ?? Math.max(0, cachedUnreadCount - 1));
            cachedNotifications = cachedNotifications.map((n) =>
              n._id === id ? { ...n, read: true } : n
            );
            updateNotificationUI();
            window.dispatchEvent(new Event('notifications:updated'));
          } catch {
            // Ignore
          }
          if (projId) {
            window.location.href = `board.html?id=${encodeURIComponent(projId)}`;
          }
        });
      });
    }
  }

  function renderNavbar(activePage = '') {
    const mount = document.getElementById('navbar');
    if (!mount) return;

    const user = getUser();
    const loggedIn = isLoggedIn();

    const linkClass = (page) =>
      activePage === page
        ? 'text-indigo-600 font-semibold'
        : 'text-slate-600 hover:text-indigo-600 font-medium transition-colors';

    mount.innerHTML = `
      <header class="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200 shadow-sm">
        <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div class="flex items-center justify-between h-16">
            <a href="index.html" class="flex items-center gap-2.5 group">
              <div class="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center font-extrabold text-lg shadow-sm group-hover:scale-105 transition-transform">
                T
              </div>
              <div>
                <span class="text-lg font-extrabold tracking-tight text-slate-900">TaskFlow</span>
                <span class="hidden sm:inline-block ml-1.5 text-[11px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600">
                  Projects
                </span>
              </div>
            </a>

            ${
              loggedIn
                ? `
                <nav class="flex items-center gap-4 sm:gap-6 text-sm">
                  <a href="index.html" class="${linkClass('projects')}">Projects</a>

                  <!-- Notifications Bell Dropdown -->
                  <div class="relative" id="notif-wrapper">
                    <button
                      id="notif-btn"
                      type="button"
                      aria-label="Notifications"
                      class="relative p-2 rounded-xl text-slate-600 hover:text-indigo-600 hover:bg-indigo-50 transition-colors"
                    >
                      <svg class="w-5 h-5" fill="none" stroke="currentColor" stroke-width="1.9" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75v-.7V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0" />
                      </svg>
                      <span
                        id="notif-badge"
                        class="hidden absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold flex items-center justify-center"
                      >0</span>
                    </button>

                    <div
                      id="notif-dropdown"
                      class="hidden absolute right-0 mt-2 w-80 sm:w-96 rounded-2xl bg-white border border-slate-200 shadow-2xl overflow-hidden z-50"
                    >
                      <div class="px-4 py-3 border-b border-slate-100 flex items-center justify-between bg-slate-50">
                        <span class="text-sm font-bold text-slate-900">Notifications</span>
                        <button id="notif-read-all" type="button" class="text-xs font-semibold text-indigo-600 hover:text-indigo-700">
                          Mark all read
                        </button>
                      </div>
                      <div id="notif-list" class="max-h-80 overflow-y-auto"></div>
                    </div>
                  </div>

                  <a href="profile.html" class="inline-flex items-center gap-2 ${linkClass('profile')}">
                    ${renderAvatar(user, 'w-7 h-7 text-xs')}
                    <span class="hidden sm:inline">Profile</span>
                  </a>

                  <button
                    id="logout-btn"
                    type="button"
                    class="px-3.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition-colors"
                  >
                    Logout
                  </button>
                </nav>
              `
                : `
                <nav class="flex items-center gap-3 text-sm">
                  <a href="login.html" class="px-4 py-1.5 rounded-xl ${activePage === 'login' ? 'bg-indigo-600 text-white' : 'text-slate-700 hover:bg-slate-100'} font-semibold transition-colors">
                    Login
                  </a>
                  <a href="register.html" class="px-4 py-1.5 rounded-xl ${activePage === 'register' ? 'bg-indigo-700 text-white' : 'bg-indigo-600 hover:bg-indigo-700 text-white'} font-semibold shadow-sm transition-colors">
                    Get Started
                  </a>
                </nav>
              `
            }
          </div>
        </div>
      </header>
    `;

    if (loggedIn) {
      const notifBtn = document.getElementById('notif-btn');
      const notifDropdown = document.getElementById('notif-dropdown');
      const readAllBtn = document.getElementById('notif-read-all');

      notifBtn?.addEventListener('click', (e) => {
        e.stopPropagation();
        notifDropdown?.classList.toggle('hidden');
      });

      document.addEventListener('click', (e) => {
        if (notifDropdown && !notifDropdown.contains(e.target) && e.target !== notifBtn) {
          notifDropdown.classList.add('hidden');
        }
      });

      readAllBtn?.addEventListener('click', async () => {
        try {
          await apiFetch('/api/notifications/read-all', { method: 'PUT' });
          cachedUnreadCount = 0;
          cachedNotifications = cachedNotifications.map((n) => ({ ...n, read: true }));
          updateNotificationUI();
          window.dispatchEvent(new Event('notifications:updated'));
        } catch {
          // Ignore
        }
      });

      document.getElementById('logout-btn')?.addEventListener('click', () => {
        clearAuth();
        window.location.href = 'login.html';
      });

      initSocket();
      loadNotifications();
    }
  }

  global.AppPM = {
    getToken,
    getUser,
    setAuth,
    clearAuth,
    isLoggedIn,
    requireAuth,
    apiFetch,
    escapeHtml,
    getInitials,
    renderAvatar,
    formatDate,
    formatTimeAgo,
    showToast,
    renderNavbar,
    initSocket,
    loadNotifications,
    getCachedNotifications: () => cachedNotifications,
  };
})(window);
