# EmPortal Assessment Engine

An IBM-style online assessment platform with webcam proctoring, face detection, coding sandbox, real-time admin monitoring, and multi-round support. Built as a standalone service that integrates with the main EmPortal application via a shared MySQL database.

---

## Table of Contents

1. [Overview](#overview)
2. [Tech Stack](#tech-stack)
3. [Architecture](#architecture)
4. [Folder Structure](#folder-structure)
5. [Database Schema](#database-schema)
6. [Environment Variables](#environment-variables)
7. [Getting Started](#getting-started)
8. [API Reference](#api-reference)
9. [Socket Events](#socket-events)
10. [Feature Phases](#feature-phases)
11. [Integration with EmPortal](#integration-with-emportal)
12. [Infrastructure](#infrastructure)

---

## Overview

EmPortal Assessment Engine is a **separate repository** from the main EmPortal product. The main EmPortal app generates an assessment link with a unique token and sends it to the candidate via email. The candidate opens the link, lands on this assessment engine, and takes the exam. Results are written back to the shared MySQL database where EmPortal can read them.

```
EmPortal (main app)
  │
  ├── Creates assessment session (token) in MySQL
  ├── Sends link to candidate: https://assessment.yourdomain.com/exam/[token]
  │
  ▼
EmPortal Assessment Engine (this repo)
  │
  ├── Validates token
  ├── Runs exam (proctoring + questions + coding)
  ├── Writes results back to MySQL
  │
  ▼
EmPortal (main app)
  └── Reads results → shows in Candidate Profile
```

---

## Tech Stack

### Frontend
| Technology | Version | Purpose |
|---|---|---|
| Next.js | 14.x | Candidate exam pages + admin monitoring UI |
| React | 18.x | UI framework |
| TailwindCSS | 3.x | Styling |
| Monaco Editor | 4.x | VS Code-based code editor for coding rounds |
| face-api.js | 0.22.x | Browser-side face detection (no GPU server needed) |
| Socket.io Client | 4.x | Real-time violation events to admin |
| TypeScript | 5.x | Type safety |

### Backend
| Technology | Version | Purpose |
|---|---|---|
| Fastify | 4.x | HTTP server (REST API) |
| Socket.io Server | 4.x | Real-time bidirectional communication |
| Judge0 | 1.13.x | Self-hosted sandboxed code execution engine |
| BullMQ | 5.x | Job queue for async code execution |
| Valkey | 7.2 | Free Redis fork — queue broker + session state |
| MinIO | latest | Object storage for webcam snapshots + recordings |
| Knex.js | 3.x | MySQL query builder |
| MySQL2 | 3.x | MySQL driver |
| Axios | 1.x | HTTP client for Judge0 API calls |
| Zod | 3.x | Request validation |
| TypeScript | 5.x | Type safety |

### Infrastructure
| Technology | Purpose |
|---|---|
| Docker + Docker Compose | Runs Judge0 + Valkey + MinIO |
| Nginx (optional) | Reverse proxy for production |

### Database
| Store | Purpose |
|---|---|
| MySQL | Assessment sessions, results, violations, questions (shared with EmPortal) |
| Valkey (Redis) | Active session state, job queue, real-time keys (ephemeral) |
| MinIO | Webcam snapshots, video recordings, audio chunks |

---

## Architecture

```
┌─────────────────────────────────────────────────────────┐
│                EmPortal Assessment Engine                │
│                                                         │
│  ┌──────────────────┐      ┌─────────────────────────┐  │
│  │   web/ (Next.js) │      │   server/ (Fastify)     │  │
│  │   port: 3001     │◄────►│   port: 4000            │  │
│  │                  │      │                         │  │
│  │ /exam/[token]    │      │ REST API routes         │  │
│  │ /monitor         │      │ Socket.io server        │  │
│  │ /results/[token] │      │ BullMQ workers          │  │
│  └──────────────────┘      └────────────┬────────────┘  │
│                                         │               │
│                    ┌────────────────────┼────────────┐  │
│                    │                    │            │  │
│             ┌──────▼──────┐  ┌─────────▼───┐  ┌────▼─┐ │
│             │   MySQL     │  │   Judge0    │  │MinIO │ │
│             │ (shared DB) │  │  port:2358  │  │:9000 │ │
│             └─────────────┘  └─────────────┘  └──────┘ │
│                                    │                    │
│                             ┌──────▼──────┐             │
│                             │   Valkey    │             │
│                             │  port:6379  │             │
│                             └─────────────┘             │
└─────────────────────────────────────────────────────────┘
```

---

## Folder Structure

```
emportal-assessment-engine/
│
├── web/                              # Next.js frontend (port 3001)
│   ├── app/
│   │   ├── layout.tsx                # Root layout
│   │   ├── page.tsx                  # Home (redirect page)
│   │   ├── exam/
│   │   │   └── [token]/
│   │   │       └── page.tsx          # Candidate exam page (main page)
│   │   ├── monitor/
│   │   │   └── page.tsx              # Admin live monitoring dashboard
│   │   └── results/
│   │       └── [token]/
│   │           └── page.tsx          # Results page after submission
│   ├── components/
│   │   ├── exam/
│   │   │   ├── ProctorCamera.tsx     # Webcam feed + snapshot capture
│   │   │   ├── FaceDetector.tsx      # face-api.js face detection
│   │   │   ├── MCQQuestion.tsx       # Multiple choice question UI
│   │   │   ├── CodingQuestion.tsx    # Monaco editor + run button
│   │   │   ├── Timer.tsx             # Countdown timer per round
│   │   │   ├── RoundNav.tsx          # Round navigation (Aptitude / Coding / HR)
│   │   │   └── ViolationAlert.tsx    # On-screen warning when violation detected
│   │   └── monitor/
│   │       ├── CandidateCard.tsx     # Live candidate status card
│   │       ├── ViolationFeed.tsx     # Real-time violation log
│   │       └── SnapshotGrid.tsx      # Grid of latest webcam snapshots
│   └── lib/
│       ├── socket.ts                 # Socket.io client singleton
│       ├── api.ts                    # API call helpers
│       └── faceapi.ts                # face-api.js loader + model loader
│
├── server/                           # Fastify backend (port 4000)
│   └── src/
│       ├── index.ts                  # Server entry point
│       ├── routes/
│       │   ├── index.ts              # Route registration
│       │   ├── session.ts            # GET/POST session (validate/start/submit)
│       │   ├── execute.ts            # POST /execute (Judge0 proxy)
│       │   └── snapshot.ts           # POST /snapshot/:token (MinIO upload)
│       ├── sockets/
│       │   └── index.ts              # Socket.io event handlers
│       ├── jobs/
│       │   ├── index.ts              # BullMQ queue setup
│       │   └── gradeWorker.ts        # Auto-grade submitted answers worker
│       └── services/
│           ├── db.ts                 # Knex MySQL connection
│           └── minio.ts              # MinIO client + upload helper
│
├── shared/                           # Shared TypeScript types
│   └── src/
│       └── index.ts                  # All shared interfaces + enums
│
├── docker-compose.yml                # Judge0 + Valkey + MinIO
├── judge0.conf                       # Judge0 configuration
├── .env.example                      # All required env variables
├── .gitignore
└── package.json                      # npm workspaces monorepo root
```

---

## Database Schema

> All tables are in the **shared MySQL database** (same as EmPortal). Run these SQL statements manually.

### assessment_sessions
Stores each candidate's exam session created by EmPortal.

```sql
CREATE TABLE assessment_sessions (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  token            VARCHAR(64) NOT NULL UNIQUE,
  candidate_id     INT NOT NULL,
  tenant_id        INT NOT NULL DEFAULT 1,
  job_id           INT,
  assessment_id    INT,
  status           ENUM('pending','active','submitted','expired','terminated') DEFAULT 'pending',
  rounds_config    JSON,
  answers          JSON,
  total_score      DECIMAL(5,2),
  max_score        DECIMAL(5,2),
  passed           TINYINT(1),
  expires_at       DATETIME NOT NULL,
  started_at       DATETIME,
  submitted_at     DATETIME,
  created_at       DATETIME DEFAULT CURRENT_TIMESTAMP,
  deleted_at       DATETIME
);
```

### assessment_violations
Logs every proctoring violation per session.

```sql
CREATE TABLE assessment_violations (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  token        VARCHAR(64) NOT NULL,
  type         ENUM('tab_switch','fullscreen_exit','no_face','multiple_faces','copy_paste','right_click') NOT NULL,
  snapshot_url VARCHAR(500),
  occurred_at  DATETIME NOT NULL,
  created_at   DATETIME DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_token (token)
);
```

### assessment_snapshots
Stores webcam snapshot URLs captured periodically during the exam.

```sql
CREATE TABLE assessment_snapshots (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  token       VARCHAR(64) NOT NULL,
  url         VARCHAR(500) NOT NULL,
  captured_at DATETIME NOT NULL,
  INDEX idx_token (token)
);
```

### assessment_rounds
Defines rounds within an assessment (Aptitude, Coding, HR).

```sql
CREATE TABLE assessment_rounds (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  assessment_id    INT NOT NULL,
  type             ENUM('aptitude','coding','hr') NOT NULL,
  title            VARCHAR(100) NOT NULL,
  duration_minutes INT NOT NULL DEFAULT 30,
  order_index      INT NOT NULL DEFAULT 0,
  created_at       DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

### assessment_code_results
Stores Judge0 execution result per coding answer.

```sql
CREATE TABLE assessment_code_results (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  token            VARCHAR(64) NOT NULL,
  question_id      INT NOT NULL,
  language_id      INT NOT NULL,
  source_code      TEXT,
  stdout           TEXT,
  stderr           TEXT,
  status           VARCHAR(50),
  execution_time   VARCHAR(20),
  memory_used      INT,
  test_cases_passed INT DEFAULT 0,
  test_cases_total  INT DEFAULT 0,
  created_at       DATETIME DEFAULT CURRENT_TIMESTAMP
);
```

---

## Environment Variables

Copy `.env.example` to `.env` and fill in:

```env
# ── Database (shared with EmPortal — MySQL only) ─────────────────────────────
DB_HOST=localhost
DB_PORT=3306
DB_NAME=emportal
DB_USER=root
DB_PASSWORD=your_mysql_password

# ── Valkey / Redis ────────────────────────────────────────────────────────────
REDIS_URL=redis://localhost:6379

# ── Judge0 (code execution) ───────────────────────────────────────────────────
JUDGE0_URL=http://localhost:2358

# ── MinIO (object storage) ────────────────────────────────────────────────────
MINIO_ENDPOINT=localhost
MINIO_PORT=9000
MINIO_ACCESS_KEY=minioadmin
MINIO_SECRET_KEY=minioadmin123
MINIO_BUCKET=assessment-media

# ── Server ────────────────────────────────────────────────────────────────────
SERVER_PORT=4000
SERVER_SECRET=change_this_to_a_strong_secret
WEB_URL=http://localhost:3001

# ── Web (Next.js) ─────────────────────────────────────────────────────────────
NEXT_PUBLIC_SERVER_URL=http://localhost:4000
NEXT_PUBLIC_APP_NAME=EmPortal Assessment
```

> **Note:** PostgreSQL credentials in `docker-compose.yml` are for Judge0's internal use only. You never connect to PostgreSQL directly.

---

## Getting Started

### Prerequisites
- Node.js 18+
- Docker Desktop (or Docker Engine on Linux)
- Access to the EmPortal MySQL database

### 1. Clone the repo
```bash
git clone https://github.com/your-org/emportal-assessment-engine.git
cd emportal-assessment-engine
```

### 2. Start infrastructure (Judge0 + Valkey + MinIO)
```bash
docker-compose up -d
```

Wait ~30 seconds for Judge0 to fully boot. Verify:
```bash
curl http://localhost:2358/health
# Should return: {"status":"ok"}
```

### 3. Set up environment
```bash
cp .env.example .env
# Edit .env with your MySQL credentials
```

### 4. Install dependencies
```bash
npm install
```

### 5. Run database migrations
Run the SQL statements from the [Database Schema](#database-schema) section manually on your MySQL database.

### 6. Start development servers
```bash
npm run dev
```

This starts both `web` (port 3001) and `server` (port 4000) concurrently.

### Access points
| Service | URL |
|---|---|
| Candidate exam | http://localhost:3001/exam/[token] |
| Admin monitor | http://localhost:3001/monitor |
| Fastify API | http://localhost:4000 |
| Judge0 API | http://localhost:2358 |
| MinIO Console | http://localhost:9001 (user: minioadmin / pass: minioadmin123) |

---

## API Reference

### Session Routes — `GET/POST /api/session`

#### `GET /api/session/:token`
Validates a token and returns session data.

**Response:**
```json
{
  "success": true,
  "data": {
    "token": "abc123",
    "candidate_id": 42,
    "status": "pending",
    "rounds_config": [...],
    "expires_at": "2026-05-29T10:00:00Z"
  }
}
```

**Error responses:**
- `404` — Invalid or expired link
- `410` — Link has expired
- `409` — Already submitted

---

#### `POST /api/session/:token/start`
Marks session as active when candidate clicks Begin.

**Response:** `{ "success": true }`

---

#### `POST /api/session/:token/submit`
Submits all answers and marks session as submitted.

**Body:**
```json
{
  "answers": [
    { "questionId": 1, "answer": "A" },
    { "questionId": 2, "answer": "print('hello')", "languageId": 71 }
  ]
}
```

---

### Execute Routes — `POST /api/execute`

#### `POST /api/execute`
Submits code to Judge0 and returns execution result.

**Body:**
```json
{
  "source_code": "print('Hello World')",
  "language_id": 71,
  "stdin": ""
}
```

**Response:**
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

**Common Judge0 language IDs:**
| Language | ID |
|---|---|
| JavaScript (Node.js) | 63 |
| Python 3 | 71 |
| Java | 62 |
| C++ | 54 |
| C | 50 |
| TypeScript | 74 |
| Go | 60 |
| C# | 51 |

---

#### `GET /api/execute/languages`
Returns all supported languages from Judge0.

---

### Snapshot Routes — `POST /api/snapshot`

#### `POST /api/snapshot/:token`
Uploads a webcam snapshot (multipart/form-data) to MinIO.

**Body:** `multipart/form-data` with field `file` (JPEG image)

**Response:**
```json
{
  "success": true,
  "url": "http://localhost:9000/assessment-media/snapshots/abc123/1716890000000.jpg"
}
```

---

## Socket Events

### Client → Server

| Event | Payload | Description |
|---|---|---|
| `join_session` | `token: string` | Candidate joins their session room |
| `join_monitor` | `adminId: string` | Admin joins the monitoring room |
| `log_violation` | `Violation` | Candidate reports a violation |

### Server → Client

| Event | Payload | Description |
|---|---|---|
| `violation_logged` | `Violation` | Broadcast to admin monitors when violation occurs |
| `session_terminated` | `{ token, reason }` | Admin terminates a candidate's session |

### Violation object
```ts
{
  token: string
  type: 'tab_switch' | 'fullscreen_exit' | 'no_face' | 'multiple_faces' | 'copy_paste' | 'right_click'
  timestamp: string   // ISO date string
  snapshotUrl?: string
}
```

---

## Feature Phases

### Phase 1 — Proctoring + Aptitude Round *(build this first)*
- [ ] Exam page `/exam/[token]` — validate token, show candidate info, Begin button
- [ ] Fullscreen enforcement — force fullscreen on Begin, detect and warn on exit
- [ ] Webcam feed — show live camera in corner using `getUserMedia`
- [ ] Periodic snapshot — capture frame from webcam every 30 seconds → POST to `/api/snapshot/:token`
- [ ] Face detection — load face-api.js models, detect faces in webcam stream
  - No face detected → log `no_face` violation via Socket.io
  - Multiple faces detected → log `multiple_faces` violation
  - Looking away → log warning
- [ ] Tab switch detection — `visibilitychange` event → log `tab_switch` violation
- [ ] Copy-paste / right-click block — `keydown` + `contextmenu` event prevention
- [ ] On-screen violation alert — show warning banner when violation is detected
- [ ] MCQ question UI — render questions with 4 options, select answer, navigate next/prev
- [ ] True/False question UI — two option buttons
- [ ] Countdown timer — per round, auto-submit when time expires
- [ ] Submit flow — confirm dialog → POST `/api/session/:token/submit` → redirect to results

### Phase 2 — Coding Round
- [ ] Monaco Editor integration — syntax highlighting, autocomplete, language selector
- [ ] Language selector — dropdown with supported Judge0 languages
- [ ] Run code button — POST to `/api/execute`, show stdout/stderr output panel
- [ ] Test case runner — show pass/fail per test case (public test cases only)
- [ ] Hidden test cases — evaluated server-side on submit, not shown to candidate
- [ ] Coding result storage — save to `assessment_code_results` table

### Phase 3 — Admin Live Monitoring Dashboard (`/monitor`)
- [ ] Auth gate — only admins can access (check session/token)
- [ ] Active sessions list — all candidates currently in exam
- [ ] Per-candidate card — name, job, current round, time remaining, violation count
- [ ] Real-time violation feed — Socket.io `violation_logged` events streamed live
- [ ] Snapshot viewer — latest webcam snapshot per candidate, auto-refreshing
- [ ] Terminate session button — emit `session_terminated` event to candidate
- [ ] Violation history — expandable per candidate

### Phase 4 — Auto Grading + Results
- [ ] MCQ auto-grade — compare selected answer vs `correct_answer` in DB
- [ ] Coding auto-grade — run code against hidden test cases via Judge0, calculate score
- [ ] Score calculation — (correct answers / total marks) × 100
- [ ] Pass/fail threshold — configurable per assessment
- [ ] Results page `/results/[token]` — score, pass/fail, round breakdown
- [ ] Write results to `assessment_sessions.total_score` + `passed`
- [ ] EmPortal reads results — visible in Candidate Profile → Assessment tab

### Phase 5 — Multi-Round Support
- [ ] Round navigation — Aptitude → Coding → HR in sequence
- [ ] Per-round timer — each round has its own countdown
- [ ] Round completion gate — must complete current round before moving to next
- [ ] Round config — stored as JSON in `assessment_rounds` table

---

## Integration with EmPortal

### How EmPortal creates an assessment session

EmPortal (main repo) generates a token and inserts into `assessment_sessions`:

```sql
INSERT INTO assessment_sessions (
  token, candidate_id, tenant_id, job_id, assessment_id,
  status, rounds_config, expires_at
) VALUES (
  'unique_token_here',
  42,       -- candidate.id
  1,        -- tenant_id
  15,       -- job_requisitions.id
  3,        -- assessment template id
  'pending',
  '[{"type":"aptitude","title":"Aptitude Round","durationMinutes":30},{"type":"coding","title":"Coding Round","durationMinutes":45}]',
  DATE_ADD(NOW(), INTERVAL 3 DAY)
);
```

### How EmPortal sends the link
```
https://assessment.yourdomain.com/exam/unique_token_here
```

### How EmPortal reads results
```sql
SELECT total_score, passed, submitted_at
FROM assessment_sessions
WHERE candidate_id = 42
ORDER BY created_at DESC
LIMIT 1;
```

---

## Infrastructure

### Docker services

| Service | Port | Purpose |
|---|---|---|
| `valkey` | 6379 | Queue broker + session state |
| `judge0-server` | 2358 | Code execution API |
| `judge0-workers` | — | Background code execution workers |
| `judge0-db` | — | Judge0's internal PostgreSQL (do not connect to this) |
| `judge0-redis` | — | Judge0's internal Redis (do not connect to this) |
| `minio` | 9000, 9001 | Object storage (snapshots + recordings) |

### Useful commands
```bash
# Start all services
docker-compose up -d

# Stop all services
docker-compose down

# View Judge0 logs
docker logs assessment_judge0

# View Valkey logs
docker logs assessment_valkey

# Access MinIO console
# Open http://localhost:9001
# Login: minioadmin / minioadmin123
```

### Production deployment notes
- Run `web` on port 443 behind Nginx with SSL
- Run `server` on internal network, proxy via Nginx
- Use environment-specific `.env` files
- Set `JUDGE0_URL` to internal Docker network address
- Enable MinIO bucket policy for public read on snapshot URLs

---

## Notes for Developers

- **Do not use PostgreSQL directly.** It is only for Judge0's internal use.
- **Shared MySQL DB** — this repo and EmPortal both connect to the same MySQL database. Be careful with schema changes.
- **face-api.js models** must be loaded from `/public/models/` in the Next.js app. Download models from the [face-api.js GitHub releases](https://github.com/justadudewhohacks/face-api.js/tree/master/weights).
- **Socket.io room naming:** candidate rooms are `session:{token}`, admin monitor room is `monitor:all`.
- **Judge0 status IDs:** `1` = In Queue, `2` = Processing, `3` = Accepted, `4` = Wrong Answer, `5` = TLE, `6` = CE (Compile Error).
- **Snapshot interval:** capture every 30 seconds during active exam.
- **Valkey** is a drop-in replacement for Redis. All `ioredis` code works without any changes.
