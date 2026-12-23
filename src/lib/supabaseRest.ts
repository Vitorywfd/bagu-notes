import { supabase } from "./supabase";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;

function getDirectUrl(path: string) {
  if (!supabaseUrl) {
    throw new Error("Missing VITE_SUPABASE_URL");
  }

  return `${supabaseUrl.replace(/\/$/, "")}${path}`;
}

function getProxyUrl(path: string) {
  return `/api/supabase?path=${encodeURIComponent(path)}`;
}

async function getAccessToken() {
  if (!supabase) {
    throw new Error("Supabase 环境变量未配置");
  }

  const { data, error } = await supabase.auth.getSession();

  if (error) {
    throw error;
  }

  if (!data.session?.access_token) {
    throw new Error("登录状态已失效，请重新登录。");
  }

  return data.session.access_token;
}

async function parseResponse(response: Response) {
  const text = await response.text();
  let data: unknown = null;

  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    if (response.status === 521 || text.includes("Error code 521") || text.includes("Web server is down")) {
      throw new Error("Supabase 项目仍在恢复或暂时不可用。请等待几分钟后再试。");
    }

    throw new Error("Supabase 返回了非 JSON 响应，请稍后重试。");
  }

  if (!response.ok) {
    throw data || new Error(`HTTP ${response.status}`);
  }

  return data;
}

async function shouldRetryDirect(response: Response) {
  if (response.status !== 502 || !supabaseUrl) return false;
  const text = await response.clone().text().catch(() => "");
  return text.toLowerCase().includes("fetch failed");
}

export async function supabaseRest<T>(
  path: string,
  init: RequestInit = {},
  options: { useProxy?: boolean } = {},
): Promise<T> {
  const token = await getAccessToken();
  const useProxy = options.useProxy ?? Boolean(import.meta.env.PROD);
  const requestInit: RequestInit = {
    ...init,
    headers: {
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY as string,
      Authorization: `Bearer ${token}`,
      ...init.headers,
    },
  };

  let response = await fetch(useProxy ? getProxyUrl(path) : getDirectUrl(path), requestInit);

  if (useProxy && (await shouldRetryDirect(response))) {
    response = await fetch(getDirectUrl(path), requestInit);
  }

  return parseResponse(response) as Promise<T>;
}
