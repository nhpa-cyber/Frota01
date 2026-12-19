import type {
  AuthStatusResponse,
  AuthUser,
  FuelRecord,
  OcrReading,
  RecordsSummary,
  UserRole,
} from '../types.ts';
import {
  localAddPlate,
  localAnalyzePhoto,
  localChangeRolePassword,
  localCreateRecord,
  localDeletePlate,
  localDeleteRecord,
  localFetchAuthStatus,
  localFetchPlates,
  localFetchProtectedPhotoDataUrl,
  localFetchRecords,
  localFetchWhatsAppStatus,
  localLoginWithPassword,
  localSendReceiptToWhatsApp,
  localSetSessionToken,
  localSetupInitialPasswords,
} from './localBackend.ts';

let authToken: string | null = null;
let staticMode = false;

function isKnownStaticHost(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  return host.endsWith('.github.io');
}

export function setAuthToken(token: string | null): void {
  authToken = token;
  if (staticMode) {
    localSetSessionToken(token);
  }
}

export function getAuthToken(): string | null {
  return authToken;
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

  const response = await fetch(url, { ...options, headers });
  const contentType = response.headers.get('content-type') || '';

  if (!response.ok) {
    let message = `Erro ${response.status}`;
    if (contentType.includes('application/json')) {
      const data = (await response.json()) as { error?: string };
      if (data?.error) message = data.error;
    } else if (response.status === 404) {
      message = 'Servidor da aplicação não encontrado neste endereço.';
    }
    throw new Error(message);
  }

  if (contentType.includes('application/json')) {
    return (await response.json()) as T;
  }
  return undefined as T;
}

export async function fetchAuthStatus(): Promise<AuthStatusResponse> {
  if (staticMode || isKnownStaticHost()) {
    staticMode = true;
    return localFetchAuthStatus();
  }

  try {
    const response = await fetch('/api/auth/status');
    const contentType = response.headers.get('content-type') || '';

    // Automatically activate browser mode when deployed on static hosting without /api
    if (response.status === 404 || !contentType.includes('application/json')) {
      staticMode = true;
      return localFetchAuthStatus();
    }

    if (!response.ok) {
      let message = `Erro ${response.status}`;
      const data = (await response.json().catch(() => null)) as { error?: string } | null;
      if (data?.error) message = data.error;
      throw new Error(message);
    }

    staticMode = false;
    return (await response.json()) as AuthStatusResponse;
  } catch (err) {
    if (err instanceof TypeError) {
      // Network failure on static host without API
      staticMode = true;
      return localFetchAuthStatus();
    }
    throw err;
  }
}

export function setupInitialPasswords(payload: {
  adminName: string;
  adminPassword: string;
}): Promise<{ token: string; user: AuthUser }> {
  if (staticMode) return localSetupInitialPasswords(payload);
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
  if (staticMode) return localLoginWithPassword(payload);
  return apiRequest('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function changeRolePassword(payload: {
  targetRole: UserRole;
  newPassword: string;
}): Promise<{ ok: boolean }> {
  if (staticMode) return localChangeRolePassword(payload);
  return apiRequest('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function fetchPlates(): Promise<{
  plates: string[];
  lastKmByPlate: Record<string, number>;
}> {
  if (staticMode) return localFetchPlates();
  return apiRequest('/api/plates');
}

export function addPlate(plate: string): Promise<{ plate: string; plates: string[] }> {
  if (staticMode) return localAddPlate(plate);
  return apiRequest('/api/plates', {
    method: 'POST',
    body: JSON.stringify({ plate }),
  });
}

export function deletePlate(plate: string): Promise<{ ok: boolean; plates: string[] }> {
  if (staticMode) return localDeletePlate(plate);
  return apiRequest(`/api/plates/${encodeURIComponent(plate)}`, {
    method: 'DELETE',
  });
}

export function analyzePhoto(
  imageDataUrl: string,
  kind: 'odometer' | 'liters'
): Promise<{ reading: OcrReading }> {
  if (staticMode) return localAnalyzePhoto();
  return apiRequest('/api/ocr', {
    method: 'POST',
    body: JSON.stringify({ image: imageDataUrl, kind }),
  });
}

export function fetchRecords(): Promise<{
  records: FuelRecord[];
  summary: RecordsSummary;
}> {
  if (staticMode) return localFetchRecords();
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
  if (staticMode) return localCreateRecord(payload);
  return apiRequest('/api/records', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteRecord(id: string): Promise<{
  ok: boolean;
  summary: RecordsSummary;
}> {
  if (staticMode) return localDeleteRecord(id);
  return apiRequest(`/api/records/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
}

export async function fetchProtectedPhotoDataUrl(
  recordId: string,
  kind: 'km' | 'liters'
): Promise<string | null> {
  if (staticMode) return localFetchProtectedPhotoDataUrl(recordId, kind);
  const headers = new Headers();
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  const response = await fetch(
    `/api/records/${encodeURIComponent(recordId)}/photo/${kind}`,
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
  if (staticMode) return localFetchWhatsAppStatus();
  return apiRequest('/api/whatsapp/status');
}

export function sendReceiptToWhatsApp(payload: {
  recordId: string;
  imageDataUrl: string;
}): Promise<{ ok: boolean; provider: 'evolution' | 'zapi' }> {
  if (staticMode) return localSendReceiptToWhatsApp();
  return apiRequest('/api/whatsapp/send', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
