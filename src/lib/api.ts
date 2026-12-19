import type {
  AuthStatusResponse,
  AuthUser,
  FuelRecord,
  OcrReading,
  RecordsSummary,
  UserRole,
} from '../types.ts';

let authToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

const API_BASE = ((import.meta.env.VITE_AI_API_URL as string | undefined) || '')
  .trim()
  .replace(/\/+$/, '');

function resolveApiUrl(url: string): string {
  if (!API_BASE) return url;
  return `${API_BASE}${url.startsWith('/') ? url : `/${url}`}`;
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers);
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }

  const response = await fetch(resolveApiUrl(url), { ...options, headers });
  const contentType = response.headers.get('content-type') || '';

  if (!response.ok) {
    let message = `Erro ${response.status}`;
    if (contentType.includes('application/json')) {
      const data = (await response.json()) as { error?: string };
      if (data?.error) message = data.error;
    } else if (response.status === 404) {
      if (!API_BASE) {
        message =
          'Servidor da aplicação não encontrado neste endereço. Se estiver abrindo pelo GitHub Pages, lembre-se de que ele hospeda apenas arquivos estáticos — abra o link publicado do app com servidor ou configure a variável VITE_AI_API_URL apontando para o servidor.';
      } else {
        message = `Rota da API não encontrada (404) em ${API_BASE}. Verifique o endereço em VITE_AI_API_URL.`;
      }
    }
    throw new Error(message);
  }

  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return undefined as T;
}

export function fetchAuthStatus(): Promise<AuthStatusResponse> {
  return apiRequest<AuthStatusResponse>('/api/auth/status');
}

export function setupInitialPasswords(payload: {
  adminName: string;
  adminPassword: string;
}): Promise<{ token: string; user: AuthUser }> {
  return apiRequest('/api/auth/setup', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginWithPassword(payload: {
  role: UserRole;
  name: string;
  password?: string;
}): Promise<{ token: string; user: AuthUser }> {
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function changeRolePassword(payload: {
  targetRole: UserRole;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  return apiRequest('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchPlates(): Promise<{
  plates: string[];
  lastKmByPlate: Record<string, number>;
}> {
  return apiRequest('/api/plates');
}

export function addPlate(plate: string): Promise<{ plate: string; plates: string[] }> {
  return apiRequest('/api/plates', {
    method: 'POST',
    body: JSON.stringify({ plate }),
  });
}

export function deletePlate(plate: string): Promise<{ ok: boolean; plates: string[] }> {
  return apiRequest(`/api/plates/${encodeURIComponent(plate)}`, {
    method: 'DELETE',
  });
}

export function analyzePhoto(
  imageDataUrl: string,
  kind: 'odometer' | 'liters'
): Promise<{ reading: OcrReading }> {
  return apiRequest('/api/ocr', {
    method: 'POST',
    body: JSON.stringify({ image: imageDataUrl, kind }),
  });
}

export function fetchRecords(): Promise<{
  records: FuelRecord[];
  summary: RecordsSummary;
}> {
  return apiRequest('/api/records');
}

export function createRecord(payload: {
  plate: string;
  driverName: string;
  startTime: string;
  endTime: string;
  kmTyped: number;
  litersTyped: number;
  kmPhoto: string;
  litersPhoto: string;
  kmOcr: OcrReading | null;
  litersOcr: OcrReading | null;
  observation: string;
}): Promise<{ record: FuelRecord; summary: RecordsSummary }> {
  return apiRequest('/api/records', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteRecord(id: string): Promise<{
  ok: boolean;
  summary: RecordsSummary;
}> {
  return apiRequest(`/api/records/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function fetchProtectedPhotoDataUrl(
  recordId: string,
  kind: 'km' | 'liters'
): Promise<string | null> {
  const headers = new Headers();
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const response = await fetch(
    resolveApiUrl(`/api/records/${encodeURIComponent(recordId)}/photo/${kind}`),
    { headers }
  );
  if (!response.ok) return null;
  const blob = await response.blob();
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      resolve(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

export function fetchWhatsAppStatus(): Promise<{
  configured: boolean;
  provider: 'evolution' | 'zapi' | null;
}> {
  return apiRequest('/api/whatsapp/status');
}

export function sendReceiptToWhatsApp(payload: {
  recordId: string;
  imageDataUrl: string;
}): Promise<{ ok: boolean; provider: 'evolution' | 'zapi' }> {
  return apiRequest('/api/whatsapp/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

