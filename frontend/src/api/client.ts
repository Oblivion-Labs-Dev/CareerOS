const CLOUD_BASE = '/api';
export const LOCAL_RUNNER_URL = 'http://127.0.0.1:3847';

const LOCAL_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]']);

const LOCAL_ROUTE_PREFIXES = [
  '/persona',
  '/recall',
  '/pilot',
  '/vigil',
  '/ledger',
  '/outreach',
  '/deferred',
  '/compass',
];

export type LocalRunnerState = 'local-dev' | 'connected' | 'disconnected';

let runnerState: LocalRunnerState =
  typeof window !== 'undefined' && LOCAL_HOSTNAMES.has(window.location.hostname)
    ? 'local-dev'
    : 'disconnected';

const listeners = new Set<(state: LocalRunnerState) => void>();

function notify(next: LocalRunnerState): void {
  if (runnerState === next) return;
  runnerState = next;
  listeners.forEach((cb) => cb(next));
}

export function getLocalRunnerStatus(): LocalRunnerState {
  return runnerState;
}

export function isLocalRunnerConnected(): boolean {
  return runnerState === 'connected' || runnerState === 'local-dev';
}

export function subscribeLocalRunner(cb: (state: LocalRunnerState) => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

export async function checkLocalRunner(): Promise<LocalRunnerState> {
  if (typeof window === 'undefined' || LOCAL_HOSTNAMES.has(window.location.hostname)) {
    notify('local-dev');
    return 'local-dev';
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 800);
    const res = await fetch(`${LOCAL_RUNNER_URL}/pilot/autopilot/status`, {
      method: 'GET',
      signal: controller.signal,
    });
    window.clearTimeout(timer);
    if (res.ok) {
      notify('connected');
      return 'connected';
    }
  } catch {
    // Runner not reachable on user's local PC
  }
  notify('disconnected');
  return 'disconnected';
}

if (typeof window !== 'undefined' && !LOCAL_HOSTNAMES.has(window.location.hostname)) {
  void checkLocalRunner();
  window.setInterval(() => {
    void checkLocalRunner();
  }, 15_000);
}

function resolveBase(path: string): string {
  if (runnerState === 'connected') {
    if (LOCAL_ROUTE_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`) || path.startsWith(`${prefix}?`))) {
      return LOCAL_RUNNER_URL;
    }
  }
  return CLOUD_BASE;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const base = resolveBase(path);
  const res = await fetch(`${base}${path}`, {
    headers: { 'Content-Type': 'application/json', ...init?.headers },
    ...init,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => 'Unknown error');
    throw new Error(`${res.status}: ${text}`);
  }
  const text = await res.text();
  return text ? JSON.parse(text) : (undefined as T);
}

export const api = {
  get: <T>(path: string) => request<T>(path),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined }),
  delete: <T>(path: string) => request<T>(path, { method: 'DELETE' }),
};
