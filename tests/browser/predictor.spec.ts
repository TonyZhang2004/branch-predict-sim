import { expect, type Page, test } from "@playwright/test";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

function branches(page: Page) {
  return page.getByRole("table", { name: "Branch history" }).locator("tbody tr");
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
  await button(page, "Predictor").click();
  await expect(predictor).toContainText(/01.*weakly not taken/is);
  await button(page, "Branches").click();
  const rows = branches(page);
  await advance(page, 4);
  await expect(rows).toHaveCount(0);

  await advance(page, 5);
  await expect(rows).toHaveCount(2);
  await button(page, "Predictor").click();
  await expect(predictor.locator(".lookup")).toContainText(/IF cycle 7.*10.*weakly taken/is);
  await expect(predictor.locator(".training")).toContainText(/EX cycle 9.*10.*11/s);
  await advance(page, 2);
  await expect(page.locator('[data-stage="IF"] td[data-cycle="11"]')).toHaveAttribute(
    "data-trace",
    "flushed",
  );
  await expect(predictor.locator(".lookup")).toContainText(/IF cycle 9.*10.*weakly taken/is);
  await expect(predictor.locator(".training")).toContainText(
    /EX cycle 11.*11.*strongly taken.*10.*weakly taken/is,
  );
  await expect(page.getByRole("status")).toContainText(
    "Counter trained from Strongly taken to Weakly taken",
  );

  // Reading an earlier snapshot should restore its counter and leave the live run alone.
  await button(page, "Inspect cycle 9").click();
  await button(page, "Predictor").click();
  const current = predictor.locator('[aria-current="true"]');
  await expect(current).toContainText("11");
  await expect(page.locator(".readout")).toContainText("Cycle 11");
  await button(page, "Latest").click();
  await button(page, "Predictor").click();
  await expect(current).toContainText("10");
  await button(page, "Branches").click();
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

  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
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
  await expect(page.locator(".readout")).toContainText("Cycle 11");

  await advance(page, 5);
  await expect(rows).toHaveCount(3);
  await button(page, "Predictor").click();
  await expect(predictor).toContainText("Another visit to 0x08 would predict taken.");
  await button(page, "Reset").click();
  await button(page, "Branches").click();
  await expect(rows).toHaveCount(0);
  await button(page, "Predictor").click();
  await expect(predictor).toContainText(/01.*weakly not taken/is);
  await expect(current).toContainText("01");
  await expect(page.getByRole("status")).toContainText("Ready, cycle 0");
});

test("Wait counts unscored branches and BTFNT uses the backward target", async ({ page }) => {
  await page.goto("./");
  await advance(page, 5);
  const costs = page.locator(".stage-matrix tfoot td[data-cycle]");
  await expect(costs).toHaveText(["", "", "", "1", "1"]);
  await button(page, "Branches").click();
  await expect(branches(page)).toHaveCount(1);
  await expect(branches(page).first()).toContainText(/unscored/i);
  await expect(branches(page).first().locator("td").last()).toHaveText("2");

  const policy = page.getByRole("combobox", { name: "Prediction" });
  await policy.press("b");
  await expect(policy).toBeFocused();
  await button(page, "Predictor").click();
  await expect(page.getByRole("region", { name: "Predictor" })).toContainText(
    "Backward taken, forward not taken",
  );
  await expect(costs).toHaveCount(0);
  await advance(page, 5);
  await expect(costs.last()).toHaveText("+0");
  await button(page, "Details").click();
  await expect(page.locator(".cycle-details")).toContainText("Correct prediction");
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
  const speed = page.getByRole("combobox", { name: "Playback speed" });
  await speed.selectOption({ label: "4×" });
  await button(page, "Play").click();
  await page.clock.runFor(3750);
  await button(page, "Predictor").click();
  const predictor = page.getByRole("region", { name: "Predictor" });
  await expect(predictor).toContainText("Another visit to 0x08 would predict not taken.");
  await button(page, "Branches").click();
  const rows = branches(page);
  await expect(rows).toHaveCount(3);

  await button(page, "Replay").click();
  await button(page, "Branches").click();
  await expect(rows).toHaveCount(0);
  await page.clock.runFor(1000);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("Misprediction");
  await policy.selectOption({ label: "Two-bit" });
  await page.clock.runFor(500);
  await expect(page.locator(".readout")).toContainText("Cycle 0");
  await expect(speed.locator("option:checked")).toHaveText("4×");
  await button(page, "Branches").click();
  await expect(rows).toHaveCount(0);
});

test("the fixed recovery comparison leaves the selected adaptive run untouched", async ({
  page,
}) => {
  await page.goto("./");
  await page.getByRole("combobox", { name: "Program" }).selectOption({ label: "Branch demo" });
  await page.getByRole("combobox", { name: "Prediction" }).selectOption({ label: "Two-bit" });
  await advance(page, 8);
  await button(page, "Predictor").click();
  const predictor = page.getByRole("region", { name: "Predictor" });
  const before = await predictor.innerText();
  const recovery = page.locator("details").filter({ hasText: "Recovery trace" });
  await recovery.locator("summary").click();
  await expect(recovery).toContainText("Always taken");
  await expect(recovery).toContainText("Always not taken");
  await expect(predictor).toHaveText(before, { useInnerText: true });
  await button(page, "Branches").click();
  await expect(branches(page)).toHaveCount(1);
});
