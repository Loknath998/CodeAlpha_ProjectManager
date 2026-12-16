document.addEventListener('DOMContentLoaded', () => {
  if (!AppPM.requireAuth()) return;
  AppPM.renderNavbar('projects');

  const user = AppPM.getUser();
  const gridEl = document.getElementById('projects-grid');
  const subtitleEl = document.getElementById('workspace-subtitle');
  const modal = document.getElementById('create-project-modal');
  const form = document.getElementById('create-project-form');
  const errorBox = document.getElementById('project-modal-error');

  let projects = [];

  function openModal() {
    errorBox.classList.add('hidden');
    form.reset();
    modal.classList.remove('hidden');
  }

  function closeModal() {
    modal.classList.add('hidden');
  }

  document.getElementById('open-create-project')?.addEventListener('click', openModal);
  document.getElementById('close-create-project')?.addEventListener('click', closeModal);
  document.getElementById('cancel-create-project')?.addEventListener('click', closeModal);
  modal?.addEventListener('click', (e) => {
    if (e.target === modal) closeModal();
  });

  function renderProjects() {
    subtitleEl.textContent = `Welcome, ${user?.name || 'Member'} — ${projects.length} active project${
      projects.length === 1 ? '' : 's'
    } in your workspace.`;

    if (projects.length === 0) {
      gridEl.innerHTML = `
        <div class="col-span-full bg-white rounded-3xl border border-slate-200 p-12 text-center">
          <div class="w-14 h-14 mx-auto mb-4 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center">
            <svg class="w-7 h-7" fill="none" stroke="currentColor" stroke-width="1.8" viewBox="0 0 24 24">
              <path stroke-linecap="round" stroke-linejoin="round" d="M9 17.25v1.007a3 3 0 01-.879 2.122L7.5 21h9l-.621-.621A3 3 0 0115 18.257V17.25m6-12V15a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 15V5.25m18 0A2.25 2.25 0 0018.75 3H5.25A2.25 2.25 0 003 5.25m18 0V12a2.25 2.25 0 01-2.25 2.25H5.25A2.25 2.25 0 013 12V5.25" />
            </svg>
          </div>
          <h2 class="text-xl font-bold text-slate-900">No projects yet</h2>
          <p class="text-sm text-slate-500 mt-1 mb-6 max-w-md mx-auto">
            Create your first group project board to organize tasks, invite teammates, and collaborate in real time.
          </p>
          <button id="empty-new-project" class="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold">
            + Create First Project
          </button>
        </div>
      `;
      document.getElementById('empty-new-project')?.addEventListener('click', openModal);
      return;
    }

    gridEl.innerHTML = projects
      .map((project) => {
        const stats = project.taskStats || { 'To Do': 0, 'In Progress': 0, Done: 0, total: 0 };
        const pct = stats.total > 0 ? Math.round((stats.Done / stats.total) * 100) : 0;
        const isOwner = String(project.owner?._id || project.owner) === String(user?.id || user?._id);
        const members = project.members || [];

        return `
          <article class="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm hover:shadow-md hover:border-indigo-200 transition-all flex flex-col">
            <div class="flex items-start justify-between gap-3 mb-3">
              <h2 class="text-lg font-bold text-slate-900 leading-snug">
                <a href="board.html?id=${encodeURIComponent(project._id)}" class="hover:text-indigo-600 transition-colors">
                  ${AppPM.escapeHtml(project.name)}
                </a>
              </h2>
              <span class="text-[11px] font-bold uppercase tracking-wider px-2.5 py-0.5 rounded-full flex-shrink-0 ${
                isOwner ? 'bg-indigo-50 text-indigo-600' : 'bg-slate-100 text-slate-600'
              }">
                ${isOwner ? 'Owner' : 'Member'}
              </span>
            </div>

            <p class="text-sm text-slate-500 line-clamp-2 mb-5 flex-1">
              ${AppPM.escapeHtml(project.description || 'No description provided.')}
            </p>

            <!-- Progress bar -->
            <div class="mb-4">
              <div class="flex items-center justify-between text-xs text-slate-500 mb-1.5">
                <span>${stats.Done} of ${stats.total} tasks done</span>
                <span class="font-semibold text-slate-700">${pct}%</span>
              </div>
              <div class="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                <div class="h-full bg-emerald-500 rounded-full transition-all" style="width: ${pct}%"></div>
              </div>
              <div class="flex items-center gap-2 mt-2.5 text-[11px] font-medium">
                <span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">To Do: ${stats['To Do']}</span>
                <span class="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700">In Progress: ${stats['In Progress']}</span>
                <span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">Done: ${stats.Done}</span>
              </div>
            </div>

            <div class="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
              <div class="flex items-center -space-x-2">
                ${members
                  .slice(0, 5)
                  .map((m) => AppPM.renderAvatar(m, 'w-7 h-7 text-xs ring-2 ring-white'))
                  .join('')}
                ${
                  members.length > 5
                    ? `<span class="w-7 h-7 rounded-full bg-slate-200 text-slate-700 text-xs font-bold flex items-center justify-center ring-2 ring-white">+${
                        members.length - 5
                      }</span>`
                    : ''
                }
              </div>

              <a
                href="board.html?id=${encodeURIComponent(project._id)}"
                class="px-4 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-600 text-indigo-700 hover:text-white text-xs font-bold transition-colors"
              >
                Open Board &rarr;
              </a>
            </div>
          </article>
        `;
      })
      .join('');
  }

  async function loadProjects() {
    try {
      gridEl.innerHTML = Array.from({ length: 3 })
        .map(
          () => `
          <div class="bg-white rounded-2xl border border-slate-200 p-6 animate-pulse space-y-4">
            <div class="h-6 bg-slate-100 rounded w-2/3"></div>
            <div class="h-12 bg-slate-100 rounded"></div>
            <div class="h-8 bg-slate-100 rounded"></div>
          </div>
        `
        )
        .join('');

      projects = await AppPM.apiFetch('/api/projects');
      renderProjects();
    } catch (err) {
      gridEl.innerHTML = `
        <div class="col-span-full bg-white rounded-2xl border border-rose-200 p-8 text-center">
          <p class="text-rose-600 font-semibold">${AppPM.escapeHtml(err.message)}</p>
        </div>
      `;
    }
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    errorBox.classList.add('hidden');
    const submitBtn = document.getElementById('submit-create-project');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Creating...';

    try {
      const name = document.getElementById('project-name').value.trim();
      const description = document.getElementById('project-desc').value.trim();
      const rawMembers = document.getElementById('project-members').value.trim();
      const memberEmails = rawMembers
        ? rawMembers
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [];

      const created = await AppPM.apiFetch('/api/projects', {
        method: 'POST',
        body: JSON.stringify({ name, description, memberEmails }),
      });

      closeModal();
      AppPM.showToast(`Created project "${created.name}"`);
      window.location.href = `board.html?id=${encodeURIComponent(created._id)}`;
    } catch (err) {
      errorBox.textContent = err.message;
      errorBox.classList.remove('hidden');
      submitBtn.disabled = false;
      submitBtn.textContent = 'Create Project';
    }
  });

  // Refresh workspace automatically if user receives an invite notification
  window.addEventListener('notifications:updated', (e) => {
    if (e.detail?.type === 'project_invite') {
      loadProjects();
    }
  });

  loadProjects();
});
