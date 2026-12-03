const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || '/api';

class ApiClient {
  private inFlightMutations = new Map<string, Promise<unknown>>();

  private getToken(): string | null {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('auth_token');
    }
    return null;
  }

  private assertOnlineIfMutation(method: string): void {
    if (method !== 'GET' && typeof navigator !== 'undefined' && !navigator.onLine) {
      const error = new Error('You are currently offline. An active internet connection is required for this action.') as Error & { status?: number };
      error.status = 0;
      throw error;
    }
  }

  private getMutationKey(method: string, endpoint: string, body: unknown): string | null {
    const normalizedMethod = method.toUpperCase();
    if (normalizedMethod === 'GET' || normalizedMethod === 'HEAD') return null;

    if (typeof FormData !== 'undefined' && body instanceof FormData) {
      const parts: string[] = [];
      body.forEach((value, key) => {
        if (typeof File !== 'undefined' && value instanceof File) {
          parts.push(`${key}=File(${value.name}:${value.size}:${value.lastModified})`);
        } else {
          parts.push(`${key}=${String(value)}`);
        }
      });
      return `${normalizedMethod}:${endpoint}:form:${parts.join('&')}`;
    }

    try {
      const serialized = typeof body === 'string' ? body : JSON.stringify(body ?? '');
      return `${normalizedMethod}:${endpoint}:${serialized}`;
    } catch {
      return null;
    }
  }

  private async handleResponse<T>(response: Response): Promise<T> {
    if (response.status === 401) {
      if (typeof window !== 'undefined' && !window.location.pathname.includes('/login')) {
        localStorage.removeItem('auth_token');
        localStorage.removeItem('auth_user');
        localStorage.removeItem('auth_tenant');
        window.location.href = '/login';
      }
    }

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      const errorMessage = data?.message || (data?.errors ? Object.values(data.errors).flat().join(', ') : 'Request failed');
      const error = new Error(errorMessage) as Error & { status?: number; data?: unknown };
      error.status = response.status;
      error.data = data;
      throw error;
    }

    return data as T;
  }

  private async executeWithDedup<T>(
    dedupKey: string | null,
    executor: () => Promise<T>
  ): Promise<T> {
    if (dedupKey && this.inFlightMutations.has(dedupKey)) {
      return this.inFlightMutations.get(dedupKey) as Promise<T>;
    }

    const promise = executor().finally(() => {
      if (dedupKey) {
        this.inFlightMutations.delete(dedupKey);
      }
    });

    if (dedupKey) {
      this.inFlightMutations.set(dedupKey, promise);
    }

    return promise;
  }

  public async request<T = any>(endpoint: string, options: RequestInit = {}): Promise<T> {
    const method = (options.method || 'GET').toUpperCase();
    this.assertOnlineIfMutation(method);

    const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const token = this.getToken();

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      ...(options.headers as Record<string, string> || {}),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const dedupKey = this.getMutationKey(method, endpoint, options.body);
    return this.executeWithDedup<T>(dedupKey, async () => {
      const response = await fetch(url, {
        ...options,
        method,
        cache: 'no-store',
        headers,
      });
      return this.handleResponse<T>(response);
    });
  }

  public get<T = any>(endpoint: string, options?: RequestInit): Promise<T> {
    return this.request<T>(endpoint, { ...options, method: 'GET' });
  }

  public post<T = any>(endpoint: string, body?: any, options?: RequestInit): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'POST',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  public put<T = any>(endpoint: string, body?: any, options?: RequestInit): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'PUT',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  public delete<T = any>(endpoint: string, body?: any, options?: RequestInit): Promise<T> {
    return this.request<T>(endpoint, {
      ...options,
      method: 'DELETE',
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  public async postFormData<T = any>(endpoint: string, formData: FormData, options?: RequestInit): Promise<T> {
    this.assertOnlineIfMutation('POST');

    const url = `${API_BASE_URL}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`;
    const token = this.getToken();

    const headers: Record<string, string> = {
      'Accept': 'application/json',
      ...(options?.headers as Record<string, string> || {}),
    };

    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    const dedupKey = this.getMutationKey('POST', endpoint, formData);
    return this.executeWithDedup<T>(dedupKey, async () => {
      const response = await fetch(url, {
        ...options,
        method: 'POST',
        cache: 'no-store',
        headers,
        body: formData,
      });
      return this.handleResponse<T>(response);
    });
  }
}

export const api = new ApiClient();