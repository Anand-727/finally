export type PriceDirection = "up" | "down" | "flat";

export type ConnectionStatus = "connected" | "reconnecting" | "disconnected";

export interface PriceUpdate {
  ticker: string;
  price: number;
  previous_price: number;
  timestamp: number;
  change: number;
  change_percent: number;
  direction: PriceDirection;
}

export interface WatchlistItem {
  id: string;
  ticker: string;
  added_at: string;
  price: number | null;
  previous_price: number | null;
  change: number;
  change_percent: number;
  direction: PriceDirection;
  timestamp: number | null;
}

export interface Position {
  id: string;
  ticker: string;
  quantity: number;
  avg_cost: number;
  current_price: number;
  market_value: number;
  unrealized_pnl: number;
  unrealized_pnl_percent: number;
  weight: number;
  updated_at: string;
}

export interface TradeRecord {
  id: string;
  ticker: string;
  side: "buy" | "sell";
  quantity: number;
  price: number;
  executed_at: string;
}

export interface PortfolioState {
  cash_balance: number;
  positions_value: number;
  total_value: number;
  total_unrealized_pnl: number;
  total_unrealized_pnl_percent: number;
  positions: Position[];
  recent_trades: TradeRecord[];
}

export interface PortfolioSnapshot {
  id: string;
  total_value: number;
  recorded_at: string;
}

export interface ChatActionTrade {
  id?: string;
  ticker: string;
  side: "buy" | "sell";
  quantity: number;
  price?: number;
  total?: number;
  status: "executed" | "error";
  error?: string;
}

export interface ChatActionWatchlist {
  ticker: string;
  action: "add" | "remove";
  status: "executed" | "skipped" | "error";
  error?: string;
}

export interface ChatActions {
  trades: ChatActionTrade[];
  watchlist_changes: ChatActionWatchlist[];
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  actions: ChatActions | null;
  created_at: string;
}

export interface ChatResponse extends ChatMessage {
  portfolio: PortfolioState;
  watchlist: WatchlistItem[];
  snapshots?: PortfolioSnapshot[];
}

export interface BootstrapPayload {
  watchlist: WatchlistItem[];
  portfolio: PortfolioState;
  snapshots: PortfolioSnapshot[];
  messages: ChatMessage[];
}

export interface PricePoint {
  time: number;
  value: number;
}
