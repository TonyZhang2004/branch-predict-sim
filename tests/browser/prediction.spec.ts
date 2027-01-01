import { expect, type Page, test } from "@playwright/test";
import type { Stage } from "../../src/ui/cycleView";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

function cell(page: Page, stage: Stage, cycle: number) {
  return page.locator(`tr[data-stage="${stage}"] td[data-cycle="${cycle}"]`);
}

async function openBranchDemo(page: Page) {
  await page.goto("./");
  await page.getByRole("combobox", { name: "Program" }).selectOption({ label: "Branch demo" });
  const prediction = page.getByRole("combobox", { name: "Prediction" });
  await expect(prediction.locator("option:checked")).toHaveText("Wait");
  return prediction;
}

for (const width of [1440, 768, 390]) {
  for (const policy of ["Always taken", "Always not taken"]) {
    test(`Branch demo with ${policy} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      if (width === 390) await page.emulateMedia({ reducedMotion: "reduce" });
      const prediction = await openBranchDemo(page);
      await prediction.selectOption({ label: policy });
      const hit = policy === "Always taken";
      const step = button(page, "Step");
      const details = page.locator(".cycle-details");
      const readout = page.locator(".readout");
      const predicted = hit ? "0x0C" : "0x04";

      await step.click();
      await step.click();
      await expect(cell(page, "IF", 2)).toHaveAttribute("data-pc", predicted);
      await expect(cell(page, "ID", 2)).toHaveAttribute("data-pc", "0x00");
      await expect(details).not.toContainText(/Misprediction|Correct prediction/);

      await step.click();
      await expect(readout).toContainText("Cycle 3");
      await expect(cell(page, "EX", 3)).toHaveAttribute("data-pc", "0x00");
      await expect(details).toContainText(`Predicted ${predicted}`);
      await expect(details).toContainText("Actual 0x0C");
      if (hit) {
        await expect(cell(page, "IF", 3)).not.toHaveAttribute("data-pc");
        await expect(cell(page, "ID", 3)).toHaveAttribute("data-pc", "0x0C");
        await expect(cell(page, "ID", 3)).toHaveAttribute("data-trace", "kept");
        await expect(details).toContainText("Correct prediction");
        await expect(details).toContainText("No flush");
      } else {
        await expect(cell(page, "IF", 3)).toHaveAttribute("data-pc", "0x08");
        await expect(cell(page, "ID", 3)).toHaveAttribute("data-pc", "0x04");
        for (const stage of ["IF", "ID"] as const) {
          await expect(cell(page, stage, 3)).toHaveAttribute("data-trace", "flushed");
          await expect(cell(page, stage, 3)).toBeInViewport({ ratio: 0.99 });
        }
        await expect(details).toContainText("Misprediction");
        await expect(details).toContainText("Next fetch 0x0C");
        await expect(details).toContainText("2 flushed");
        await expect(details).toContainText("+2 cycles");
      }
      const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(pageWidth).toBeLessThanOrEqual(width);

      await page.getByRole("main").press("ArrowRight");
      await expect(readout).toContainText("Cycle 4");
      await expect(cell(page, "MEM", 4)).toHaveAttribute("data-pc", "0x00");
      await expect(cell(page, "ID", 4)).not.toHaveAttribute("data-pc");
      if (hit) {
        await expect(cell(page, "EX", 4)).toHaveAttribute("data-pc", "0x0C");
        await expect(cell(page, "IF", 4)).not.toHaveAttribute("data-pc");
      } else {
        await expect(cell(page, "IF", 4)).toHaveAttribute("data-pc", "0x0C");
        await expect(cell(page, "EX", 4)).not.toHaveAttribute("data-pc");
      }

      const finish = hit ? 6 : 8;
      for (let cycle = 5; cycle <= finish; cycle++) await step.click();
      await expect(readout).toContainText(`Cycle ${finish}`);
      await expect(readout).toContainText("Complete");
      await expect(cell(page, "WB", finish)).toHaveAttribute("data-pc", "0x0C");
      await expect(page.locator(".regline dd")).toHaveText(["0", "1", "0", "0", "1"]);
    });
  }
}

test("switching policy cancels speculation and replay clears the 4× flush history", async ({
  page,
}) => {
  await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
  const prediction = await openBranchDemo(page);
  await page.clock.pauseAt(new Date("2026-01-01T12:01:00Z"));
  await prediction.selectOption({ label: "Always taken" });
  const speed = page.getByRole("combobox", { name: "Playback speed" });
  await speed.selectOption({ label: "4×" });
  await button(page, "Play").click();
  await page.clock.runFor(250);
  await expect(cell(page, "IF", 2)).toHaveAttribute("data-pc", "0x0C");
  await prediction.selectOption({ label: "Always not taken" });
  await page.clock.runFor(1000);
  await expect(page.locator(".readout")).toContainText("Cycle 0");
  await expect(speed.locator("option:checked")).toHaveText("4×");
  const matrix = page.getByRole("table", { name: "Stage history" });
  await expect(matrix.locator("[data-cycle]")).toHaveCount(0);
  await button(page, "Play").click();
  await page.clock.runFor(1750);
  await expect(page.locator(".readout")).toContainText("Complete");
  await expect(page.locator(".cycle-details")).toContainText("Misprediction");
  const flushed = matrix.locator('td[data-trace="flushed"]');
  await expect(flushed).toHaveCount(2);
  for (const pc of ["0x04", "0x08"]) {
    await expect(matrix.locator(`tr[data-stage="EX"] td[data-pc="${pc}"]`)).toHaveCount(0);
  }
  await button(page, "Replay").click();
  await expect(matrix.locator("th[data-cycle]")).toHaveText(["1"]);
  await expect(flushed).toHaveCount(0);
  await expect(page.locator('.regline [data-register="x4"] dd')).toHaveText("0");
  await page.clock.runFor(500);
  await expect(flushed).toHaveCount(2);
});

test("Countdown keeps distinct visits to a branch and forwarding legible on phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("./");
  const policy = page.getByRole("combobox", { name: "Prediction" });
  await policy.press("a");
  await expect(policy.locator("option:checked")).toHaveText("Always taken");
  await expect(page.locator(".readout")).toContainText("Cycle 0");
  const step = button(page, "Step");
  for (let i = 1; i <= 9; i++) await step.click();

  await expect(page.locator(".cycle-details")).toContainText(/forward x1 = 0/i);
  await expect(cell(page, "IF", 9)).toHaveAttribute("data-trace", "flushed");
  for (const [stage, fetched] of [
    ["IF", 9],
    ["EX", 7],
    ["WB", 5],
  ] as const) {
    const visit = cell(page, stage, 9);
    await expect(visit).toHaveAttribute("data-pc", "0x08");
    await expect(visit.getByRole("button")).toHaveAccessibleName(
      new RegExp(`fetched in cycle ${fetched}`),
    );
  }
  await expect(page.getByRole("status")).toContainText(
    /Misprediction.*0x08.*2 flushed.*Next fetch 0x0C/,
  );

  for (let i = 10; i <= 14; i++) await step.click();
  await expect(page.getByRole("status")).toContainText(/Complete, cycle 14/);
  await expect(cell(page, "WB", 14)).toBeInViewport({ ratio: 0.99 });
  await expect(cell(page, "WB", 14)).toHaveAttribute("data-pc", "0x0C");
  const header = page.locator('th[data-cycle][aria-current="step"]');
  await expect(header).toHaveText("14");
  await button(page, "Earlier cycles").click();
  await expect(page.locator(".readout")).toContainText("Cycle 14");
  await expect(header).not.toHaveText("14");
  await button(page, "Latest").click();
  await expect(header).toHaveText("14");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
