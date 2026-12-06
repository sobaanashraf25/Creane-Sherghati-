const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined) || '';
const API_BASE = RAW_API_BASE.trim().replace(/\/+$/, '');

export function buildApiUrl(path: string): string {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${API_BASE}${cleanPath}`;
}

export interface AbsenteeWebhookRequest {
  schoolCode: string;
  schoolName: string;
  date: string;
  webhookUrl: string;
  absentees: Array<{
    rollNo: string;
    studentName: string;
    classSection: string;
    parentWhatsApp: string;
  }>;
}

export interface AbsenteeWebhookResponse {
  ok?: boolean;
  mode?: string;
  dispatchedCount?: number;
  message?: string;
  error?: string;
}

export async function triggerAbsenteeWebhook(
  payload: AbsenteeWebhookRequest
): Promise<AbsenteeWebhookResponse> {
  const res = await fetch(buildApiUrl('/api/whatsapp/absentee-alert'), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-Requested-With': 'CreaneSchool',
    },
    body: JSON.stringify(payload),
  });
  const data = (await res.json().catch(() => ({}))) as AbsenteeWebhookResponse;
  if (!res.ok) {
    throw new Error(data.error || `Webhook request failed (${res.status}).`);
  }
  return data;
}
