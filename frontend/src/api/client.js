const TOKEN_KEY = 'expense_tracker_token';
const EMAIL_KEY = 'expense_tracker_email';

let onUnauthorizedCallback = null;

export function setUnauthorizedHandler(handler) {
  onUnauthorizedCallback = handler;
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredEmail() {
  return localStorage.getItem(EMAIL_KEY) || '';
}

export function saveAuth(token, email) {
  localStorage.setItem(TOKEN_KEY, token);
  if (email) {
    localStorage.setItem(EMAIL_KEY, email);
  }
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EMAIL_KEY);
}

export class ApiError extends Error {
  constructor(message, status, fieldErrors = null, code = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
    this.code = code;
  }
}

export async function apiRequest(path, options = {}) {
  const { method = 'GET', body, auth = true } = options;
  const headers = {};

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (auth) {
    const token = getToken();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }
  }

  const response = await fetch(path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  if (response.status === 401 && auth) {
    clearAuth();
    if (onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
  }

  if (response.status === 204) {
    return null;
  }

  let data = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message = data?.message || `Request failed (${response.status}).`;
    throw new ApiError(message, response.status, data?.fieldErrors || null, data?.code || null);
  }

  return data;
}

export function registerUser(email, password) {
  return apiRequest('/api/auth/register', {
    method: 'POST',
    body: { email, password },
    auth: false,
  });
}

export function loginUser(email, password) {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    auth: false,
  });
}

export function fetchExpenses(category) {
  const query = category && category !== 'ALL'
    ? `?category=${encodeURIComponent(category)}`
    : '';
  return apiRequest(`/api/expenses${query}`);
}

export function createExpense(expense) {
  return apiRequest('/api/expenses', {
    method: 'POST',
    body: expense,
  });
}

export function updateExpense(id, expense) {
  return apiRequest(`/api/expenses/${id}`, {
    method: 'PUT',
    body: expense,
  });
}

export function deleteExpense(id) {
  return apiRequest(`/api/expenses/${id}`, {
    method: 'DELETE',
  });
}
