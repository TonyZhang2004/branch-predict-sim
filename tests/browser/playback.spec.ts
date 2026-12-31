import { expect, type Page, test } from "@playwright/test";
import { branchDemo, countdown } from "../../src/examples/programs";
import { formatAddress, stageOrder } from "../../src/ui/cycleView";
import { run } from "../core/run";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

async function openWithClock(page: Page) {
  await page.clock.install({ time: new Date("2026-01-01T12:00:00Z") });
  await page.goto("./");
  await page.clock.pauseAt(new Date("2026-01-01T12:01:00Z"));
}

test("stepping shows the forwarded value separately from the committed register", async ({
  page,
}) => {
  await page.goto("./");
  await expect(page.getByText("Ready", { exact: true })).toBeVisible();
  await expect(page.getByText("Cycle 0", { exact: true })).toBeVisible();
  await expect(page.getByRole("table", { name: "Cycle timeline" })).not.toBeVisible();
  for (let i = 0; i < 5; i++) await button(page, "Step").click();

  await expect(page.getByText("Cycle 5", { exact: true })).toBeVisible();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await expect(page.locator('[data-stage="IF"]')).toContainText("Blocked");
  await expect(page.locator('[data-stage="ID"]')).not.toContainText("0x");
  await expect(page.locator('[data-stage="EX"]')).toContainText(/0x08\s*BNE.*Taken/s);
  await expect(page.locator('[data-stage="MEM"]')).toContainText(/0x04\s*ADDI.*x1 = 2/s);
  await expect(page.locator('[data-stage="WB"]')).toContainText(/0x00\s*ADDI.*x1 = 3/s);
  await expect(page.locator('[data-register="x1"]')).toHaveText(/x1\s*3/);
  await expect(page.locator('[data-pc="0x08"]')).toContainText("BNE x1, x0, 0x04");
  await expect(page.getByText(/Next fetch\s*0x04/i)).toBeVisible();
  await expect(page.getByText("Forward x1 = 2")).toBeVisible();
  await page.locator('[data-stage="MEM"]').focus();
  await expect(page.locator('[data-pc="0x04"]')).toHaveClass(/highlight/);
  await button(page, "Show all").click();
  await expect(page.locator("[data-register]")).toHaveCount(32);
  await expect(page.locator('[data-pc="0x08"]')).toHaveClass(/highlight/);
});

test("autoplay stops on the last write and replay starts a new trace", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openWithClock(page);
  await button(page, "4×").click();
  await button(page, "Play").click();
  await page.getByText("Cycle timeline", { exact: true }).click();
  await page.clock.runFor(4250);

  await expect(page.getByText("Complete", { exact: true })).toBeVisible();
  await expect(page.getByText("Cycle 18", { exact: true })).toBeVisible();
  await expect(page.getByText("8 retired · 6 fetch waits")).toBeVisible();
  await expect(page.locator('[data-stage="WB"]')).toContainText(/0x0C\s*ADDI/);
  await expect(page.locator('[data-register="x2"]')).toHaveText(/x2\s*100/);
  await expect(button(page, "Step")).toBeDisabled();
  const rows = page.getByRole("table", { name: "Cycle timeline" }).locator("tbody tr");
  await expect(rows).toHaveCount(8);
  await expect(rows.filter({ hasText: /0x04\s*ADDI/ })).toHaveCount(3);

  await button(page, "Replay").click();
  await expect(page.getByText("Cycle 1", { exact: true })).toBeVisible();
  await expect(page.locator('[data-register="x2"]')).toHaveText(/x2\s*0/);
});

test("reduced motion preserves each CPU cycle and keeps forwarding in view on phones", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openWithClock(page);
  for (const program of [countdown, branchDemo]) {
    if (program === branchDemo) {
      await page.getByRole("combobox", { name: "Program" }).selectOption({ label: "Branch demo" });
    }
    await button(page, "Play").click();
    for (const record of run(program).records) {
      if (record.cycle > 1) await page.clock.runFor(1000);
      const labels = await page
        .locator("[data-stage]")
        .evaluateAll((stages) =>
          stages.map((stage) => stage.querySelector("strong")?.textContent ?? null),
        );
      expect(labels).toEqual(
        stageOrder.map((stage) => {
          const slot = record.stages[stage];
          return slot ? `${formatAddress(slot.pc)} ${slot.instruction.op}` : null;
        }),
      );
      if (record.branch && program === countdown) {
        await expect(page.locator('[data-stage="EX"]')).toBeInViewport({ ratio: 0.99 });
        await expect(page.getByText(/^Forward x1/)).toBeInViewport({ ratio: 0.99 });
      }
    }
    await expect(page.locator('[data-stage="WB"]')).toBeInViewport({ ratio: 0.99 });
  }
});

test("shortcuts respect focused controls and pending ticks cannot overwrite a reset or load", async ({
  page,
}) => {
  await openWithClock(page);
  const main = page.getByRole("main");
  await main.press("ArrowRight");
  await main.press("Space");
  await expect(button(page, "Pause")).toBeVisible();
  await button(page, "Pause").click();
  await page.clock.runFor(2000);
  await expect(page.getByText("Cycle 2", { exact: true })).toBeVisible();
  await button(page, "4×").press("Space");
  await expect(button(page, "4×")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();

  await button(page, "Play").click();
  await button(page, "Reset").click();
  await page.clock.runFor(1000);
  await expect(page.getByText("Cycle 0", { exact: true })).toBeVisible();
  await expect(button(page, "4×")).toHaveAttribute("aria-pressed", "true");

  await button(page, "Play").click();
  await page.getByRole("combobox", { name: "Program" }).selectOption({ label: "Branch demo" });
  await page.clock.runFor(1000);
  await expect(page.getByText("Cycle 0", { exact: true })).toBeVisible();
  await expect(page.locator('[data-register="x1"]')).toHaveText(/x1\s*1/);
  await button(page, "Play").click();
  await page.clock.runFor(1750);
  await expect(page.getByText("Cycle 8", { exact: true })).toBeVisible();
  await expect(page.locator('[data-register="x4"]')).toHaveText(/x4\s*1/);
});

test("shortcuts survive a stage becoming empty and replay replacing the pipeline", async ({
  page,
}) => {
  await openWithClock(page);
  await button(page, "Play").click();
  await page.clock.runFor(2000);
  await page.locator('[data-stage="IF"]').focus();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText("Cycle 5", { exact: true })).toBeVisible();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.keyboard.press("Space");
  await page.clock.runFor(12000);
  await expect(page.getByText("Complete", { exact: true })).toBeVisible();
  await page.locator('[data-stage="WB"]').focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Space");
  await expect(page.getByText("Cycle 1", { exact: true })).toBeVisible();
  await expect(page.getByText("Paused", { exact: true })).toBeVisible();
});

test("local fonts load and the horizontal pipeline fits without page overflow", async ({
  page,
}) => {
  await page.goto("./");
  await button(page, "Step").click();
  await page.getByText("Cycle timeline", { exact: true }).click();
  await expect(button(page, "Play")).toHaveCSS("font-family", /Source Code Pro/);
  const weights = await page.evaluate(async () => {
    await document.fonts.ready;
    const loaded: string[] = [];
    document.fonts.forEach((face) => {
      if (face.family.includes("Source Code Pro") && face.status === "loaded") {
        loaded.push(face.weight);
      }
    });
    return loaded;
  });
  expect(weights).toEqual(expect.arrayContaining(["400", "600"]));

  for (const width of [1440, 768, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const tops = await page
      .locator("[data-stage]")
      .evaluateAll((stages) => stages.map((stage) => stage.getBoundingClientRect().top));
    expect(tops).toHaveLength(5);
    expect(new Set(tops).size).toBe(1);
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(pageWidth).toBeLessThanOrEqual(width);
  }
});
