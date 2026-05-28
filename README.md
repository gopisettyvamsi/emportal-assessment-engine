# EmPortal Assessment Engine

> Enterprise-grade IBM-style online assessment platform with webcam proctoring, real-time face detection, coding sandbox, live admin monitoring, and multi-round support.

---

## Table of Contents

1. [Overview](#1-overview)
2. [Why Each Technology](#2-why-each-technology)
3. [Tech Stack](#3-tech-stack)
4. [Architecture](#4-architecture)
5. [Folder Structure](#5-folder-structure)
6. [Database Schema](#6-database-schema)
7. [Environment Variables](#7-environment-variables)
8. [Docker — Setup, Start, Stop, Configure](#8-docker--setup-start-stop-configure)
9. [Getting Started (Local Development)](#9-getting-started-local-development)
10. [API Reference](#10-api-reference)
11. [Socket Events](#11-socket-events)
12. [Feature Phases](#12-feature-phases)
13. [Integration with EmPortal](#13-integration-with-emportal)
14. [Deployment Guide](#14-deployment-guide)
15. [Troubleshooting](#15-troubleshooting)
16. [Developer Notes](#16-developer-notes)

---

## 1. Overview

EmPortal Assessment Engine is a **standalone repository** that works alongside the main EmPortal HR product. It handles the full online exam experience for job candidates — from proctoring to code execution to results.

### How the flow works

```
Step 1 — EmPortal (main app)
  HR Admin creates an assessment and assigns it to a candidate.
  EmPortal generates a unique token and inserts a session into MySQL.
  EmPortal sends the candidate an email with the exam link.

Step 2 — Candidate opens the link
  https://assessment.yourdomain.com/exam/abc123token
  The assessment engine validates the token and loads the exam.

Step 3 — Exam runs (this repo)
  Candidate completes rounds: Aptitude → Coding → HR
  Webcam is active throughout. Face detection runs in the browser.
  Violations (tab switch, no face, multiple faces) are logged in real time.
  Admin can watch all candidates live on the monitoring dashboard.

Step 4 — Results
  Answers are auto-graded. Score is written back to MySQL.
  EmPortal reads the score and shows it in the Candidate Profile.
```

---

## 2. Why Each Technology

Understanding why each tool was chosen helps developers make better decisions when extending the system.

| Technology | Why we use it | What happens without it |
|---|---|---|
| **Next.js** | Server-side rendering, file-based routing, same stack as EmPortal (TypeScript + React) | Need a separate React app with manual routing setup |
| **Fastify** | Lightweight Node.js server, excellent TypeScript support, handles WebSocket + REST together | Express works too but Fastify is faster and better typed |
| **Socket.io** | Two-way real-time communication — candidate violations → admin dashboard instantly | Admin has to manually refresh to see violations. No live monitoring. |
| **Judge0** | Self-hosted code execution engine. Supports 60+ languages. Handles Docker sandboxing, timeouts, memory limits internally | You would need to build your own sandboxed Docker runner (3-4 weeks of work) |
| **BullMQ** | Queue for async code grading jobs. Prevents API from blocking while Judge0 runs code | Code execution blocks the HTTP request, causes timeouts on slow submissions |
| **Valkey** | Free open-source Redis fork (Redis changed license in v7.4). Used as queue broker for BullMQ and for real-time session state | BullMQ requires Redis. Without it the job queue does not work. |
| **face-api.js** | Runs TensorFlow.js models directly in the browser. Detects faces without sending video to a server | You would need a server-side GPU + Python OpenCV setup. Much more expensive. |
| **MinIO** | Self-hosted S3-compatible object storage. Already used in EmPortal. Stores webcam snapshots and recordings. | No storage for proctoring evidence. Cannot review candidate during/after exam. |
| **Monaco Editor** | The same editor engine used in VS Code. Best-in-class code editor for browser. Supports syntax highlighting, autocomplete, 30+ languages. | A plain `<textarea>` — no syntax highlighting, no developer experience |
| **MySQL** | Shared database with EmPortal. Results written here are instantly visible in EmPortal candidate profiles. | Would need an API layer between the two apps to sync data |
| **Docker** | Runs Judge0, Valkey, and MinIO as isolated containers. One command to start everything. | You would need to install and configure each service manually on the server |

---

## 3. Tech Stack

### Frontend (`web/`)
| Technology | Version | Purpose |
|---|---|---|
| Next.js | 14.x | Pages, routing, SSR |
| React | 18.x | UI framework |
| TailwindCSS | 3.x | Utility-first CSS styling |
| Monaco Editor (`@monaco-editor/react`) | 4.x | VS Code-based code editor for coding rounds |
| face-api.js | 0.22.x | Browser-side face detection — no server GPU needed |
| Socket.io Client | 4.x | Real-time violation events |
| TypeScript | 5.x | Type safety across all components |

### Backend (`server/`)
| Technology | Version | Purpose |
|---|---|---|
| Fastify | 4.x | REST API server |
| Socket.io Server | 4.x | Real-time bidirectional events |
| Judge0 (self-hosted) | 1.13.x | Sandboxed code execution (60+ languages) |
| BullMQ | 5.x | Async job queue for code grading |
| Valkey | 7.2 | Free Redis fork — queue broker + session cache |
| Knex.js | 3.x | SQL query builder |
| MySQL2 | 3.x | MySQL database driver |
| MinIO SDK | 8.x | Upload snapshots and recordings to object storage |
| Axios | 1.x | HTTP client for Judge0 API calls |
| Zod | 3.x | Runtime request schema validation |
| TypeScript | 5.x | Type safety |

### Database Layer
| Store | Type | Purpose |
|---|---|---|
| MySQL | Relational DB | Sessions, results, violations, questions (shared with EmPortal) |
| Valkey | In-memory store | Job queue broker, session state, real-time cache |
| MinIO | Object storage | Webcam snapshots, video recordings |

---

## 4. Architecture

### System diagram

```
┌────────────────────────────────────────────────────────────────┐
│                 EmPortal Assessment Engine                     │
│                                                                │
│   ┌───────────────────────┐    ┌──────────────────────────┐   │
│   │   web/ (Next.js)      │    │   server/ (Fastify)      │   │
│   │   Port: 3001          │◄──►│   Port: 4000             │   │
│   │                       │    │                          │   │
│   │  /exam/[token]        │    │  REST API                │   │
│   │  /monitor             │    │  Socket.io               │   │
│   │  /results/[token]     │    │  BullMQ workers          │   │
│   └───────────────────────┘    └──────────┬───────────────┘   │
│                                           │                   │
│              ┌────────────────────────────┼─────────────┐     │
│              │                            │             │     │
│      ┌───────▼────────┐    ┌──────────────▼───┐   ┌────▼──┐  │
│      │     MySQL      │    │    Judge0        │   │MinIO  │  │
│      │ (Shared with   │    │    Port: 2358    │   │:9000  │  │
│      │  EmPortal)     │    │                  │   │:9001  │  │
│      └────────────────┘    └──────────────────┘   └───────┘  │
│                                      │                        │
│                             ┌────────▼───────┐                │
│                             │    Valkey      │                │
│                             │    Port: 6379  │                │
│                             └────────────────┘                │
└────────────────────────────────────────────────────────────────┘
```

### Data flow — Code Execution

```
Candidate writes code in Monaco Editor
        │
        ▼
POST /api/execute  (Fastify)
        │
        ▼
BullMQ — adds job to queue
        │
        ▼
Worker picks up job
        │
        ▼
POST http://judge0:2358/submissions  (Judge0 REST API)
        │
        ▼
Judge0 spins up isolated Docker container
Runs code with time + memory limits
        │
        ▼
Returns: stdout, stderr, status, time, memory
        │
        ▼
Worker saves result to MySQL (assessment_code_results)
        │
        ▼
Response sent back to candidate browser
```

### Data flow — Proctoring

```
Candidate's browser
  │
  ├── face-api.js detects face every 2 seconds
  │     ├── No face → emit 'log_violation' via Socket.io
  │     └── Multiple faces → emit 'log_violation' via Socket.io
  │
  ├── Canvas captures webcam frame every 30 seconds
  │     └── POST /api/snapshot/:token → MinIO stores image
  │
  └── Browser events
        ├── visibilitychange → tab switch → emit 'log_violation'
        ├── fullscreenchange → fullscreen exit → emit 'log_violation'
        └── keydown (Ctrl+C) → copy attempt → emit 'log_violation'

Socket.io Server
  └── receives 'log_violation'
        ├── saves to assessment_violations (MySQL)
        └── broadcasts to admin monitor room
```

---

## 5. Folder Structure

```
emportal-assessment-engine/
│
├── web/                                   # Next.js frontend — port 3001
│   ├── app/
│   │   ├── layout.tsx                     # Root HTML layout
│   │   ├── globals.css                    # Tailwind base styles
│   │   ├── page.tsx                       # Landing page
│   │   ├── exam/
│   │   │   └── [token]/
│   │   │       └── page.tsx               # Main candidate exam page
│   │   ├── monitor/
│   │   │   └── page.tsx                   # Admin live monitoring dashboard
│   │   └── results/
│   │       └── [token]/
│   │           └── page.tsx               # Results page after submission
│   │
│   ├── components/
│   │   ├── exam/
│   │   │   ├── ProctorCamera.tsx          # Webcam feed + periodic snapshot upload
│   │   │   ├── FaceDetector.tsx           # face-api.js — detect faces, emit violations
│   │   │   ├── MCQQuestion.tsx            # Multiple choice question component
│   │   │   ├── CodingQuestion.tsx         # Monaco editor + Run button + output panel
│   │   │   ├── Timer.tsx                  # Countdown timer, auto-submit on expire
│   │   │   ├── RoundNav.tsx               # Round switcher (Aptitude / Coding / HR)
│   │   │   └── ViolationAlert.tsx         # On-screen warning banner for violations
│   │   └── monitor/
│   │       ├── CandidateCard.tsx          # Live candidate status card
│   │       ├── ViolationFeed.tsx          # Real-time violation log feed
│   │       └── SnapshotGrid.tsx           # Auto-refreshing webcam snapshot grid
│   │
│   ├── lib/
│   │   ├── socket.ts                      # Socket.io client singleton
│   │   ├── api.ts                         # Axios wrapper for server API calls
│   │   └── faceapi.ts                     # face-api.js model loader
│   │
│   ├── public/
│   │   └── models/                        # face-api.js model weights (download separately)
│   │       ├── tiny_face_detector_model-weights_manifest.json
│   │       ├── face_landmark_68_model-weights_manifest.json
│   │       └── ...
│   │
│   ├── next.config.ts
│   ├── tailwind.config.ts
│   ├── tsconfig.json
│   └── package.json
│
├── server/                                # Fastify backend — port 4000
│   └── src/
│       ├── index.ts                       # Server bootstrap (Fastify + Socket.io)
│       │
│       ├── routes/
│       │   ├── index.ts                   # Registers all route plugins
│       │   ├── session.ts                 # GET validate / POST start / POST submit
│       │   ├── execute.ts                 # POST run code via Judge0
│       │   └── snapshot.ts               # POST upload webcam snapshot to MinIO
│       │
│       ├── sockets/
│       │   └── index.ts                   # Socket.io event registration
│       │
│       ├── jobs/
│       │   ├── index.ts                   # BullMQ queue + worker setup
│       │   └── gradeWorker.ts             # Auto-grade answers after submission
│       │
│       └── services/
│           ├── db.ts                      # Knex MySQL connection singleton
│           └── minio.ts                   # MinIO client + uploadSnapshot helper
│
├── shared/                                # Shared TypeScript types (used by web + server)
│   └── src/
│       └── index.ts                       # All interfaces, enums, event types
│
├── docker-compose.yml                     # Starts: Judge0 + Valkey + MinIO
├── judge0.conf                            # Judge0 execution limits + DB config
├── .env.example                           # Template for environment variables
├── .gitignore
├── package.json                           # npm workspaces monorepo config
└── README.md                              # This file
```

---

## 6. Database Schema

> All tables are in the **shared MySQL database** (same as EmPortal).
> Run these SQL statements manually on the MySQL server.

```sql
-- ── Assessment sessions ────────────────────────────────────────────────────────
-- One row per candidate exam attempt. Created by EmPortal, updated by this service.
CREATE TABLE assessment_sessions (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  token            VARCHAR(64)  NOT NULL UNIQUE,
  candidate_id     INT          NOT NULL,
  tenant_id        INT          NOT NULL DEFAULT 1,
  job_id           INT,
  assessment_id    INT,
  status           ENUM('pending','active','submitted','expired','terminated') DEFAULT 'pending',
  rounds_config    JSON,                           -- array of round definitions
  answers          JSON,                           -- submitted answers array
  total_score      DECIMAL(5,2),
  max_score        DECIMAL(5,2),
  passed           TINYINT(1),
  expires_at       DATETIME     NOT NULL,
  started_at       DATETIME,
  submitted_at     DATETIME,
  created_at       DATETIME     DEFAULT CURRENT_TIMESTAMP,
  deleted_at       DATETIME,
  INDEX idx_candidate (candidate_id),
  INDEX idx_status    (status)
);

-- ── Proctoring violations ──────────────────────────────────────────────────────
-- Every detected violation during an exam. Used in admin monitoring + reports.
CREATE TABLE assessment_violations (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  token        VARCHAR(64) NOT NULL,
  type         ENUM(
                 'tab_switch',
                 'fullscreen_exit',
                 'no_face',
                 'multiple_faces',
                 'copy_paste',
                 'right_click'
               ) NOT NULL,
  snapshot_url VARCHAR(500),
  occurred_at  DATETIME NOT NULL,
  created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_token (token)
);

-- ── Webcam snapshots ───────────────────────────────────────────────────────────
-- Captured every 30 seconds during active exam. URLs point to MinIO.
CREATE TABLE assessment_snapshots (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  token       VARCHAR(64)  NOT NULL,
  url         VARCHAR(500) NOT NULL,
  captured_at DATETIME     NOT NULL,
  INDEX idx_token (token)
);

-- ── Assessment rounds ──────────────────────────────────────────────────────────
-- Defines the rounds in an assessment template.
CREATE TABLE assessment_rounds (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  assessment_id    INT          NOT NULL,
  type             ENUM('aptitude','coding','hr') NOT NULL,
  title            VARCHAR(100) NOT NULL,
  duration_minutes INT          NOT NULL DEFAULT 30,
  order_index      INT          NOT NULL DEFAULT 0,
  created_at       DATETIME     DEFAULT CURRENT_TIMESTAMP
);

-- ── Code execution results ─────────────────────────────────────────────────────
-- Stores Judge0 output for each coding question submission.
CREATE TABLE assessment_code_results (
  id                  INT AUTO_INCREMENT PRIMARY KEY,
  token               VARCHAR(64) NOT NULL,
  question_id         INT         NOT NULL,
  language_id         INT         NOT NULL,
  source_code         TEXT,
  stdout              TEXT,
  stderr              TEXT,
  status              VARCHAR(50),
  execution_time      VARCHAR(20),
  memory_used         INT,
  test_cases_passed   INT DEFAULT 0,
  test_cases_total    INT DEFAULT 0,
  created_at          DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_token (token)
);
```

---

## 7. Environment Variables

Copy `.env.example` to `.env` and fill in your values.

```env
# ── MySQL Database ─────────────────────────────────────────────────────────────
# Same database as EmPortal. Both apps share this DB.
DB_HOST=localhost
DB_PORT=3306
DB_NAME=emportal
DB_USER=root
DB_PASSWORD=your_mysql_password

# ── Valkey (Redis fork) ────────────────────────────────────────────────────────
# Used by BullMQ for job queuing and real-time session state.
REDIS_URL=redis://localhost:6379

# ── Judge0 (code execution) ────────────────────────────────────────────────────
# URL where Judge0 is running (inside Docker).
JUDGE0_URL=http://localhost:2358

# ── MinIO (object storage) ─────────────────────────────────────────────────────
# Stores webcam snapshots and recordings.
MINIO_ENDPOINT=localhost
MINIO_PORT=9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=minioadmin123
MINIO_BUCKET=assessment-media

# ── Fastify Server ─────────────────────────────────────────────────────────────
SERVER_PORT=4000
SERVER_SECRET=change_this_to_a_strong_random_secret
WEB_URL=http://localhost:3001

# ── Next.js Web ────────────────────────────────────────────────────────────────
NEXT_PUBLIC_SERVER_URL=http://localhost:4000
NEXT_PUBLIC_APP_NAME=EmPortal Assessment
```

> **Important:** Never commit your `.env` file. Only `.env.example` goes into git.

---

## 8. Docker — Setup, Start, Stop, Configure

### What Docker runs in this project

| Container | Image | Port | Purpose |
|---|---|---|---|
| `assessment_valkey` | valkey/valkey:7.2-alpine | 6379 | Queue broker for BullMQ + session cache |
| `assessment_judge0` | judge0/judge0:1.13.1 | 2358 | Code execution API |
| `assessment_judge0_workers` | judge0/judge0:1.13.1 | — | Background workers that actually run code |
| `assessment_judge0_db` | postgres:13-alpine | — | Judge0's internal database (do NOT connect to this) |
| `assessment_judge0_redis` | redis:7-alpine | — | Judge0's internal queue (do NOT connect to this) |
| `assessment_minio` | minio/minio:latest | 9000, 9001 | Object storage for snapshots + recordings |

> **Note:** PostgreSQL and the internal Redis are **only for Judge0**. You never write SQL for them or connect to them from your code. Your application only connects to MySQL.

---

### Install Docker

**Windows:**
1. Download Docker Desktop from https://www.docker.com/products/docker-desktop
2. Install and restart your machine
3. Open Docker Desktop and wait for it to start (whale icon in taskbar)

**Linux (Ubuntu):**
```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
newgrp docker
```

---

### Start all services

```bash
# Start all containers in the background
docker-compose up -d
```

**What happens:**
1. Downloads images on first run (takes 2-5 minutes)
2. Starts Valkey immediately
3. Starts MinIO immediately
4. Starts Judge0 + its internal PostgreSQL + Redis
5. Judge0 runs database migrations automatically
6. All services are ready in ~30-60 seconds

**Verify everything is running:**
```bash
docker-compose ps
```

Expected output:
```
NAME                          STATUS
assessment_valkey             Up
assessment_minio              Up
assessment_judge0             Up
assessment_judge0_workers     Up
assessment_judge0_db          Up
assessment_judge0_redis       Up
```

**Verify Judge0 is ready:**
```bash
curl http://localhost:2358/health
# Expected: {"status":"ok"}
```

**Access MinIO dashboard:**
```
Open: http://localhost:9001
Username: minioadmin
Password: minioadmin123
```

---

### Stop all services

```bash
# Stop containers (data is preserved)
docker-compose down

# Stop AND delete all data volumes (fresh start)
docker-compose down -v
```

---

### Restart a single service

```bash
# Restart only Judge0
docker-compose restart judge0-server

# Restart only Valkey
docker-compose restart valkey

# Restart only MinIO
docker-compose restart minio
```

---

### View logs

```bash
# All services
docker-compose logs -f

# Only Judge0
docker-compose logs -f judge0-server

# Only Valkey
docker-compose logs -f valkey

# Only MinIO
docker-compose logs -f minio
```

---

### Configure Judge0 execution limits

Edit `judge0.conf` to change limits:

```conf
# Maximum CPU time per submission (seconds)
CPU_TIME_LIMIT=5

# Extra time buffer for system overhead
CPU_EXTRA_TIME=1

# Maximum wall clock time (seconds)
WALL_TIME_LIMIT=10

# Maximum memory per submission (kilobytes) — 128MB
MEMORY_LIMIT=128000

# Maximum stack size (kilobytes) — 64MB
STACK_LIMIT=64000

# Maximum number of processes a submission can create
MAX_PROCESSES_AND_OR_THREADS=30

# Maximum output file size (kilobytes) — 1MB
MAX_FILE_SIZE=1024
```

After editing `judge0.conf`, restart Judge0:
```bash
docker-compose restart judge0-server judge0-workers
```

---

### Configure MinIO buckets

By default, the application creates the `assessment-media` bucket automatically on startup. To create it manually:

```bash
# Open MinIO console at http://localhost:9001
# Login: minioadmin / minioadmin123
# Go to Buckets → Create Bucket → Name: assessment-media
```

---

## 9. Getting Started (Local Development)

### Prerequisites
- Node.js 18 or higher (`node --version`)
- Docker Desktop running
- Access credentials to the EmPortal MySQL database

---

### Step 1 — Clone the repository
```bash
git clone https://github.com/your-org/emportal-assessment-engine.git
cd emportal-assessment-engine
```

### Step 2 — Start Docker services
```bash
docker-compose up -d
```
Wait 30-60 seconds for Judge0 to be ready.

### Step 3 — Configure environment
```bash
cp .env.example .env
```
Open `.env` and fill in your MySQL credentials. All other values can stay as defaults for local development.

### Step 4 — Download face-api.js models
The face detection models must be in `web/public/models/`. Download them:
```bash
# Create the folder
mkdir -p web/public/models

# Download from the face-api.js GitHub releases:
# https://github.com/justadudewhohacks/face-api.js/tree/master/weights
# Download all files from that folder into web/public/models/
```

### Step 5 — Run database setup
Run the SQL from [Section 6](#6-database-schema) on your MySQL database.

### Step 6 — Install dependencies
```bash
npm install
```

### Step 7 — Start development
```bash
npm run dev
```

This starts both servers concurrently:
- `web` → http://localhost:3001
- `server` → http://localhost:4000

### Verify everything works
```bash
# Check server health
curl http://localhost:4000/health
# Expected: {"status":"ok"}

# Check Judge0
curl http://localhost:2358/health
# Expected: {"status":"ok"}

# Open exam page in browser
http://localhost:3001/exam/test-token
```

---

## 10. API Reference

### Base URL
```
http://localhost:4000
```

---

### Session — `/api/session`

#### `GET /api/session/:token`
Validates a token and returns the exam session data. Called when the candidate opens the exam link.

**Response 200:**
```json
{
  "success": true,
  "data": {
    "token": "abc123",
    "status": "pending",
    "rounds_config": [
      { "type": "aptitude", "title": "Aptitude Round", "durationMinutes": 30 },
      { "type": "coding",   "title": "Coding Round",   "durationMinutes": 45 }
    ],
    "expires_at": "2026-05-31T10:00:00Z"
  }
}
```

**Error responses:**
| Code | Meaning |
|---|---|
| `404` | Token not found or invalid |
| `410` | Link has expired |
| `409` | Already submitted |

---

#### `POST /api/session/:token/start`
Marks the session as active. Called when candidate clicks the Begin button.

**Response 200:** `{ "success": true }`

**Error:** `400` if session is not in `pending` state.

---

#### `POST /api/session/:token/submit`
Submits all answers. Called when candidate clicks Submit or timer expires.

**Request body:**
```json
{
  "answers": [
    { "questionId": 1, "answer": "A" },
    { "questionId": 2, "answer": "B" },
    { "questionId": 3, "answer": "print('hello')", "languageId": 71 }
  ]
}
```

**Response 200:** `{ "success": true }`

---

### Execute — `/api/execute`

#### `POST /api/execute`
Runs code via Judge0. Returns execution output.

**Request body:**
```json
{
  "source_code": "print('Hello World')",
  "language_id": 71,
  "stdin": ""
}
```

**Response 200:**
```json
{
  "success": true,
  "data": {
    "stdout": "Hello World\n",
    "stderr": "",
    "status": "Accepted",
    "status_id": 3,
    "time": "0.031",
    "memory": 9216
  }
}
```

**Judge0 Status IDs:**
| ID | Status | Meaning |
|---|---|---|
| 1 | In Queue | Waiting to be executed |
| 2 | Processing | Currently running |
| 3 | Accepted | Ran successfully |
| 4 | Wrong Answer | Output doesn't match expected |
| 5 | Time Limit Exceeded | Took too long |
| 6 | Compilation Error | Code failed to compile |
| 7-12 | Runtime Errors | Segfault, memory error, etc. |

**Common Language IDs:**
| Language | ID |
|---|---|
| JavaScript (Node.js 12) | 63 |
| Python 3 | 71 |
| TypeScript | 74 |
| Java | 62 |
| C | 50 |
| C++ | 54 |
| C# | 51 |
| Go | 60 |
| Kotlin | 78 |
| Rust | 73 |
| PHP | 68 |
| Ruby | 72 |

#### `GET /api/execute/languages`
Returns the full list of supported languages from Judge0.

---

### Snapshot — `/api/snapshot`

#### `POST /api/snapshot/:token`
Uploads a webcam snapshot to MinIO. Called every 30 seconds by the browser.

**Request:** `multipart/form-data` with field `file` (JPEG image blob)

**Response 200:**
```json
{
  "success": true,
  "url": "http://localhost:9000/assessment-media/snapshots/abc123/1716890000000.jpg"
}
```

---

## 11. Socket Events

### Connection
```ts
import { io } from 'socket.io-client'
const socket = io('http://localhost:4000')
```

### Events: Client → Server

| Event | Payload | When to emit |
|---|---|---|
| `join_session` | `token: string` | When candidate exam page loads |
| `join_monitor` | `adminId: string` | When admin opens monitoring dashboard |
| `log_violation` | `Violation` object | When proctoring detects a violation |

### Events: Server → Client

| Event | Payload | When fired |
|---|---|---|
| `violation_logged` | `Violation` object | Broadcast to all monitors when any candidate violates |
| `session_terminated` | `{ token, reason }` | When admin terminates a candidate's session |

### Violation object schema
```ts
{
  token:       string,    // exam session token
  type:        'tab_switch' | 'fullscreen_exit' | 'no_face' | 'multiple_faces' | 'copy_paste' | 'right_click',
  timestamp:   string,    // ISO date string
  snapshotUrl: string     // optional — MinIO URL of the snapshot at violation time
}
```

### Socket.io room structure
```
session:{token}   — one room per active candidate session
monitor:all       — all admin monitors join this room
```

---

## 12. Feature Phases

### Phase 1 — Proctoring + Aptitude Round *(start here)*

**Exam page `/exam/[token]`:**
- [ ] Load session from `GET /api/session/:token`
- [ ] Show candidate name, job title, round list, duration
- [ ] Begin button → `POST /api/session/:token/start` → enter fullscreen
- [ ] Fullscreen enforcement — `requestFullscreen()` on Begin click
- [ ] Detect fullscreen exit → log `fullscreen_exit` violation
- [ ] Webcam feed — `getUserMedia({ video: true })` → show in corner
- [ ] Periodic snapshot — Canvas `drawImage()` → Blob → `POST /api/snapshot/:token` every 30s
- [ ] face-api.js face detection — detect on webcam stream every 2 seconds
  - 0 faces → log `no_face` violation
  - 2+ faces → log `multiple_faces` violation
- [ ] Tab switch — `document.addEventListener('visibilitychange')` → log `tab_switch`
- [ ] Copy block — `keydown` Ctrl+C / Ctrl+V → `preventDefault()` → log `copy_paste`
- [ ] Right-click block — `contextmenu` → `preventDefault()` → log `right_click`
- [ ] Violation alert banner — show warning on screen for 3 seconds per violation
- [ ] MCQ question component — 4 options, radio select, highlight selected
- [ ] True/False question — 2 option buttons
- [ ] Question navigation — Previous / Next buttons, question number indicator
- [ ] Progress indicator — X of Y questions answered
- [ ] Countdown timer — per round, large display, red when < 5 minutes
- [ ] Auto-submit when timer reaches 0
- [ ] Submit button — confirmation dialog → `POST /api/session/:token/submit`
- [ ] Redirect to `/results/[token]` after submit

---

### Phase 2 — Coding Round

- [ ] Monaco Editor — integrate `@monaco-editor/react`
- [ ] Language selector — dropdown with common languages
- [ ] Starter code — pre-populated from `question.starterCode`
- [ ] Run button → `POST /api/execute` → show output panel below editor
- [ ] Output panel — stdout (green), stderr (red), status badge, execution time
- [ ] Test case panel — show public test cases with input / expected / actual
- [ ] Pass/Fail badge per test case
- [ ] Hidden test cases — evaluated server-side on final submit only
- [ ] Save code draft — localStorage per questionId to preserve code on navigation
- [ ] Submit all coding answers with final source code on session submit

---

### Phase 3 — Admin Live Monitoring Dashboard `/monitor`

- [ ] Auth gate — only allow admin users (validate token/session)
- [ ] Connect to Socket.io as admin: `emit('join_monitor', adminId)`
- [ ] Fetch all active sessions on load
- [ ] Candidate cards grid — one card per active candidate showing:
  - Name, job title
  - Current round + time remaining
  - Violation count (color-coded: green/yellow/red)
  - Latest webcam snapshot (auto-refresh every 30s)
  - Status badge (Active / Submitted / Terminated)
- [ ] Real-time violation feed — live stream of `violation_logged` events
- [ ] Click candidate card → expand to full detail view
- [ ] Terminate session button → emit `session_terminated` to candidate
- [ ] Snapshot viewer — click snapshot to view full size
- [ ] Filter by job / violation count / status
- [ ] Export violations report per candidate as CSV

---

### Phase 4 — Auto Grading + Results

- [ ] BullMQ grading worker — triggered on session submit
- [ ] MCQ grading — compare `answer` vs `correct_answer` per question
- [ ] Coding grading — run each code submission against hidden test cases via Judge0
- [ ] Score calculation: `(marks_earned / total_marks) × 100`
- [ ] Pass threshold — configurable per assessment (e.g., 60%)
- [ ] Update `assessment_sessions.total_score`, `max_score`, `passed`
- [ ] Results page `/results/[token]`:
  - Total score + percentage
  - Pass / Fail badge
  - Round-by-round breakdown
  - Number of violations summary
  - Thank you message
- [ ] EmPortal reads score — visible in Candidate Profile → Assessment tab

---

### Phase 5 — Multi-Round Support

- [ ] Round navigation header — tabs/steps showing all rounds
- [ ] Per-round timer — independent countdown per round
- [ ] Round gate — cannot proceed to next round before current is complete or time expired
- [ ] Round config from `rounds_config` JSON in `assessment_sessions`
- [ ] Save round-level progress separately
- [ ] Mixed rounds — e.g., Round 1: MCQ, Round 2: Coding, Round 3: HR questionnaire

---

## 13. Integration with EmPortal

### Creating a session from EmPortal

EmPortal inserts a row into `assessment_sessions` and sends the candidate the exam link:

```sql
INSERT INTO assessment_sessions (
  token,
  candidate_id,
  tenant_id,
  job_id,
  assessment_id,
  status,
  rounds_config,
  expires_at
) VALUES (
  UUID(),                  -- generate a unique token
  42,                      -- candidates.id
  1,                       -- tenant_id
  15,                      -- job_requisitions.id
  3,                       -- assessment template id
  'pending',
  JSON_ARRAY(
    JSON_OBJECT('type','aptitude','title','Aptitude Round','durationMinutes',30),
    JSON_OBJECT('type','coding',  'title','Coding Round',  'durationMinutes',45)
  ),
  DATE_ADD(NOW(), INTERVAL 3 DAY)
);
```

### Exam link format
```
https://assessment.yourdomain.com/exam/{token}
```

### Reading results back in EmPortal

```sql
SELECT
  total_score,
  max_score,
  passed,
  status,
  submitted_at,
  (SELECT COUNT(*) FROM assessment_violations WHERE token = s.token) AS violation_count
FROM assessment_sessions s
WHERE candidate_id = 42
ORDER BY created_at DESC
LIMIT 1;
```

---

## 14. Deployment Guide

### Production architecture

```
Internet
    │
    ▼
Nginx (SSL termination)
    ├── assessment.yourdomain.com     → web/ (Next.js, port 3001)
    └── assessment-api.yourdomain.com → server/ (Fastify, port 4000)

Internal network
    ├── MySQL (shared with EmPortal)
    ├── Judge0 (port 2358, internal only)
    ├── Valkey (port 6379, internal only)
    └── MinIO (port 9000 internal, 9001 console)
```

---

### Step 1 — Server requirements

| Resource | Minimum | Recommended |
|---|---|---|
| CPU | 2 cores | 4 cores |
| RAM | 4 GB | 8 GB |
| Disk | 20 GB | 50 GB |
| OS | Ubuntu 20.04+ | Ubuntu 22.04 LTS |

---

### Step 2 — Install Docker on Linux server

```bash
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
sudo systemctl enable docker
sudo systemctl start docker
```

---

### Step 3 — Clone and configure

```bash
git clone https://github.com/your-org/emportal-assessment-engine.git
cd emportal-assessment-engine
cp .env.example .env
nano .env   # Fill in production values
```

Production `.env` values to change:
```env
DB_HOST=your-mysql-server-ip
DB_PASSWORD=strong_production_password
SERVER_SECRET=very_long_random_string_here
WEB_URL=https://assessment.yourdomain.com
NEXT_PUBLIC_SERVER_URL=https://assessment-api.yourdomain.com
MINIO_SECRET_KEY=strong_minio_password
```

---

### Step 4 — Start Docker services

```bash
docker-compose up -d
```

---

### Step 5 — Build and start web + server

```bash
npm install

# Build web (Next.js)
npm run build --workspace=web

# Start web in production
npm run start --workspace=web &

# Start server in production
npm run build --workspace=server
npm run start --workspace=server &
```

---

### Step 6 — Configure Nginx

Install Nginx:
```bash
sudo apt install nginx
```

Create config at `/etc/nginx/sites-available/assessment`:
```nginx
# Web (Next.js)
server {
    listen 80;
    server_name assessment.yourdomain.com;

    location / {
        proxy_pass http://localhost:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}

# API (Fastify + Socket.io)
server {
    listen 80;
    server_name assessment-api.yourdomain.com;

    location / {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
    }
}
```

Enable and add SSL:
```bash
sudo ln -s /etc/nginx/sites-available/assessment /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl reload nginx

# Add SSL with Let's Encrypt (free)
sudo apt install certbot python3-certbot-nginx
sudo certbot --nginx -d assessment.yourdomain.com -d assessment-api.yourdomain.com
```

---

### Step 7 — Keep services running with PM2

```bash
npm install -g pm2

# Start web
pm2 start "npm run start --workspace=web" --name assessment-web

# Start server
pm2 start "node server/dist/index.js" --name assessment-server

# Auto-restart on reboot
pm2 startup
pm2 save
```

---

## 15. Troubleshooting

### Judge0 not responding
```bash
# Check logs
docker logs assessment_judge0

# Wait longer — Judge0 takes 30-60s on first boot
# Then retry:
curl http://localhost:2358/health
```

### Valkey connection refused
```bash
# Check if running
docker-compose ps | grep valkey

# Restart
docker-compose restart valkey

# Test connection
docker exec assessment_valkey valkey-cli ping
# Expected: PONG
```

### MinIO bucket not found
```bash
# Open MinIO console: http://localhost:9001
# Login: minioadmin / minioadmin123
# Create bucket named: assessment-media
```

### face-api.js models not loading
```
Error: Failed to fetch model from /models/...
```
Download model weight files from:
https://github.com/justadudewhohacks/face-api.js/tree/master/weights

Place all files in `web/public/models/`

### MySQL connection error
```
Error: ER_ACCESS_DENIED_ERROR
```
Check your `.env` file — `DB_HOST`, `DB_USER`, `DB_PASSWORD` must match your MySQL server.

### Socket.io CORS error
```
Cross-Origin Request Blocked
```
Make sure `WEB_URL` in `.env` exactly matches the URL of your Next.js app (including port).

---

## 16. Developer Notes

- **PostgreSQL is only for Judge0.** Never write SQL for it. Never connect to it from application code.
- **Shared MySQL.** Both this repo and EmPortal connect to the same MySQL database. Coordinate schema changes with the EmPortal team.
- **face-api.js models** must be in `web/public/models/`. They are not included in the repo due to file size (~6MB total). Download from the official GitHub.
- **Socket.io room naming convention:**
  - Candidate rooms: `session:{token}`
  - Admin monitor room: `monitor:all`
- **Judge0 language IDs** are fixed — see the table in Section 10. Use `GET /api/execute/languages` to get the full current list from your running Judge0 instance.
- **Valkey** is 100% compatible with Redis. All `ioredis` code works without changes. Do not install Redis separately.
- **Snapshot interval:** 30 seconds is the default. Adjustable in `ProctorCamera.tsx`.
- **Face detection interval:** 2 seconds is the default. Adjustable in `FaceDetector.tsx`.
- **Token expiry:** default 3 days. Set `expires_at` when creating the session in EmPortal.
- **Auto-submit:** when the round timer reaches 0, the exam auto-submits regardless of completion.
- **BullMQ Pro** features are not needed. The free open-source BullMQ is sufficient.
