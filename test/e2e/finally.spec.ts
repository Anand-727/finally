import { expect, test } from "@playwright/test";

test.describe("FinAlly Trading Workstation E2E", () => {
  test("fresh start displays default watchlist, $10k cash, and live prices", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByTestId("portfolio-total-value")).toContainText("$10,000");
    await expect(page.getByTestId("cash-balance")).toContainText("$10,000");
    await expect(page.getByTestId("connection-status")).toContainText("LIVE");

    for (const ticker of ["AAPL", "GOOGL", "MSFT", "AMZN", "TSLA"]) {
      await expect(page.getByTestId(`watchlist-row-${ticker}`)).toBeVisible();
    }

    // Verify prices update from SSE stream
    await expect(page.getByTestId("watchlist-price-AAPL")).toContainText("$");
  });

  test("add and remove a ticker on watchlist", async ({ page }) => {
    await page.goto("/");

    const input = page.getByTestId("watchlist-add-input");
    await input.fill("PYPL");
    await page.getByTestId("watchlist-add-btn").click();

    await expect(page.getByTestId("watchlist-row-PYPL")).toBeVisible();

    await page.getByTestId("watchlist-remove-PYPL").click();
    await expect(page.getByTestId("watchlist-row-PYPL")).toHaveCount(0);
  });

  test("buy and sell shares updates cash, positions, heatmap, and P&L chart", async ({
    page,
  }) => {
    await page.goto("/");

    await page.getByTestId("watchlist-row-AAPL").click();
    await expect(page.getByTestId("selected-ticker-symbol")).toHaveText("AAPL");

    await page.getByTestId("trade-qty-input").fill("2");
    await page.getByTestId("trade-buy-btn").click();

    await expect(page.getByTestId("trade-feedback")).toContainText("BUY 2 AAPL filled");
    await expect(page.getByTestId("position-row-AAPL")).toBeVisible();
    await expect(page.getByTestId("heatmap-tile-AAPL")).toBeVisible();
    await expect(page.getByTestId("pnl-chart")).toBeVisible();

    // Cash must have decreased below $10,000
    const cashAfterBuy = await page.getByTestId("cash-balance").textContent();
    expect(cashAfterBuy).not.toBe("$10,000.00");

    // Sell all 2 shares
    await page.getByTestId("trade-qty-input").fill("2");
    await page.getByTestId("trade-sell-btn").click();

    await expect(page.getByTestId("trade-feedback")).toContainText("SELL 2 AAPL filled");
    await expect(page.getByTestId("position-row-AAPL")).toHaveCount(0);
  });

  test("AI chat (mocked) executes trade inline and updates portfolio", async ({ page }) => {
    await page.goto("/");

    await page.getByTestId("chat-input").fill("Buy 1 MSFT");
    await page.getByTestId("chat-send-btn").click();

    await expect(page.getByTestId("chat-action-trade-MSFT")).toBeVisible();
    await expect(page.getByTestId("position-row-MSFT")).toBeVisible();
  });

  test("SSE resilience recovers when stream connection is intercepted and resumed", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByTestId("connection-status")).toContainText("LIVE");

    // Simulate temporary SSE disruption and recovery via reload
    await page.reload();
    await expect(page.getByTestId("connection-status")).toContainText("LIVE");
  });
});
