export interface TickerMeta {
  name: string;
  sector: string;
  exchange: string;
  beta: number;
}

export const TICKER_META: Record<string, TickerMeta> = {
  AAPL: { name: "Apple Inc.", sector: "Technology", exchange: "NASDAQ", beta: 1.18 },
  GOOGL: { name: "Alphabet Inc.", sector: "Communication", exchange: "NASDAQ", beta: 1.06 },
  MSFT: { name: "Microsoft Corp.", sector: "Technology", exchange: "NASDAQ", beta: 0.93 },
  AMZN: { name: "Amazon.com Inc.", sector: "Consumer Disc.", exchange: "NASDAQ", beta: 1.15 },
  TSLA: { name: "Tesla Inc.", sector: "Automotive / AI", exchange: "NASDAQ", beta: 1.85 },
  NVDA: { name: "NVIDIA Corp.", sector: "Semiconductors", exchange: "NASDAQ", beta: 1.65 },
  META: { name: "Meta Platforms", sector: "Communication", exchange: "NASDAQ", beta: 1.24 },
  JPM: { name: "JPMorgan Chase", sector: "Financials", exchange: "NYSE", beta: 0.88 },
  V: { name: "Visa Inc.", sector: "Payments", exchange: "NYSE", beta: 0.84 },
  NFLX: { name: "Netflix Inc.", sector: "Entertainment", exchange: "NASDAQ", beta: 1.32 },
  PYPL: { name: "PayPal Holdings", sector: "Payments", exchange: "NASDAQ", beta: 1.38 },
  AMD: { name: "Advanced Micro Devices", sector: "Semiconductors", exchange: "NASDAQ", beta: 1.62 },
  INTC: { name: "Intel Corp.", sector: "Semiconductors", exchange: "NASDAQ", beta: 1.12 },
  SPY: { name: "SPDR S&P 500 ETF", sector: "Index ETF", exchange: "NYSE Arca", beta: 1.0 },
  QQQ: { name: "Invesco QQQ Trust", sector: "Nasdaq-100 ETF", exchange: "NASDAQ", beta: 1.19 },
  COIN: { name: "Coinbase Global", sector: "Digital Assets", exchange: "NASDAQ", beta: 2.25 },
  UBER: { name: "Uber Technologies", sector: "Mobility", exchange: "NYSE", beta: 1.35 },
  DIS: { name: "Walt Disney Co.", sector: "Entertainment", exchange: "NYSE", beta: 1.09 },
};

export const POPULAR_SUGGESTIONS = ["AMD", "PYPL", "SPY", "QQQ", "COIN"];

export function getTickerMeta(ticker: string): TickerMeta {
  return (
    TICKER_META[ticker.toUpperCase()] ?? {
      name: `${ticker.toUpperCase()} Corp.`,
      sector: "US Equities",
      exchange: "US MKT",
      beta: 1.1,
    }
  );
}
