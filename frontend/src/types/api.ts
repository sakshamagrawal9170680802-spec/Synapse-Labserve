export type AccountType = 'operator' | 'chief';

export interface OperatorProfile {
  operator_id: string;
  name: string;
  clearance_level: number;
}

export interface ChiefProfile {
  chief_id: number;
  username: string;
}

export type AuthSession =
  | {
      access_token: string;
      token_type: string;
      account_type: 'operator';
      operator: OperatorProfile;
    }
  | {
      access_token: string;
      token_type: string;
      account_type: 'chief';
      chief: ChiefProfile;
    };

export interface LoginPayload {
  account_type: AccountType;
  username: string;
  password: string;
}

export interface HealthResponse {
  status: string;
  application: string;
  database: string;
}

export interface ChatResponse {
  thread_id: string;
  response: string | null;
  pending_order_id: number | null;
  approval_pending: boolean;
}

export interface PendingApproval {
  order_id: number;
  item_id: string;
  item_name: string;
  operator_id: string;
  operator_name: string;
  quantity: number;
  total_cost: string;
  status: string;
  created_at: string;
}

export interface ApprovalsListResponse {
  approvals: PendingApproval[];
}

export interface DecisionPayload {
  status: string;
  order_id: number;
  approved_by?: number;
  rejected_by?: number;
  item_id?: string;
  quantity?: number;
  total_cost?: string;
  rejection_reason?: string;
  message: string;
  thread_id?: string;
}

export interface WorkflowResumePayload {
  status: string;
  order_id?: number;
  decision?: string;
  resumed_at?: string;
  message?: string;
}

export interface ApprovalActionResponse {
  status: string;
  decision: DecisionPayload;
  workflow: WorkflowResumePayload;
}

export interface ChatTurn {
  id: string;
  role: 'operator' | 'agent' | 'error';
  content: string;
  timestamp: string;
  thread_id?: string;
  pending_order_id?: number | null;
  approval_pending?: boolean;
}
