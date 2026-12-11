// Turns a tool call into who handles it and the words shown for it.
// Pure: no Claude Code calls, easy to test.

import type { Role } from '../types'

/** Who walks in for a tool: an office worker, or the Manager (Claude) itself. */
export type Who = Role | 'manager'

const ARCHIVE = new Set(['Read', 'Grep', 'Glob', 'LSP', 'NotebookRead'])
const TYPE = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit'])
const IT = new Set(['Bash', 'PowerShell', 'BashOutput', 'KillShell', 'KillBash', 'Monitor', 'TaskOutput', 'TaskStop', 'EnterWorktree', 'ExitWorktree'])
/** The web: the Researcher at the first front desk. */
const RESEARCH = new Set(['WebSearch', 'WebFetch'])
/** The to-do list, tasks, schedules, and briefing a new agent: the Planner. */
const PLAN = new Set(['Agent', 'Task', 'TodoWrite', 'TaskCreate', 'TaskUpdate', 'TaskList', 'TaskGet', 'ScheduleWakeup', 'CronCreate', 'CronDelete', 'CronList'])
/** Looking up skills and tools: the Librarian. */
const LIBRARY = new Set(['Skill', 'ToolSearch'])
// Asking you and plan mode: the Manager does these at the desk.
const MANAGER = new Set(['AskUserQuestion', 'EnterPlanMode', 'ExitPlanMode', 'Sleep'])
/** Every named tool set, for the tests (no tool in two). */
export const TOOL_SETS: Readonly<Record<string, ReadonlySet<string>>> = { ARCHIVE, TYPE, IT, RESEARCH, PLAN, LIBRARY, MANAGER }

/** Everything else goes outside: notes to agents (SendMessage, ListAgents, ReadNotifications), MCP, unknown tools: the Courier. */
export const whoFor = (tool: string): Who =>
  ARCHIVE.has(tool) ? 'archivist' : TYPE.has(tool) ? 'typist' : IT.has(tool) ? 'it' : RESEARCH.has(tool) ? 'researcher'
    : PLAN.has(tool) ? 'planner' : LIBRARY.has(tool) ? 'librarian' : MANAGER.has(tool) ? 'manager' : 'courier'

/**
 * Bash is shared out (approved round 6, "Share the IT girl's pile": she had half of all jobs): commands that only look
 * at files go to the Archivist, git to the Courier (who ships it), the rest stays with IT.
 */
const LOOK_CMDS = new Set(['cat', 'ls', 'grep', 'rg', 'find', 'head', 'tail', 'wc', 'sed', 'awk', 'tree', 'du', 'stat', 'file', 'diff', 'jq', 'less', 'cut', 'sort', 'pwd', 'which'])
const SHIP_CMDS = new Set(['git', 'gh'])
/** Who runs a shell command: by its first word, past any `cd …&&` and `rtk`. */
export function bashWho(command: string): Role {
  const words = command.replace(/^(\s*cd\s+[^&;]+(&&|;)\s*)+/, '').trim().split(/\s+/)
  const w = words[0] === 'rtk' ? (words[1] ?? '') : (words[0] ?? '')
  return LOOK_CMDS.has(w) ? 'archivist' : SHIP_CMDS.has(w) ? 'courier' : 'it'
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

/** Text cut to `n` characters, an ellipsis at the end when cut. */
export const fit = (s: string, n: number): string => {
  const a = Array.from(s)
  return a.length <= n ? s : a.slice(0, Math.max(0, n - 1)).join('') + '…'
}

export const oneLine = (s: string): string => s.replace(/\s+/g, ' ').trim()

/** Accents off ("báo-cáo" → "bao-cao"), so a word keeps its letters where only ASCII is drawn. */
export const plain = (s: string): string =>
  // (Nearly every word drawn is ASCII already: signs, names, commands.)
  /^[\x00-\x7f]*$/.test(s) ? s : s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D')

export const basename = (p: string): string => p.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || p

/** A path relative to the project, or with the home folder as ~. */
export const shortPath = (p: string, cwd?: string): string => {
  if (cwd && p.startsWith(cwd + '/')) return p.slice(cwd.length + 1)
  return p.replace(/^\/(?:Users|home)\/[^/]+/, '~')
}

/** Hides what looks like a password, token or key in a command or URL. */
export const mask = (s: string): string =>
  s
    .replace(/(https?:\/\/)[^\s/:@]+:[^\s/@]+@/gi, '$1…@')
    .replace(/\b(Bearer|Basic|token)\s+[A-Za-z0-9._~+/=-]{8,}/gi, '$1 …')
    .replace(/(--?[\w-]*(?:token|secret|password|passwd|apikey|api-key|api_key)[\w-]*[= ])("[^"]*"|'[^']*'|\S+)/gi, '$1…')
    .replace(/\b([A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_?KEY|ACCESS_KEY|PRIVATE_KEY)[A-Z0-9_]*)=("[^"]*"|'[^']*'|\S+)/g, '$1=…')
    .replace(/\b(?:sk|pk|rk|ghp|gho|ghs|ghu|github_pat|xox[abprs]|AKIA)[-_A-Za-z0-9]{12,}/g, '…')
    .replace(/[A-Za-z0-9+/_-]{40,}={0,2}/g, '…')

const host = (url: string): string => {
  const m = /^[a-z]+:\/\/([^/?#]+)/i.exec(url)
  return (m?.[1] ?? url).replace(/^[^@]*@/, '').replace(/^www\./, '')
}

/** An MCP server's short name: "claude-in-chrome" → "chrome", "claude_ai_Claude_Docs" → "Claude_Docs". */
const serverName = (server: string): string => server.replace(/^(?:claude[-_]in[-_]|claude[-_]ai[-_]|plugin[-_][^_]+[-_]+)/i, '') || server

/** `brief`: the worker is busy only a moment though the call runs on (briefing a new agent). */
export type Label = { who: Who; short: string; full: string; brief?: true }

/** Who handles a tool call, a few characters for the bubble, and the whole action for the list. */
export function describe(tool: string, input: Record<string, unknown>, cwd?: string): Label {
  const who = whoFor(tool)
  const path = str(input.file_path) || str(input.notebook_path) || str(input.filePath) || str(input.path)
  switch (tool) {
    case 'Read':
      return { who, short: basename(path), full: 'Read ' + shortPath(path, cwd) }
    case 'Edit':
    case 'MultiEdit':
      return { who, short: basename(path), full: 'Edit ' + shortPath(path, cwd) }
    case 'Write':
      return { who, short: basename(path), full: 'Write ' + shortPath(path, cwd) }
    case 'NotebookEdit':
      return { who, short: basename(path), full: 'Edit notebook ' + shortPath(path, cwd) }
    case 'Grep': {
      const p = oneLine(str(input.pattern))
      return { who, short: p, full: 'Search "' + p + '"' + (str(input.path) ? ' in ' + shortPath(str(input.path), cwd) : '') }
    }
    case 'Glob': {
      const p = oneLine(str(input.pattern))
      return { who, short: p, full: 'Find files ' + p }
    }
    case 'LSP': {
      const op = str(input.operation) || 'lookup'
      return { who, short: path ? basename(path) : op, full: 'Code lookup (' + op + ')' + (path ? ' in ' + shortPath(path, cwd) : '') }
    }
    case 'Bash':
    case 'PowerShell': {
      const c = oneLine(mask(str(input.command)))
      const bg = input.run_in_background === true
      // (Background commands stay with IT: they live on the server rack.)
      const by = tool === 'Bash' && !bg ? bashWho(c) : who
      return { who: by, short: c.split(' ').slice(0, 2).join(' '), full: '$ ' + c + (bg ? ' (in background)' : '') }
    }
    case 'BashOutput':
    case 'TaskOutput':
      return { who, short: 'output', full: 'Checking a background command' }
    case 'KillShell':
    case 'KillBash':
    case 'TaskStop':
      return { who, short: 'stop', full: 'Stopping a background command' }
    case 'Monitor':
      return { who, short: 'watching', full: 'Watching ' + (oneLine(str(input.description)) || 'a process') }
    case 'WebSearch': {
      const q = oneLine(str(input.query))
      return { who, short: q, full: 'Web search: ' + q }
    }
    case 'WebFetch': {
      const url = mask(str(input.url))
      return { who, short: host(url), full: 'Fetch ' + url }
    }
    case 'TodoWrite':
      return { who, short: 'to-dos', full: 'Update the to-do list' }
    case 'TaskCreate':
    case 'TaskUpdate':
    case 'TaskList':
    case 'TaskGet': {
      const s = oneLine(str(input.subject) || str(input.title))
      return { who, short: 'tasks', full: (tool === 'TaskCreate' ? 'New task' : tool === 'TaskUpdate' ? 'Update a task' : 'Check the tasks') + (s ? ': ' + s : '') }
    }
    case 'ScheduleWakeup':
    case 'CronCreate':
    case 'CronDelete':
    case 'CronList':
      return { who, short: 'schedule', full: tool === 'CronList' ? 'Check the schedule' : tool === 'CronDelete' ? 'Cancel a check-in' : 'Schedule a check-in' }
    case 'Agent':
    case 'Task': {
      const d = oneLine(str(input.description))
      return { who, short: 'new agent', full: 'Brief a new agent' + (d ? ': ' + d : ''), brief: true }
    }
    case 'SendMessage': {
      const to = oneLine(str(input.to) || str(input.recipient))
      return { who, short: to && to.length <= 7 ? 'to ' + to : 'note', full: 'Note to ' + (to || 'an agent') }
    }
    case 'ListAgents':
      return { who, short: 'roll call', full: 'Check who is around' }
    case 'ReadNotifications':
      return { who, short: 'mail', full: 'Bring in the mail (notifications)' }
    case 'EnterWorktree': {
      const n = oneLine(str(input.name) || str(input.branch))
      return { who, short: 'worktree', full: 'Set up a worktree' + (n ? ': ' + n : '') }
    }
    case 'ExitWorktree':
      return { who, short: 'worktree', full: 'Leave the worktree' }
    case 'Skill': {
      const name = oneLine(str(input.skill))
      return { who, short: basename(name) || 'skill', full: 'Look up skill ' + (name || '?') }
    }
    case 'ToolSearch': {
      const q = oneLine(str(input.query)).replace(/^select:/, '')
      return { who, short: 'tools', full: 'Look up tools: ' + q }
    }
  }
  if (tool.startsWith('mcp__')) {
    const [, server = '', name = ''] = tool.split('__')
    const s = serverName(server)
    return { who, short: s, full: s + ': ' + name.replace(/_/g, ' ') }
  }
  return { who, short: tool, full: tool }
}

/** The question an AskUserQuestion call asks, for the Manager's line. */
export function questionOf(input: Record<string, unknown>): string {
  const qs = Array.isArray(input.questions) ? input.questions : []
  const first = qs[0] as { question?: unknown } | undefined
  const q = oneLine(str(first?.question))
  return q ? 'Asks you: ' + q : 'Has a question for you'
}

/** A duration as "2m 14s" or "8s". */
export const fmtDuration = (ms: number): string => {
  const s = Math.max(0, Math.round(ms / 1000))
  return s >= 60 ? Math.floor(s / 60) + 'm ' + (s % 60) + 's' : s + 's'
}
