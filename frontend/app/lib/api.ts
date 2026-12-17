export type User = {
  id: number;
  username: string;
  name: string;
  role: "employee" | "hr";
};

export type LeaveRequest = {
  id: number;
  employee: number;
  employee_name: string;
  employee_username: string;
  start_date: string;
  end_date: string;
  leave_type: string;
  reason: string;
  status: "pending" | "approved" | "rejected";
  hr_note: string;
  reviewer_name: string | null;
  reviewed_at: string | null;
  duration_days: number;
  created_at: string;
};

export type LeaveBalance = {
  total: number | null;
  used: number;
  remaining: number | null;
};

export type LeaveEntitlements = {
  year: number;
  annual: LeaveBalance;
  sick: LeaveBalance;
  personal: LeaveBalance;
  disclaimer: string;
};

const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000/api";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem("leave_access");
}

export function getUser(): User | null {
  if (typeof window === "undefined") return null;
  const value = window.localStorage.getItem("leave_user");
  return value ? JSON.parse(value) : null;
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers: {
      ...(!isFormData ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers,
    },
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const detail =
      typeof data.detail === "string"
        ? data.detail
        : data.end_date?.[0] ||
          data.start_date?.[0] ||
          data.current_password?.[0] ||
          data.new_password?.[0] ||
          data.temporary_password?.[0] ||
          data.picture?.[0] ||
          data.username?.[0] ||
          data.non_field_errors?.[0] ||
          "Something went wrong";
    throw new Error(detail);
  }
  return data as T;
}

export async function apiBlob(path: string): Promise<Blob | null> {
  const token = getToken();
  const response = await fetch(`${API_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (response.status === 204) return null;
  if (!response.ok) {
    throw new Error("Could not load profile picture");
  }
  return response.blob();
}
