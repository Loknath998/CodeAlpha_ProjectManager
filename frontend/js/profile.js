document.addEventListener('DOMContentLoaded', async () => {
  if (!AppPM.requireAuth()) return;
  AppPM.renderNavbar('profile');

  const container = document.getElementById('profile-container');

  try {
    const [meData, projects, notifData] = await Promise.all([
      AppPM.apiFetch('/api/auth/me'),
      AppPM.apiFetch('/api/projects'),
      AppPM.apiFetch('/api/notifications'),
    ]);

    const user = meData.user;
    const notifications = notifData.notifications || [];
    const unreadCount = Number(notifData.unreadCount || 0);

    container.innerHTML = `
      <section class="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm flex flex-col sm:flex-row sm:items-center gap-6">
        ${AppPM.renderAvatar(user, 'w-20 h-20 text-2xl')}
        <div class="flex-1">
          <h1 class="text-2xl font-extrabold text-slate-900">${AppPM.escapeHtml(user.name)}</h1>
          <p class="text-sm text-slate-500 mt-0.5">${AppPM.escapeHtml(user.email)}</p>
          <p class="text-xs text-slate-400 mt-2">Member since ${AppPM.formatDate(user.createdAt)}</p>
        </div>
        <div class="flex gap-4 text-center">
          <div class="px-5 py-3 rounded-2xl bg-indigo-50">
            <p class="text-2xl font-extrabold text-indigo-600">${projects.length}</p>
            <p class="text-xs font-semibold text-slate-600">Projects</p>
          </div>
          <div class="px-5 py-3 rounded-2xl bg-rose-50">
            <p class="text-2xl font-extrabold text-rose-600">${unreadCount}</p>
            <p class="text-xs font-semibold text-slate-600">Unread Alerts</p>
          </div>
        </div>
      </section>

      <section class="bg-white rounded-3xl border border-slate-200 p-6 sm:p-8 shadow-sm">
        <div class="flex items-center justify-between mb-4">
          <h2 class="text-lg font-bold text-slate-900">Recent Activity &amp; Notifications</h2>
          <a href="index.html" class="text-xs font-semibold text-indigo-600 hover:text-indigo-700">Back to Projects &rarr;</a>
        </div>

        ${
          notifications.length === 0
            ? '<p class="text-sm text-slate-500">No notifications yet.</p>'
            : `<div class="divide-y divide-slate-100">
                ${notifications
                  .slice(0, 12)
                  .map(
                    (n) => `
                    <div class="py-3 flex items-center justify-between gap-4 text-sm">
                      <div class="flex items-center gap-2.5">
                        <span class="w-2 h-2 rounded-full ${n.read ? 'bg-slate-200' : 'bg-indigo-600'}"></span>
                        <span class="${n.read ? 'text-slate-600' : 'font-semibold text-slate-900'}">${AppPM.escapeHtml(n.message)}</span>
                      </div>
                      <span class="text-xs text-slate-400 flex-shrink-0">${AppPM.formatTimeAgo(n.createdAt)}</span>
                    </div>
                  `
                  )
                  .join('')}
              </div>`
        }
      </section>
    `;
  } catch (err) {
    container.innerHTML = `
      <div class="bg-white rounded-2xl border border-rose-200 p-8 text-center text-rose-600 font-semibold">
        ${AppPM.escapeHtml(err.message)}
      </div>
    `;
  }
});
