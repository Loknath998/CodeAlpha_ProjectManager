const express = require('express');
const mongoose = require('mongoose');
const Project = require('../models/Project');
const Task = require('../models/Task');
const Comment = require('../models/Comment');
const User = require('../models/User');
const { protect } = require('../middleware/auth');
const { emitProjectEvent } = require('../socket/socket');
const { createAndEmitNotification } = require('../utils/notifications');

const router = express.Router();

function isProjectMember(project, userId) {
  const uid = String(userId);
  return (
    String(project.owner?._id || project.owner) === uid ||
    (project.members || []).some((m) => String(m?._id || m) === uid)
  );
}

async function loadPopulatedProject(projectId) {
  return Project.findById(projectId)
    .populate('owner', 'name email avatarColor')
    .populate('members', 'name email avatarColor');
}

/**
 * @route   GET /api/projects
 * @desc    Get all projects owned by or shared with the logged-in user
 */
router.get('/', protect, async (req, res, next) => {
  try {
    const userId = req.user._id;
    const projects = await Project.find({
      $or: [{ owner: userId }, { members: userId }],
    })
      .populate('owner', 'name email avatarColor')
      .populate('members', 'name email avatarColor')
      .sort({ createdAt: -1 });

    // Attach task summary counts per project
    const projectIds = projects.map((p) => p._id);
    const taskCounts = await Task.aggregate([
      { $match: { project: { $in: projectIds } } },
      { $group: { _id: { project: '$project', status: '$status' }, count: { $sum: 1 } } },
    ]);

    const countMap = {};
    for (const row of taskCounts) {
      const pid = String(row._id.project);
      if (!countMap[pid]) {
        countMap[pid] = { 'To Do': 0, 'In Progress': 0, Done: 0, total: 0 };
      }
      countMap[pid][row._id.status] = row.count;
      countMap[pid].total += row.count;
    }

    const enriched = projects.map((p) => ({
      ...p.toObject(),
      taskStats: countMap[String(p._id)] || { 'To Do': 0, 'In Progress': 0, Done: 0, total: 0 },
    }));

    return res.json(enriched);
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/projects
 * @desc    Create a new group project
 */
router.post('/', protect, async (req, res, next) => {
  try {
    const { name, description, memberEmails } = req.body || {};
    if (!name || !String(name).trim()) {
      return res.status(400).json({ message: 'Project name is required.' });
    }

    const memberIds = [req.user._id];
    const invitedUsers = [];

    if (Array.isArray(memberEmails) && memberEmails.length > 0) {
      const normalizedEmails = memberEmails
        .map((e) => String(e).trim().toLowerCase())
        .filter(Boolean);
      const users = await User.find({ email: { $in: normalizedEmails } });
      for (const u of users) {
        if (String(u._id) !== String(req.user._id)) {
          memberIds.push(u._id);
          invitedUsers.push(u);
        }
      }
    }

    const project = await Project.create({
      name: String(name).trim(),
      description: String(description || '').trim(),
      owner: req.user._id,
      members: memberIds,
    });

    for (const u of invitedUsers) {
      await createAndEmitNotification({
        userId: u._id,
        message: `${req.user.name} added you to project "${project.name}".`,
        type: 'project_invite',
        projectId: project._id,
      });
    }

    const populated = await loadPopulatedProject(project._id);
    return res.status(201).json(populated);
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   GET /api/projects/:id
 * @desc    Get single project by ID (must be owner or member)
 */
router.get('/:id', protect, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid project ID.' });
    }

    const project = await loadPopulatedProject(id);
    if (!project) {
      return res.status(404).json({ message: 'Project not found.' });
    }

    if (!isProjectMember(project, req.user._id)) {
      return res.status(403).json({ message: 'Access denied. You are not a member of this project.' });
    }

    return res.json(project);
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   PUT /api/projects/:id
 * @desc    Update project details or add/remove members
 */
router.put('/:id', protect, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid project ID.' });
    }

    const project = await Project.findById(id);
    if (!project) {
      return res.status(404).json({ message: 'Project not found.' });
    }

    if (!isProjectMember(project, req.user._id)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const { action, email, userId, name, description } = req.body || {};

    if (name && String(name).trim()) {
      project.name = String(name).trim();
    }
    if (typeof description === 'string') {
      project.description = description.trim();
    }

    if (action === 'add' || (email && action !== 'remove')) {
      const normalizedEmail = String(email || '').trim().toLowerCase();
      if (!normalizedEmail) {
        return res.status(400).json({ message: 'Member email is required.' });
      }
      const userToAdd = await User.findOne({ email: normalizedEmail });
      if (!userToAdd) {
        return res.status(404).json({ message: `No user found with email ${normalizedEmail}.` });
      }
      const alreadyMember = project.members.some((m) => String(m) === String(userToAdd._id));
      if (alreadyMember) {
        return res.status(409).json({ message: `${userToAdd.name} is already a member.` });
      }

      project.members.push(userToAdd._id);
      await project.save();

      await createAndEmitNotification({
        userId: userToAdd._id,
        message: `${req.user.name} added you to project "${project.name}".`,
        type: 'project_invite',
        projectId: project._id,
      });

      const updated = await loadPopulatedProject(project._id);
      emitProjectEvent(project._id, 'project:updated', updated);
      return res.json(updated);
    }

    if (action === 'remove') {
      const targetId = String(userId || '');
      if (!mongoose.Types.ObjectId.isValid(targetId)) {
        return res.status(400).json({ message: 'Valid userId is required to remove a member.' });
      }
      if (String(project.owner) === targetId) {
        return res.status(400).json({ message: 'Project owner cannot be removed.' });
      }
      if (String(project.owner) !== String(req.user._id) && String(req.user._id) !== targetId) {
        return res.status(403).json({ message: 'Only the project owner can remove other members.' });
      }

      project.members = project.members.filter((m) => String(m) !== targetId);
      await project.save();

      const updated = await loadPopulatedProject(project._id);
      emitProjectEvent(project._id, 'project:updated', updated);
      return res.json(updated);
    }

    await project.save();
    const updated = await loadPopulatedProject(project._id);
    emitProjectEvent(project._id, 'project:updated', updated);
    return res.json(updated);
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   GET /api/projects/:id/tasks
 * @desc    Get all tasks for a project
 */
router.get('/:id/tasks', protect, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid project ID.' });
    }

    const project = await Project.findById(id);
    if (!project) {
      return res.status(404).json({ message: 'Project not found.' });
    }
    if (!isProjectMember(project, req.user._id)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const tasks = await Task.find({ project: id })
      .populate('assignedTo', 'name email avatarColor')
      .populate('createdBy', 'name email avatarColor')
      .sort({ createdAt: -1 });

    const taskIds = tasks.map((t) => t._id);
    const commentCounts = await Comment.aggregate([
      { $match: { task: { $in: taskIds } } },
      { $group: { _id: '$task', count: { $sum: 1 } } },
    ]);
    const commentMap = Object.fromEntries(commentCounts.map((c) => [String(c._id), c.count]));

    const enriched = tasks.map((t) => ({
      ...t.toObject(),
      commentCount: commentMap[String(t._id)] || 0,
    }));

    return res.json(enriched);
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/projects/:id/tasks
 * @desc    Create a new task inside a project
 */
router.post('/:id/tasks', protect, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid project ID.' });
    }

    const project = await Project.findById(id);
    if (!project) {
      return res.status(404).json({ message: 'Project not found.' });
    }
    if (!isProjectMember(project, req.user._id)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const { title, description, assignedTo, status, priority, dueDate } = req.body || {};
    if (!title || !String(title).trim()) {
      return res.status(400).json({ message: 'Task title is required.' });
    }

    let validAssignee = null;
    if (assignedTo) {
      if (!mongoose.Types.ObjectId.isValid(assignedTo)) {
        return res.status(400).json({ message: 'Invalid assignee user ID.' });
      }
      if (!isProjectMember(project, assignedTo)) {
        return res.status(400).json({ message: 'Assignee must be a member of this project.' });
      }
      validAssignee = assignedTo;
    }

    const task = await Task.create({
      title: String(title).trim(),
      description: String(description || '').trim(),
      project: project._id,
      createdBy: req.user._id,
      assignedTo: validAssignee,
      status: ['To Do', 'In Progress', 'Done'].includes(status) ? status : 'To Do',
      priority: ['Low', 'Medium', 'High'].includes(priority) ? priority : 'Medium',
      dueDate: dueDate ? new Date(dueDate) : null,
    });

    const populated = await Task.findById(task._id)
      .populate('assignedTo', 'name email avatarColor')
      .populate('createdBy', 'name email avatarColor');

    const payload = { ...populated.toObject(), commentCount: 0 };
    emitProjectEvent(project._id, 'task:created', payload);

    if (validAssignee && String(validAssignee) !== String(req.user._id)) {
      await createAndEmitNotification({
        userId: validAssignee,
        message: `${req.user.name} assigned you to "${task.title}" in ${project.name}.`,
        type: 'task_assigned',
        projectId: project._id,
        taskId: task._id,
      });
    }

    return res.status(201).json(payload);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
