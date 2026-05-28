# EmPortal Assessment Engine

IBM-style online assessment platform with proctoring, coding sandbox, and real-time monitoring.

## Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 14 + TailwindCSS |
| Code Editor | Monaco Editor |
| Face Detection | face-api.js (browser-side) |
| Real-time | Socket.io |
| Backend | Fastify + TypeScript |
| Code Execution | Judge0 (self-hosted) |
| Job Queue | BullMQ |
| Cache / Queue Broker | Valkey (Redis fork) |
| Object Storage | MinIO |
| Database | MySQL (shared with EmPortal) |
| Infrastructure | Docker |

## Getting Started

### 1. Start infrastructure
```bash
docker-compose up -d
```

### 2. Copy env file
```bash
cp .env.example .env
# Fill in DB credentials
```

### 3. Install dependencies
```bash
npm install
```

### 4. Run development
```bash
npm run dev
```

- Web (candidate exam): http://localhost:3001
- Server (API + Socket.io): http://localhost:4000
- Judge0: http://localhost:2358
- MinIO console: http://localhost:9001

## Pages

| Route | Description |
|---|---|
| `/exam/[token]` | Candidate exam page (proctored) |
| `/monitor` | Admin live monitoring dashboard |
| `/results/[token]` | Results page after submission |
