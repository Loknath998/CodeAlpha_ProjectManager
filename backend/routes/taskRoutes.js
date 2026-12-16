const express = require('express');
const mongoose = require('mongoose');
const Task = require('../models/Task');
const Project = require('../models/Project');
const Comment = require('../models/Comment');
const { protect } = require('../middleware/auth');
const { emitProjectEvent } = require('../socket/socket');
const { createAndEmitNotification } = require('../utils/notifications');

const router = express.Router();

function isProjectMember(project, userId) {
  const uid = String(userId);
  return (
    String(project.owner) === uid ||
    (project.members || []).some((m) => String(m) === uid)
  );
}

/**
 * @route   PUT /api/tasks/:id
 * @desc    Update task fields (status, assignee, title, description, priority, dueDate)
 */
router.put('/:id', protect, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid task ID.' });
    }

    const task = await Task.findById(id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found.' });
    }

    const project = await Project.findById(task.project);
    if (!project || !isProjectMember(project, req.user._id)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const prevStatus = task.status;
    const prevAssignee = task.assignedTo ? String(task.assignedTo) : null;

    const { title, description, status, priority, assignedTo, dueDate } = req.body || {};

    if (title !== undefined) {
      if (!String(title).trim()) {
        return res.status(400).json({ message: 'Task title cannot be empty.' });
      }
      task.title = String(title).trim();
    }
    if (description !== undefined) {
      task.description = String(description).trim();
    }
    if (status !== undefined) {
      if (!['To Do', 'In Progress', 'Done'].includes(status)) {
        return res.status(400).json({ message: 'Invalid task status.' });
      }
      task.status = status;
    }
    if (priority !== undefined) {
      if (!['Low', 'Medium', 'High'].includes(priority)) {
        return res.status(400).json({ message: 'Invalid task priority.' });
      }
      task.priority = priority;
    }
    if (assignedTo !== undefined) {
      if (assignedTo === null || assignedTo === '') {
        task.assignedTo = null;
      } else {
        if (!mongoose.Types.ObjectId.isValid(assignedTo)) {
          return res.status(400).json({ message: 'Invalid assignee user ID.' });
        }
        if (!isProjectMember(project, assignedTo)) {
          return res.status(400).json({ message: 'Assignee must be a member of this project.' });
        }
        task.assignedTo = assignedTo;
      }
    }
    if (dueDate !== undefined) {
      task.dueDate = dueDate ? new Date(dueDate) : null;
    }

    await task.save();

    const populated = await Task.findById(task._id)
      .populate('assignedTo', 'name email avatarColor')
      .populate('createdBy', 'name email avatarColor');
    const commentCount = await Comment.countDocuments({ task: task._id });
    const payload = { ...populated.toObject(), commentCount };

    emitProjectEvent(project._id, 'task:updated', payload);

    const nextAssignee = task.assignedTo ? String(task.assignedTo) : null;
    const actorId = String(req.user._id);

    // Notify newly assigned user
    if (nextAssignee && nextAssignee !== prevAssignee && nextAssignee !== actorId) {
      await createAndEmitNotification({
        userId: nextAssignee,
        message: `${req.user.name} assigned you to "${task.title}" in ${project.name}.`,
        type: 'task_assigned',
        projectId: project._id,
        taskId: task._id,
      });
    }

    // Notify creator (and assignee if different) when task status changes
    if (status !== undefined && status !== prevStatus) {
      const recipients = new Set();
      if (String(task.createdBy) !== actorId) {
        recipients.add(String(task.createdBy));
      }
      if (nextAssignee && nextAssignee !== actorId && nextAssignee !== prevAssignee) {
        // Already notified for assignment above; skip duplicate
      } else if (nextAssignee && nextAssignee !== actorId) {
        recipients.add(nextAssignee);
      }

      for (const recipientId of recipients) {
        await createAndEmitNotification({
          userId: recipientId,
          message: `${req.user.name} moved "${task.title}" to ${task.status}.`,
          type: 'task_status',
          projectId: project._id,
          taskId: task._id,
        });
      }
    }

    return res.json(payload);
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   DELETE /api/tasks/:id
 * @desc    Delete a task and its comments
 */
router.delete('/:id', protect, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid task ID.' });
    }

    const task = await Task.findById(id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found.' });
    }

    const project = await Project.findById(task.project);
    if (!project || !isProjectMember(project, req.user._id)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    await Comment.deleteMany({ task: task._id });
    await Task.deleteOne({ _id: task._id });

    emitProjectEvent(project._id, 'task:deleted', { taskId: String(task._id), projectId: String(project._id) });
    return res.json({ message: 'Task deleted.', taskId: String(task._id) });
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   GET /api/tasks/:id/comments
 * @desc    List comments on a task
 */
router.get('/:id/comments', protect, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid task ID.' });
    }

    const task = await Task.findById(id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found.' });
    }

    const project = await Project.findById(task.project);
    if (!project || !isProjectMember(project, req.user._id)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const comments = await Comment.find({ task: id })
      .populate('author', 'name email avatarColor')
      .sort({ createdAt: 1 });

    return res.json(comments);
  } catch (error) {
    return next(error);
  }
});

/**
 * @route   POST /api/tasks/:id/comments
 * @desc    Add a comment to a task and broadcast in real time
 */
router.post('/:id/comments', protect, async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid task ID.' });
    }

    const task = await Task.findById(id);
    if (!task) {
      return res.status(404).json({ message: 'Task not found.' });
    }

    const project = await Project.findById(task.project);
    if (!project || !isProjectMember(project, req.user._id)) {
      return res.status(403).json({ message: 'Access denied.' });
    }

    const { text } = req.body || {};
    if (!text || !String(text).trim()) {
      return res.status(400).json({ message: 'Comment text is required.' });
    }

    const comment = await Comment.create({
      task: task._id,
      author: req.user._id,
      text: String(text).trim(),
    });

    const populated = await Comment.findById(comment._id).populate('author', 'name email avatarColor');

    emitProjectEvent(project._id, 'comment:created', {
      taskId: String(task._id),
      projectId: String(project._id),
      comment: populated,
    });

    const actorId = String(req.user._id);
    const recipients = new Set();
    if (task.assignedTo && String(task.assignedTo) !== actorId) {
      recipients.add(String(task.assignedTo));
    }
    if (task.createdBy && String(task.createdBy) !== actorId) {
      recipients.add(String(task.createdBy));
    }

    for (const recipientId of recipients) {
      await createAndEmitNotification({
        userId: recipientId,
        message: `${req.user.name} commented on "${task.title}".`,
        type: 'task_comment',
        projectId: project._id,
        taskId: task._id,
      });
    }

    return res.status(201).json(populated);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
