"use client";

import React, { useEffect, useRef, useState } from "react";
import { AlertCircle, Bot, CheckCircle2, Loader2, Send } from "lucide-react";
import type { ChatMessage } from "@/types/trading";

interface AiChatPanelProps {
  messages: ChatMessage[];
  loading: boolean;
  error: string | null;
  selectedTicker?: string;
  onSendMessage: (message: string) => Promise<void>;
}

export const AiChatPanel = React.memo(function AiChatPanel({
  messages,
  loading,
  error,
  selectedTicker = "AAPL",
  onSendMessage,
}: AiChatPanelProps) {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement | null>(null);

  const quickPrompts = [
    "Analyze portfolio risk",
    `Buy 2 shares of ${selectedTicker}`,
    `Should I hold or trim ${selectedTicker}?`,
    "Add PYPL to watchlist",
  ];

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || loading) return;
    setInput("");
    await onSendMessage(text);
  }

  return (
    <aside
      data-testid="ai-chat-panel"
      className="terminal-panel flex h-full flex-col overflow-hidden"
    >
      <div className="terminal-header flex items-center justify-between px-3 py-2">
        <div className="flex items-center gap-2">
          <Bot className="h-4 w-4 text-[#209dd7]" />
          <h2 className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#e6edf3]">
            AI Desk Copilot
          </h2>
        </div>
        <span className="rounded border border-[#753991]/60 bg-[#753991]/20 px-1.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#d2a8ff]">
          Auto-Exec
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5 border-b border-[#1f293b] px-3 py-2">
        {quickPrompts.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={loading}
            onClick={() => void onSendMessage(prompt)}
            className="rounded border border-[#1f293b] bg-[#090d14] px-2 py-0.5 text-[11px] text-[#8b949e] transition-colors hover:border-[#209dd7] hover:text-[#e6edf3] disabled:opacity-40"
          >
            {prompt}
          </button>
        ))}
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
        {messages.length === 0 && !loading && (
          <div className="rounded border border-dashed border-[#1f293b] p-3 text-xs leading-relaxed text-[#8b949e]">
            Ask FinAlly AI to analyze concentration risk, review P&amp;L, update your
            watchlist, or execute market orders in natural language.
          </div>
        )}

        {messages.map((msg) => {
          const isUser = msg.role === "user";
          const trades = msg.actions?.trades ?? [];
          const watchChanges = msg.actions?.watchlist_changes ?? [];

          return (
            <div
              key={msg.id}
              data-testid={`chat-message-${msg.role}`}
              className={`flex flex-col ${isUser ? "items-end" : "items-start"}`}
            >
              <div
                className={`max-w-[92%] rounded border px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap ${
                  isUser
                    ? "border-[#209dd7]/35 bg-[#209dd7]/15 text-[#e6edf3]"
                    : "border-[#1f293b] bg-[#141c2b] text-[#e6edf3]"
                }`}
              >
                {msg.content}

                {(trades.length > 0 || watchChanges.length > 0) && (
                  <div className="mt-2 space-y-1 border-t border-[#1f293b] pt-2">
                    {trades.map((tr, idx) => (
                      <div
                        key={`tr-${idx}`}
                        data-testid={`chat-action-trade-${tr.ticker}`}
                        className={`flex items-center gap-1.5 rounded px-2 py-1 font-mono text-[11px] ${
                          tr.status === "executed"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-red-500/15 text-red-300"
                        }`}
                      >
                        {tr.status === "executed" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        ) : (
                          <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                        )}
                        <span>
                          {tr.status === "executed"
                            ? `${tr.side.toUpperCase()} ${tr.quantity} ${tr.ticker} @ $${(tr.price ?? 0).toFixed(2)}`
                            : `${tr.side.toUpperCase()} ${tr.quantity} ${tr.ticker}: ${tr.error ?? "failed"}`}
                        </span>
                      </div>
                    ))}

                    {watchChanges.map((wc, idx) => (
                      <div
                        key={`wc-${idx}`}
                        data-testid={`chat-action-watch-${wc.ticker}`}
                        className="flex items-center gap-1.5 rounded bg-[#209dd7]/15 px-2 py-1 font-mono text-[11px] text-[#79c0ff]"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          WATCHLIST {wc.action.toUpperCase()} {wc.ticker} ({wc.status})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {loading && (
          <div
            data-testid="chat-loading"
            className="flex items-center gap-2 rounded border border-[#1f293b] bg-[#141c2b] px-3 py-2 text-xs text-[#8b949e]"
          >
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#209dd7]" />
            <span>Executing analysis...</span>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300"
          >
            {error}
          </div>
        )}

        <div ref={endRef} />
      </div>

      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="border-t border-[#1f293b] p-2.5"
      >
        <div className="flex gap-1.5">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask about ${selectedTicker} or place a trade...`}
            aria-label="Chat message input"
            data-testid="chat-input"
            disabled={loading}
            className="w-full rounded border border-[#1f293b] bg-[#090d14] px-2.5 py-1.5 text-xs text-[#e6edf3] placeholder-[#6e7681] focus:border-[#209dd7] focus:outline-none disabled:opacity-50"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            data-testid="chat-send-btn"
            aria-label="Send message"
            className="flex items-center justify-center rounded bg-[#753991] px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#8944aa] disabled:opacity-40"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </aside>
  );
});
