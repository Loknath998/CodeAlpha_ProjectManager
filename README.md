# TaskFlow — CodeAlpha Project Manager

A collaborative project management and Kanban board application built for the **CodeAlpha Full-Stack Development Internship**. It enables teams to create group projects, manage members, organize tasks across Kanban columns (`To Do`, `In Progress`, `Done`), discuss work via task comments, and receive real-time board updates and notifications over WebSockets (`Socket.io`).

## Features

- **User Authentication**: Registration and login with `bcryptjs` password hashing and stateless JWT authentication (`localStorage` on the client, Bearer middleware on Express and Socket.io).
- **Group Projects**: Create shared project boards, track completion progress, and add or remove team members by email.
- **Kanban Task Management**: Create, assign, edit, filter, and delete tasks with priority (`Low`, `Medium`, `High`) and due dates. Move tasks across `To Do`, `In Progress`, and `Done` via HTML5 drag-and-drop or one-click move buttons.
- **Task Comments**: Discuss tasks in a modal thread displaying author avatars, names, timestamps, and live updates.
- **Real-Time Collaboration (Socket.io)**: Instant live updates across connected project members when tasks are created, moved, updated, deleted, or commented on.
- **Live Notifications**: Bell icon with unread counter and dropdown alerts when assigned to a task, mentioned via comment, invited to a project, or when a created task changes status.

## Tech Stack

- **Backend**: Node.js, Express.js, Mongoose (MongoDB), Socket.io, JSON Web Tokens (`jsonwebtoken`), `bcryptjs`, `dotenv`, `cors`
- **Frontend**: Plain HTML5, CSS3, Vanilla JavaScript, Tailwind CSS (CDN), Socket.io client

## Folder Structure

```text
CodeAlpha_ProjectManager/
├── backend/
│   ├── config/
│   │   └── db.js                   # MongoDB connection helper
│   ├── middleware/
│   │   └── auth.js                 # Express & Socket.io JWT auth
│   ├── models/
│   │   ├── Comment.js
│   │   ├── Notification.js
│   │   ├── Project.js
│   │   ├── Task.js
│   │   └── User.js
│   ├── routes/
│   │   ├── authRoutes.js           # /api/auth/register, /api/auth/login, /api/auth/me
│   │   ├── notificationRoutes.js   # /api/notifications, /api/notifications/:id/read
│   │   ├── projectRoutes.js        # /api/projects, /api/projects/:id/tasks
│   │   └── taskRoutes.js           # /api/tasks/:id, /api/tasks/:id/comments
│   ├── socket/
│   │   └── socket.js               # Socket.io server & room emitters
│   ├── utils/
│   │   └── notifications.js        # Persistent + real-time notification helper
│   └── server.js                   # Express + HTTP + Socket.io entry point
├── frontend/
│   ├── css/
│   │   └── styles.css
│   ├── js/
│   │   ├── auth.js
│   │   ├── board.js
│   │   ├── common.js               # API client, navbar, notifications, Socket.io
│   │   ├── profile.js
│   │   └── projects.js
│   ├── board.html
│   ├── index.html
│   ├── login.html
│   ├── profile.html
│   └── register.html
├── .env.example
├── .gitignore
├── package.json
└── README.md
```

## Setup & Installation

### 1. Clone & Install

```bash
git clone https://github.com/Loknath998/CodeAlpha_ProjectManager.git
cd CodeAlpha_ProjectManager
npm install
```

### 2. Configure Environment

Copy `.env.example` to `.env`:

```env
PORT=5001
MONGO_URI=mongodb://127.0.0.1:27017/projectmanager
JWT_SECRET=replace_with_a_secure_random_secret
```

### 3. Run the Server

```bash
npm start
```

Or in development mode:

```bash
npm run dev
```

Open `http://localhost:5001` in your browser.

## REST API Endpoints

| Method | Endpoint | Auth | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Register a new user |
| `POST` | `/api/auth/login` | Public | Login and obtain JWT |
| `GET` | `/api/auth/me` | Bearer | Current user profile |
| `GET` | `/api/projects` | Bearer | List user's projects |
| `POST` | `/api/projects` | Bearer | Create a group project |
| `GET` | `/api/projects/:id` | Bearer | Get project details |
| `PUT` | `/api/projects/:id` | Bearer | Add/remove project members or update project |
| `GET` | `/api/projects/:id/tasks` | Bearer | List all tasks in project |
| `POST` | `/api/projects/:id/tasks` | Bearer | Create a task in project |
| `PUT` | `/api/tasks/:id` | Bearer | Update task status, assignee, priority, etc. |
| `DELETE` | `/api/tasks/:id` | Bearer | Delete a task and its comments |
| `GET` | `/api/tasks/:id/comments` | Bearer | List comments for a task |
| `POST` | `/api/tasks/:id/comments` | Bearer | Add a comment to a task |
| `GET` | `/api/notifications` | Bearer | Get user's notifications and unread count |
| `PUT` | `/api/notifications/:id/read` | Bearer | Mark a notification as read |
| `PUT` | `/api/notifications/read-all` | Bearer | Mark all notifications as read |

## WebSocket Events (Socket.io)

- Client emits: `project:join` (`projectId`), `project:leave` (`projectId`)
- Server emits: `task:created`, `task:updated`, `task:deleted`, `comment:created`, `project:updated`, `notification:new`
