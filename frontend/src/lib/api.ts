import type {
  BootstrapPayload,
  ChatMessage,
  ChatResponse,
  PortfolioSnapshot,
  PortfolioState,
  WatchlistItem,
} from "@/types/trading";

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const body = (await res.json()) as { detail?: string };
      if (body?.detail) {
        detail = body.detail;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(detail);
  }
  return (await res.json()) as T;
}

export async function fetchBootstrap(): Promise<BootstrapPayload> {
  const res = await fetch("/api/bootstrap", { cache: "no-store" });
  return handleResponse<BootstrapPayload>(res);
}

export async function fetchPortfolio(): Promise<PortfolioState> {
  const res = await fetch("/api/portfolio", { cache: "no-store" });
  return handleResponse<PortfolioState>(res);
}

export async function fetchPortfolioHistory(): Promise<PortfolioSnapshot[]> {
  const res = await fetch("/api/portfolio/history", { cache: "no-store" });
  const data = await handleResponse<{ snapshots: PortfolioSnapshot[] }>(res);
  return data.snapshots;
}

export async function executeTrade(
  ticker: string,
  side: "buy" | "sell",
  quantity: number
): Promise<{
  trade: { ticker: string; side: string; quantity: number; price: number; total: number };
  portfolio: PortfolioState;
  snapshot?: PortfolioSnapshot;
}> {
  const res = await fetch("/api/portfolio/trade", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticker, side, quantity }),
  });
  return handleResponse(res);
}

export async function fetchWatchlist(): Promise<WatchlistItem[]> {
  const res = await fetch("/api/watchlist", { cache: "no-store" });
  const data = await handleResponse<{ items: WatchlistItem[] }>(res);
  return data.items;
}

export async function addWatchlistTicker(ticker: string): Promise<WatchlistItem> {
  const res = await fetch("/api/watchlist", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ticker }),
  });
  return handleResponse<WatchlistItem>(res);
}

export async function removeWatchlistTicker(ticker: string): Promise<void> {
  const res = await fetch(`/api/watchlist/${encodeURIComponent(ticker)}`, {
    method: "DELETE",
  });
  await handleResponse<{ removed: boolean; ticker: string }>(res);
}

export async function fetchChatHistory(): Promise<ChatMessage[]> {
  const res = await fetch("/api/chat", { cache: "no-store" });
  const data = await handleResponse<{ messages: ChatMessage[] }>(res);
  return data.messages;
}

export async function sendChatMessage(message: string): Promise<ChatResponse> {
  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  return handleResponse<ChatResponse>(res);
}
