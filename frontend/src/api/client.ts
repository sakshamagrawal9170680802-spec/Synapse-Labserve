import type {
  ApprovalActionResponse,
  ApprovalsListResponse,
  AuthSession,
  ChatResponse,
  HealthResponse,
  LoginPayload,
} from '../types/api';

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') ?? '';

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.detail = detail;
  }
}

function extractErrorMessage(body: unknown, fallbackStatus: number): string {
  if (!body || typeof body !== 'object') {
    return `Request failed with status ${fallbackStatus}`;
  }

  const record = body as Record<string, unknown>;
  const detail = record.detail;

  if (typeof detail === 'string') {
    return detail;
  }

  if (Array.isArray(detail) && detail.length > 0) {
    return detail
      .map((item) => {
        if (typeof item === 'object' && item !== null && 'msg' in item) {
          return String((item as { msg: unknown }).msg);
        }
        return JSON.stringify(item);
      })
      .join('; ');
  }

  if (detail && typeof detail === 'object') {
    const detailObj = detail as Record<string, unknown>;
    if (typeof detailObj.message === 'string') {
      if (detailObj.status === 'INSUFFICIENT_BUDGET' && detailObj.remaining_budget && detailObj.required_amount) {
        return `${detailObj.message} (Required: ₹${detailObj.required_amount}, Remaining: ₹${detailObj.remaining_budget})`;
      }
      return detailObj.message;
    }
  }

  if (typeof record.message === 'string') {
    return record.message;
  }

  return `Request failed with status ${fallbackStatus}`;
}

async function requestJson<T>(
  path: string,
  options: RequestInit = {},
  token?: string,
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
  });

  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { detail: text };
    }
  }

  if (!response.ok) {
    const detail = parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>).detail : parsed;
    throw new ApiError(extractErrorMessage(parsed, response.status), response.status, detail);
  }

  return parsed as T;
}

export const labserveApi = {
  checkHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>('/api/v1/health');
  },

  login(payload: LoginPayload): Promise<AuthSession> {
    return requestJson<AuthSession>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  sendChat(token: string, message: string): Promise<ChatResponse> {
    return requestJson<ChatResponse>(
      '/api/v1/chat',
      {
        method: 'POST',
        body: JSON.stringify({ message }),
      },
      token,
    );
  },

  getPendingApprovals(token: string): Promise<ApprovalsListResponse> {
    return requestJson<ApprovalsListResponse>('/api/v1/chief/approvals', {}, token);
  },

  approveOrder(token: string, orderId: number): Promise<ApprovalActionResponse> {
    return requestJson<ApprovalActionResponse>(
      `/api/v1/chief/approvals/${orderId}/approve`,
      { method: 'POST' },
      token,
    );
  },

  rejectOrder(
    token: string,
    orderId: number,
    rejectionReason: string,
  ): Promise<ApprovalActionResponse> {
    return requestJson<ApprovalActionResponse>(
      `/api/v1/chief/approvals/${orderId}/reject`,
      {
        method: 'POST',
        body: JSON.stringify({ rejection_reason: rejectionReason }),
      },
      token,
    );
  },
};
