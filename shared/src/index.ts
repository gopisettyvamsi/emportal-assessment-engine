// ── Session ───────────────────────────────────────────────────────────────────

export type RoundType = 'aptitude' | 'coding' | 'hr'

export type SessionStatus = 'pending' | 'active' | 'submitted' | 'expired' | 'terminated'

export interface AssessmentSession {
  token: string
  candidateId: number
  candidateName: string
  jobTitle: string
  rounds: Round[]
  status: SessionStatus
  expiresAt: string
  startedAt?: string
  submittedAt?: string
}

// ── Round ─────────────────────────────────────────────────────────────────────

export interface Round {
  id: number
  type: RoundType
  title: string
  durationMinutes: number
  questions: Question[]
}

// ── Question ──────────────────────────────────────────────────────────────────

export type QuestionType = 'mcq' | 'true_false' | 'coding'

export interface Question {
  id: number
  type: QuestionType
  text: string
  marks: number
  options?: string[]        // MCQ options
  correctAnswer?: string    // MCQ / true_false
  starterCode?: string      // coding
  testCases?: TestCase[]    // coding
  languageId?: number       // Judge0 language id
}

export interface TestCase {
  id: number
  input: string
  expectedOutput: string
  isHidden: boolean
}

// ── Answer ────────────────────────────────────────────────────────────────────

export interface Answer {
  questionId: number
  answer: string            // selected option / code
  languageId?: number       // for coding questions
}

// ── Proctoring ────────────────────────────────────────────────────────────────

export type ViolationType =
  | 'tab_switch'
  | 'fullscreen_exit'
  | 'no_face'
  | 'multiple_faces'
  | 'copy_paste'
  | 'right_click'

export interface Violation {
  token: string
  type: ViolationType
  timestamp: string
  snapshotUrl?: string
}

// ── Socket events ─────────────────────────────────────────────────────────────

export interface ServerToClientEvents {
  session_started:   (data: { token: string }) => void
  violation_logged:  (data: Violation) => void
  session_terminated:(data: { token: string; reason: string }) => void
}

export interface ClientToServerEvents {
  join_session:   (token: string) => void
  log_violation:  (data: Violation) => void
  join_monitor:   (adminId: string) => void
}
