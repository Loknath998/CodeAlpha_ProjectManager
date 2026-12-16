document.addEventListener('DOMContentLoaded', () => {
  if (!AppPM.requireAuth()) return;
  AppPM.renderNavbar('projects');

  const params = new URLSearchParams(window.location.search);
  const projectId = params.get('id');
  const currentUser = AppPM.getUser();
  const currentUserId = String(currentUser?.id || currentUser?._id || '');

  if (!projectId) {
    window.location.href = 'index.html';
    return;
  }

  let project = null;
  let tasks = [];
  let activeTaskId = null;
  let activeComments = [];
  let draggedTaskId = null;

  const STATUSES = ['To Do', 'In Progress', 'Done'];
  const titleEl = document.getElementById('board-title');
  const descEl = document.getElementById('board-desc');
  const avatarsEl = document.getElementById('board-members-avatars');
  const errorEl = document.getElementById('board-error');

  const taskSearchEl = document.getElementById('task-search');
  const priorityFilterEl = document.getElementById('priority-filter');
  const onlyMineEl = document.getElementById('only-my-tasks');

  // Create task modal
  const createTaskModal = document.getElementById('create-task-modal');
  const createTaskForm = document.getElementById('create-task-form');

  // Members modal
  const membersModal = document.getElementById('members-modal');
  const addMemberForm = document.getElementById('add-member-form');
  const membersListEl = document.getElementById('members-list');

  // Detail modal
  const detailModal = document.getElementById('task-detail-modal');
  const editTaskForm = document.getElementById('edit-task-form');
  const commentsListEl = document.getElementById('comments-list');
  const commentForm = document.getElementById('comment-form');

  function populateAssigneeSelect(selectEl, selectedId = '') {
    if (!selectEl || !project) return;
    const members = project.members || [];
    selectEl.innerHTML = [
      '<option value="">Unassigned</option>',
      ...members.map(
        (m) =>
          `<option value="${AppPM.escapeHtml(m._id)}" ${
            String(m._id) === String(selectedId) ? 'selected' : ''
          }>${AppPM.escapeHtml(m.name)}</option>`
      ),
    ].join('');
  }

  function renderProjectHeader() {
    if (!project) return;
    document.title = `${project.name} | TaskFlow`;
    titleEl.textContent = project.name;
    descEl.textContent = project.description || 'Collaborative Kanban board';

    const members = project.members || [];
    avatarsEl.innerHTML = members
      .slice(0, 6)
      .map((m) => AppPM.renderAvatar(m, 'w-8 h-8 text-xs ring-2 ring-white'))
      .join('');

    populateAssigneeSelect(document.getElementById('new-task-assignee'));
    renderMembersList();
  }

  function renderMembersList() {
    if (!membersListEl || !project) return;
    const ownerId = String(project.owner?._id || project.owner);
    const isOwner = ownerId === currentUserId;

    membersListEl.innerHTML = (project.members || [])
      .map((m) => {
        const mId = String(m._id);
        const memberIsOwner = mId === ownerId;
        const canRemove = !memberIsOwner && (isOwner || mId === currentUserId);
        return `
          <div class="flex items-center justify-between gap-3 p-2.5 rounded-xl border border-slate-100 bg-slate-50">
            <div class="flex items-center gap-2.5 min-w-0">
              ${AppPM.renderAvatar(m, 'w-8 h-8 text-xs')}
              <div class="min-w-0">
                <p class="text-sm font-semibold text-slate-900 truncate">${AppPM.escapeHtml(m.name)}</p>
                <p class="text-xs text-slate-500 truncate">${AppPM.escapeHtml(m.email)}</p>
              </div>
            </div>
            ${
              memberIsOwner
                ? '<span class="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-600">Owner</span>'
                : canRemove
                ? `<button type="button" data-remove-member="${AppPM.escapeHtml(mId)}" class="text-xs font-semibold text-rose-600 hover:text-rose-700">Remove</button>`
                : ''
            }
          </div>
        `;
      })
      .join('');

    membersListEl.querySelectorAll('button[data-remove-member]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          const updated = await AppPM.apiFetch(`/api/projects/${encodeURIComponent(projectId)}`, {
            method: 'PUT',
            body: JSON.stringify({ action: 'remove', userId: btn.dataset.removeMember }),
          });
          project = updated;
          renderProjectHeader();
          AppPM.showToast('Member removed from project', 'info');
        } catch (err) {
          AppPM.showToast(err.message, 'error');
        }
      });
    });
  }

  function priorityBadge(priority) {
    if (priority === 'High') {
      return '<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-rose-50 text-rose-700 border border-rose-200/70">High</span>';
    }
    if (priority === 'Low') {
      return '<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-slate-100 text-slate-600">Low</span>';
    }
    return '<span class="px-2 py-0.5 rounded-md text-[11px] font-bold bg-amber-50 text-amber-700 border border-amber-200/70">Medium</span>';
  }

  function renderBoard() {
    const query = (taskSearchEl?.value || '').trim().toLowerCase();
    const prio = priorityFilterEl?.value || 'All';
    const onlyMine = Boolean(onlyMineEl?.checked);

    const filtered = tasks.filter((t) => {
      const matchesQuery =
        !query ||
        t.title.toLowerCase().includes(query) ||
        (t.description || '').toLowerCase().includes(query);
      const matchesPrio = prio === 'All' || t.priority === prio;
      const assigneeId = String(t.assignedTo?._id || t.assignedTo || '');
      const matchesMine = !onlyMine || assigneeId === currentUserId;
      return matchesQuery && matchesPrio && matchesMine;
    });

    STATUSES.forEach((status) => {
      const colTasks = filtered.filter((t) => t.status === status);
      const countEl = document.querySelector(`[data-col-count="${status}"]`);
      const listEl = document.querySelector(`[data-col-list="${status}"]`);
      if (countEl) countEl.textContent = String(colTasks.length);
      if (!listEl) return;

      if (colTasks.length === 0) {
        listEl.innerHTML = `
          <div class="rounded-xl border border-dashed border-slate-300 p-5 text-center text-xs text-slate-400">
            Drop tasks here or click Add Task
          </div>
        `;
        return;
      }

      const idx = STATUSES.indexOf(status);
      const prevStatus = idx > 0 ? STATUSES[idx - 1] : null;
      const nextStatus = idx < STATUSES.length - 1 ? STATUSES[idx + 1] : null;

      listEl.innerHTML = colTasks
        .map((task) => {
          const isOverdue =
            task.dueDate && task.status !== 'Done' && new Date(task.dueDate) < new Date();
          return `
            <article
              draggable="true"
              data-task-card="${AppPM.escapeHtml(task._id)}"
              class="task-card bg-white rounded-xl border border-slate-200 p-4 cursor-pointer select-none"
            >
              <div class="flex items-center justify-between gap-2 mb-2">
                ${priorityBadge(task.priority)}
                <div class="flex items-center gap-1" data-no-modal>
                  ${
                    prevStatus
                      ? `<button type="button" data-move-task="${AppPM.escapeHtml(task._id)}" data-move-to="${prevStatus}" title="Move to ${prevStatus}" class="w-6 h-6 rounded-md bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700 text-xs font-bold">&larr;</button>`
                      : ''
                  }
                  ${
                    nextStatus
                      ? `<button type="button" data-move-task="${AppPM.escapeHtml(task._id)}" data-move-to="${nextStatus}" title="Move to ${nextStatus}" class="w-6 h-6 rounded-md bg-slate-100 hover:bg-indigo-100 text-slate-600 hover:text-indigo-700 text-xs font-bold">&rarr;</button>`
                      : ''
                  }
                </div>
              </div>

              <h3 class="text-sm font-bold text-slate-900 leading-snug mb-1.5">
                ${AppPM.escapeHtml(task.title)}
              </h3>

              ${
                task.description
                  ? `<p class="text-xs text-slate-500 line-clamp-2 mb-3">${AppPM.escapeHtml(task.description)}</p>`
                  : ''
              }

              <div class="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                <div class="flex items-center gap-1.5 min-w-0">
                  ${
                    task.assignedTo
                      ? `${AppPM.renderAvatar(task.assignedTo, 'w-6 h-6 text-[10px]')}<span class="text-slate-600 font-medium truncate">${AppPM.escapeHtml(task.assignedTo.name)}</span>`
                      : '<span class="text-slate-400">Unassigned</span>'
                  }
                </div>

                <div class="flex items-center gap-2.5 flex-shrink-0">
                  ${
                    task.dueDate
                      ? `<span class="text-[11px] font-medium ${isOverdue ? 'text-rose-600 font-bold' : 'text-slate-400'}">${AppPM.formatDate(task.dueDate)}</span>`
                      : ''
                  }
                  <span class="inline-flex items-center gap-1 text-slate-400 font-medium">
                    <svg class="w-3.5 h-3.5" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24">
                      <path stroke-linecap="round" stroke-linejoin="round" d="M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 01.865-.501 48.172 48.172 0 003.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z" />
                    </svg>
                    ${Number(task.commentCount || 0)}
                  </span>
                </div>
              </div>
            </article>
          `;
        })
        .join('');

      // Drag & click bindings on rendered cards
      listEl.querySelectorAll('[data-task-card]').forEach((card) => {
        card.addEventListener('dragstart', (e) => {
          draggedTaskId = card.dataset.taskCard;
          card.classList.add('dragging');
          e.dataTransfer?.setData('text/plain', draggedTaskId);
        });

        card.addEventListener('dragend', () => {
          draggedTaskId = null;
          card.classList.remove('dragging');
        });

        card.addEventListener('click', (e) => {
          if (e.target.closest('[data-no-modal]')) return;
          openTaskDetailModal(card.dataset.taskCard);
        });
      });

      listEl.querySelectorAll('button[data-move-task]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          e.stopPropagation();
          await moveTaskStatus(btn.dataset.moveTask, btn.dataset.moveTo);
        });
      });
    });
  }

  async function moveTaskStatus(taskId, nextStatus) {
    const task = tasks.find((t) => t._id === taskId);
    if (!task || task.status === nextStatus) return;

    const prevStatus = task.status;
    task.status = nextStatus;
    renderBoard();

    try {
      const updated = await AppPM.apiFetch(`/api/tasks/${encodeURIComponent(taskId)}`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      tasks = tasks.map((t) => (t._id === updated._id ? updated : t));
      renderBoard();
    } catch (err) {
      task.status = prevStatus;
      renderBoard();
      AppPM.showToast(err.message, 'error');
    }
  }

  // Setup Kanban drop zones
  document.querySelectorAll('[data-column-status]').forEach((colEl) => {
    colEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      colEl.classList.add('drag-over');
    });

    colEl.addEventListener('dragleave', () => {
      colEl.classList.remove('drag-over');
    });

    colEl.addEventListener('drop', async (e) => {
      e.preventDefault();
      colEl.classList.remove('drag-over');
      const taskId = draggedTaskId || e.dataTransfer?.getData('text/plain');
      if (taskId) {
        await moveTaskStatus(taskId, colEl.dataset.columnStatus);
      }
    });
  });

  function renderComments() {
    if (!commentsListEl) return;
    if (activeComments.length === 0) {
      commentsListEl.innerHTML = '<p class="text-xs text-slate-400">No comments yet. Start the conversation below.</p>';
      return;
    }

    commentsListEl.innerHTML = activeComments
      .map(
        (c) => `
        <div class="flex items-start gap-2.5 bg-slate-50 rounded-xl p-3 border border-slate-100">
          ${AppPM.renderAvatar(c.author, 'w-7 h-7 text-[11px]')}
          <div class="flex-1 min-w-0">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-bold text-slate-900">${AppPM.escapeHtml(c.author?.name || 'User')}</span>
              <span class="text-[11px] text-slate-400">${AppPM.formatTimeAgo(c.createdAt)}</span>
            </div>
            <p class="text-sm text-slate-700 mt-1 whitespace-pre-wrap">${AppPM.escapeHtml(c.text)}</p>
          </div>
        </div>
      `
      )
      .join('');
    commentsListEl.scrollTop = commentsListEl.scrollHeight;
  }

  async function openTaskDetailModal(taskId) {
    const task = tasks.find((t) => t._id === taskId);
    if (!task) return;
    activeTaskId = taskId;

    document.getElementById('detail-title').value = task.title;
    document.getElementById('detail-desc').value = task.description || '';
    document.getElementById('detail-status').value = task.status;
    document.getElementById('detail-priority').value = task.priority;
    populateAssigneeSelect(
      document.getElementById('detail-assignee'),
      task.assignedTo?._id || task.assignedTo || ''
    );
    document.getElementById('detail-due').value = task.dueDate
      ? new Date(task.dueDate).toISOString().slice(0, 10)
      : '';

    detailModal.classList.remove('hidden');
    commentsListEl.innerHTML = '<p class="text-xs text-slate-400">Loading comments...</p>';

    try {
      activeComments = await AppPM.apiFetch(`/api/tasks/${encodeURIComponent(taskId)}/comments`);
      renderComments();
    } catch (err) {
      commentsListEl.innerHTML = `<p class="text-xs text-rose-600">${AppPM.escapeHtml(err.message)}</p>`;
    }
  }

  function closeDetailModal() {
    activeTaskId = null;
    activeComments = [];
    detailModal.classList.add('hidden');
  }

  // Modal open/close handlers
  document.getElementById('open-create-task')?.addEventListener('click', () => {
    createTaskForm.reset();
    populateAssigneeSelect(document.getElementById('new-task-assignee'));
    createTaskModal.classList.remove('hidden');
  });
  document.getElementById('close-create-task')?.addEventListener('click', () => createTaskModal.classList.add('hidden'));
  document.getElementById('cancel-create-task')?.addEventListener('click', () => createTaskModal.classList.add('hidden'));

  document.getElementById('open-members-modal')?.addEventListener('click', () => {
    renderMembersList();
    membersModal.classList.remove('hidden');
  });
  document.getElementById('close-members-modal')?.addEventListener('click', () => membersModal.classList.add('hidden'));
  document.getElementById('close-detail-modal')?.addEventListener('click', closeDetailModal);

  // Create Task submit
  createTaskForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = document.getElementById('submit-create-task');
    btn.disabled = true;

    try {
      const payload = {
        title: document.getElementById('new-task-title').value.trim(),
        description: document.getElementById('new-task-desc').value.trim(),
        assignedTo: document.getElementById('new-task-assignee').value || null,
        priority: document.getElementById('new-task-priority').value,
        status: document.getElementById('new-task-status').value,
        dueDate: document.getElementById('new-task-due').value || null,
      };

      const created = await AppPM.apiFetch(`/api/projects/${encodeURIComponent(projectId)}/tasks`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      if (!tasks.some((t) => t._id === created._id)) {
        tasks = [created, ...tasks];
      }
      renderBoard();
      createTaskModal.classList.add('hidden');
      AppPM.showToast(`Task "${created.title}" created`);
    } catch (err) {
      AppPM.showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // Add Member submit
  addMemberForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const emailInput = document.getElementById('add-member-email');
    const email = emailInput.value.trim();
    if (!email) return;

    try {
      const updated = await AppPM.apiFetch(`/api/projects/${encodeURIComponent(projectId)}`, {
        method: 'PUT',
        body: JSON.stringify({ action: 'add', email }),
      });
      project = updated;
      emailInput.value = '';
      renderProjectHeader();
      AppPM.showToast(`Added ${email} to project`);
    } catch (err) {
      AppPM.showToast(err.message, 'error');
    }
  });

  // Edit Task submit
  editTaskForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeTaskId) return;
    const btn = document.getElementById('save-task-btn');
    btn.disabled = true;

    try {
      const payload = {
        title: document.getElementById('detail-title').value.trim(),
        description: document.getElementById('detail-desc').value.trim(),
        status: document.getElementById('detail-status').value,
        priority: document.getElementById('detail-priority').value,
        assignedTo: document.getElementById('detail-assignee').value || null,
        dueDate: document.getElementById('detail-due').value || null,
      };

      const updated = await AppPM.apiFetch(`/api/tasks/${encodeURIComponent(activeTaskId)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });

      tasks = tasks.map((t) => (t._id === updated._id ? updated : t));
      renderBoard();
      AppPM.showToast('Task updated');
    } catch (err) {
      AppPM.showToast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });

  // Delete Task
  document.getElementById('delete-task-btn')?.addEventListener('click', async () => {
    if (!activeTaskId) return;
    try {
      await AppPM.apiFetch(`/api/tasks/${encodeURIComponent(activeTaskId)}`, {
        method: 'DELETE',
      });
      tasks = tasks.filter((t) => t._id !== activeTaskId);
      closeDetailModal();
      renderBoard();
      AppPM.showToast('Task deleted', 'info');
    } catch (err) {
      AppPM.showToast(err.message, 'error');
    }
  });

  // Post Comment
  commentForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!activeTaskId) return;
    const input = document.getElementById('comment-input');
    const text = input.value.trim();
    if (!text) return;

    try {
      const comment = await AppPM.apiFetch(`/api/tasks/${encodeURIComponent(activeTaskId)}/comments`, {
        method: 'POST',
        body: JSON.stringify({ text }),
      });
      input.value = '';
      if (!activeComments.some((c) => c._id === comment._id)) {
        activeComments.push(comment);
        renderComments();
      }
      tasks = tasks.map((t) =>
        t._id === activeTaskId ? { ...t, commentCount: Number(t.commentCount || 0) + 1 } : t
      );
      renderBoard();
    } catch (err) {
      AppPM.showToast(err.message, 'error');
    }
  });

  // Filters
  taskSearchEl?.addEventListener('input', renderBoard);
  priorityFilterEl?.addEventListener('change', renderBoard);
  onlyMineEl?.addEventListener('change', renderBoard);

  // Socket.io Real-time listeners for this board
  function setupBoardSocket() {
    const socket = AppPM.initSocket();
    if (!socket) return;

    socket.emit('project:join', projectId);

    socket.on('task:created', (task) => {
      if (String(task.project) !== String(projectId)) return;
      if (!tasks.some((t) => t._id === task._id)) {
        tasks = [task, ...tasks];
        renderBoard();
      }
    });

    socket.on('task:updated', (task) => {
      if (String(task.project) !== String(projectId)) return;
      tasks = tasks.map((t) => (t._id === task._id ? task : t));
      renderBoard();
      if (activeTaskId === task._id) {
        document.getElementById('detail-title').value = task.title;
        document.getElementById('detail-desc').value = task.description || '';
        document.getElementById('detail-status').value = task.status;
        document.getElementById('detail-priority').value = task.priority;
      }
    });

    socket.on('task:deleted', ({ taskId }) => {
      tasks = tasks.filter((t) => t._id !== taskId);
      if (activeTaskId === taskId) {
        closeDetailModal();
      }
      renderBoard();
    });

    socket.on('comment:created', ({ taskId, comment }) => {
      tasks = tasks.map((t) =>
        t._id === taskId ? { ...t, commentCount: Number(t.commentCount || 0) + 1 } : t
      );
      renderBoard();
      if (activeTaskId === taskId && !activeComments.some((c) => c._id === comment._id)) {
        activeComments.push(comment);
        renderComments();
      }
    });

    socket.on('project:updated', (updatedProject) => {
      if (String(updatedProject._id) === String(projectId)) {
        project = updatedProject;
        renderProjectHeader();
      }
    });
  }

  async function initBoard() {
    try {
      const [projData, taskData] = await Promise.all([
        AppPM.apiFetch(`/api/projects/${encodeURIComponent(projectId)}`),
        AppPM.apiFetch(`/api/projects/${encodeURIComponent(projectId)}/tasks`),
      ]);
      project = projData;
      tasks = taskData;
      renderProjectHeader();
      renderBoard();
      setupBoardSocket();
    } catch (err) {
      errorEl.textContent = err.message;
      errorEl.classList.remove('hidden');
      titleEl.textContent = 'Unavailable';
    }
  }

  initBoard();
});
