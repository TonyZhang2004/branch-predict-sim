import { expect, type Page, test } from "@playwright/test";

function metric(page: Page, name: string) {
  return page.locator(`[data-stat="${name}"] dd`);
}

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

async function advance(page: Page, cycles: number) {
  const step = button(page, "Step");
  for (let i = 0; i < cycles; i++) await step.click();
}

test("Two-bit keeps the original IF lookup distinct from the latest EX update", async ({
  page,
}) => {
  await page.goto("./");
  const predictor = page.getByRole("region", { name: "Predictor" });
  await page.getByRole("combobox", { name: "Prediction" }).selectOption({ label: "Two-bit" });
  await expect(predictor).toContainText(/01.*weakly not taken/is);
  await page.getByText("Branch history", { exact: true }).click();
  const history = page.getByRole("table", { name: "Branch history" });
  const rows = history.locator("tbody tr");

  await advance(page, 4);
  await expect(metric(page, "accuracy")).toContainText("—");
  await expect(metric(page, "resolved")).toHaveText("0");
  await expect(rows).toHaveCount(0);

  await advance(page, 5);
  await expect(rows).toHaveCount(2);
  await expect(predictor.locator(".lookup")).toContainText(/IF cycle 7.*10.*weakly taken/is);
  await expect(predictor.locator(".training")).toContainText(/EX cycle 9.*10.*11/s);
  await expect(metric(page, "accuracy")).toContainText("50%");

  await advance(page, 2);
  await expect(page.locator('[data-stage="IF"]')).toContainText(/0x08 BNE.*Flushed/s);
  await expect(predictor.locator(".lookup")).toContainText(/IF cycle 9.*10.*weakly taken/is);
  await expect(predictor.locator(".training")).toContainText(
    /EX cycle 11.*11.*strongly taken.*10.*weakly taken/is,
  );
  await expect(rows).toHaveCount(3);
  await expect(rows.last().locator("th, td")).toHaveText([
    "0x08",
    "9",
    "11",
    "10",
    /Misprediction.*taken/,
    "not taken",
    "11 to 10",
    "2",
  ]);
  await expect(page.getByRole("status")).toContainText(
    "Counter trained from Strongly taken to Weakly taken",
  );
  await expect(metric(page, "misses")).toHaveText("2");
  await expect(metric(page, "lostCycles")).toHaveText("4");
  await expect(metric(page, "accuracy")).toContainText("33.3%");
  await expect(metric(page, "accuracy")).toHaveAccessibleDescription("1 of 3 correct");

  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
    const tops = await predictor
      .locator("[data-stat]")
      .evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().top));
    expect(new Set(tops).size).toBe(width < 500 ? 2 : 1);
  }

  const scroller = page.getByRole("region", { name: "Resolved branches" });
  await scroller.focus();
  await scroller.press("ArrowRight");
  await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  await scroller.evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
  });
  await expect(rows.last().getByRole("rowheader")).toBeInViewport({ ratio: 0.95 });
  await expect(rows.last().getByRole("cell").last()).toBeInViewport({ ratio: 0.95 });
  await expect(page.getByText("Cycle 11", { exact: true })).toBeVisible();

  await advance(page, 5);
  await expect(rows).toHaveCount(3);
  await expect(predictor).toContainText("Another visit to 0x08 would predict taken.");
  await button(page, "Reset").click();
  await expect(metric(page, "resolved")).toHaveText("0");
  await expect(rows).toHaveCount(0);
  await expect(predictor).toContainText(/01.*weakly not taken/is);
  await expect(predictor.locator('[aria-current="true"]')).toContainText("01");
  await expect(page.getByRole("status")).toContainText("Ready, cycle 0");
});

test("Wait counts unscored branches and BTFNT uses the backward target", async ({ page }) => {
  await page.goto("./");
  await advance(page, 5);
  await expect(metric(page, "resolved")).toHaveText("1");
  await expect(metric(page, "fetchWaits")).toHaveText("2");
  await expect(metric(page, "misses")).toContainText("—");
  await expect(metric(page, "accuracy")).toContainText("—");
  await page.getByText("Branch history", { exact: true }).click();
  await expect(page.getByRole("table", { name: "Branch history" })).toContainText(/unscored/i);

  const policy = page.getByRole("combobox", { name: "Prediction" });
  await policy.press("b");
  await expect(policy).toBeFocused();
  await expect(page.getByRole("region", { name: "Predictor" })).toContainText(
    "Backward taken, forward not taken",
  );
  await expect(metric(page, "resolved")).toHaveText("0");
  await advance(page, 5);
  await expect(metric(page, "accuracy")).toContainText("100%");
  await expect(metric(page, "lostCycles")).toHaveText("0");
});

test("4× playback preserves the one-bit exit until replay and clears learned state on policy change", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
  await page.goto("./");
  await page.clock.pauseAt(new Date("2026-01-01T12:01:00Z"));
  const policy = page.getByRole("combobox", { name: "Prediction" });
  await policy.selectOption({ label: "One-bit" });
  await button(page, "4×").click();
  await button(page, "Play").click();
  await page.clock.runFor(3750);
  const predictor = page.getByRole("region", { name: "Predictor" });
  await expect(predictor).toContainText("Another visit to 0x08 would predict not taken.");
  await expect(metric(page, "resolved")).toHaveText("3");
  await page.getByText("Branch history", { exact: true }).click();
  const rows = page.getByRole("table", { name: "Branch history" }).locator("tbody tr");
  await expect(rows).toHaveCount(3);

  await button(page, "Replay").click();
  await expect(rows).toHaveCount(0);
  await expect(metric(page, "accuracy")).toContainText("—");
  await page.clock.runFor(1000);
  await expect(metric(page, "misses")).toHaveText("1");
  await policy.selectOption({ label: "Two-bit" });
  await page.clock.runFor(500);
  await expect(page.getByText("Cycle 0", { exact: true })).toBeVisible();
  await expect(button(page, "4×")).toHaveAttribute("aria-pressed", "true");
  await expect(metric(page, "resolved")).toHaveText("0");
  await expect(rows).toHaveCount(0);
});

test("the fixed recovery comparison leaves the selected adaptive run untouched", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("combobox", { name: "Program" }).selectOption({ label: "Branch demo" });
  await page.getByRole("combobox", { name: "Prediction" }).selectOption({ label: "Two-bit" });
  await advance(page, 8);
  await page.getByText("Branch history", { exact: true }).click();
  const predictor = page.getByRole("region", { name: "Predictor" });
  const before = await predictor.innerText();
  const recovery = page.locator("details").filter({ hasText: "Recovery trace" });
  await recovery.locator("summary").click();
  await expect(recovery).toContainText("Always taken");
  await expect(recovery).toContainText("Always not taken");
  await expect(predictor).toHaveText(before, { useInnerText: true });
  await expect(page.getByRole("table", { name: "Branch history" }).locator("tbody tr")).toHaveCount(
    1,
  );
});
