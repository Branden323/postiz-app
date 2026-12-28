// AutoEdit (fork addition, see AUTOEDIT.md): calls the AutoEdit service's
// internal API over the shared network with the service token. Used by the
// autoedit* MCP tools.
//
//   AUTOEDIT_INTERNAL_URL   e.g. http://autoedit:8000
//   AUTOEDIT_SERVICE_TOKEN  same value as POSTIZ_SERVICE_TOKEN in autoedit/.env

export const autoEditConfigured = () =>
  !!process.env.AUTOEDIT_INTERNAL_URL && !!process.env.AUTOEDIT_SERVICE_TOKEN;

export const autoEditCall = async <T = any>(
  method: 'GET' | 'POST',
  path: string,
  body?: unknown
): Promise<T> => {
  const base = process.env.AUTOEDIT_INTERNAL_URL!.replace(/\/$/, '');
  const res = await fetch(`${base}/service/api${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.AUTOEDIT_SERVICE_TOKEN}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(120_000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `The video editor answered ${res.status}`);
  }
  return data as T;
};
