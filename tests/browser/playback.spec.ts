import { expect, type Page, test } from "@playwright/test";
import { branchDemo, countdown } from "../../src/examples/programs";
import { formatAddress, stageOrder } from "../../src/ui/cycleView";
import { run } from "../core/run";

function button(page: Page, name: string) {
  return page.getByRole("button", { name, exact: true });
}

function register(page: Page, name: string) {
  return page.locator(`.regline [data-register="${name}"] dd`);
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
  const readout = page.locator(".readout");
  await expect(readout).toContainText("Ready");
  await expect(readout).toContainText("Cycle 0");
  const matrix = page.getByRole("table", { name: "Stage history" });
  await expect(matrix.locator("th[data-cycle]")).toHaveCount(0);
  for (let i = 0; i < 5; i++) await button(page, "Step").click();

  await expect(readout).toContainText("Cycle 5");
  await expect(readout).toContainText("Paused");
  const current = matrix.locator('tr[data-stage] td[data-cycle="5"]');
  await expect(current).toHaveCount(5);
  expect(
    await current.evaluateAll((cells) => cells.map((cell) => cell.getAttribute("data-pc"))),
  ).toEqual([null, null, "0x08", "0x04", "0x00"]);
  await expect(register(page, "x1")).toHaveText("3");
  await expect(page.locator('.program li[data-pc="0x08"]')).toContainText(/BNE\s*x1,\s*x0,\s*0x04/);
  const details = page.locator(".cycle-details");
  await expect(details).toContainText(/Next fetch\s*0x04/i);
  await expect(details).toContainText(/MEM\s*→\s*EX.*forward x1 = 2/is);
  await button(page, "Registers").click();
  await button(page, "Show all").click();
  await expect(
    page.getByRole("region", { name: "Registers" }).locator("[data-register]"),
  ).toHaveCount(32);
  await button(page, "Details").click();
  await expect(details).toContainText(/forward x1 = 2/i);
});

test("autoplay stops at the last write, keeps eight cycles and replay starts a new trace", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openWithClock(page);
  await page.getByRole("combobox", { name: "Playback speed" }).selectOption({ label: "4×" });
  await button(page, "Play").click();
  await page.clock.runFor(4250);
  const readout = page.locator(".readout");
  await expect(readout).toContainText("Complete");
  await expect(readout).toContainText("Cycle 18");
  await expect(page.locator('[data-stage="WB"] td[data-cycle="18"]')).toHaveAttribute(
    "data-pc",
    "0x0C",
  );
  await expect(register(page, "x2")).toHaveText("100");
  await expect(button(page, "Step")).toBeDisabled();
  const headers = page.getByRole("table", { name: "Stage history" }).locator("th[data-cycle]");
  await expect(headers).toHaveText(["11", "12", "13", "14", "15", "16", "17", "18"]);

  await button(page, "Earlier cycles").click();
  await expect(headers).toHaveText(["3", "4", "5", "6", "7", "8", "9", "10"]);
  await expect(readout).toContainText("Cycle 18");
  await expect(register(page, "x2")).toHaveText("0");
  await button(page, "Latest").click();
  await expect(headers.last()).toHaveText("18");
  await expect(register(page, "x2")).toHaveText("100");

  await button(page, "Replay").click();
  await expect(readout).toContainText("Cycle 1");
  await expect(headers).toHaveText(["1"]);
  await expect(register(page, "x2")).toHaveText("0");
});

test("three-digit cycles stay bounded and an inspected cycle survives narrowing the pane", async ({
  page,
}) => {
  await openWithClock(page);
  await page.getByRole("combobox", { name: "Program" }).selectOption({ label: "Long loop (64)" });
  await page.getByRole("combobox", { name: "Prediction" }).selectOption({ label: "Two-bit" });
  await page.getByRole("combobox", { name: "Playback speed" }).selectOption({ label: "4×" });
  await button(page, "Play").click();
  await page.clock.runFor(137 * 250);

  const matrix = page.getByRole("table", { name: "Stage history" });
  const headers = matrix.locator("th[data-cycle]");
  const selected = matrix.locator('th[aria-current="step"]');
  await expect(headers).toHaveText(["131", "132", "133", "134", "135", "136", "137", "138"]);
  await expect(matrix.locator("tbody td")).toHaveCount(5 * 8);
  await expect(register(page, "x2")).toHaveText("100");
  await button(page, "Earlier cycles").click();
  await expect(headers.first()).toHaveText("123");
  await expect(selected).toHaveText("130");
  await button(page, "Later cycles").click();
  await button(page, "Inspect cycle 133").click();
  await expect(page.locator(".cycle-details")).toContainText("Misprediction");
  await expect(register(page, "x2")).toHaveText("0");
  await page.setViewportSize({ width: 320, height: 844 });
  await expect.poll(() => headers.count()).toBeLessThan(8);
  await expect(selected).toHaveText("133");
  await expect(page.locator(".readout")).toContainText("Cycle 138");
  await button(page, "Latest").click();
  await expect(selected).toHaveText("138");
  await expect(register(page, "x2")).toHaveText("100");
});

test("reduced motion preserves each CPU cycle and the fixed stage rows on phones", async ({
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
        .locator(`tr[data-stage] td[data-cycle="${record.cycle}"]`)
        .evaluateAll((cells) => cells.map((cell) => cell.getAttribute("data-pc")));
      expect(labels).toEqual(
        stageOrder.map((stage) => {
          const slot = record.stages[stage];
          return slot ? formatAddress(slot.pc) : null;
        }),
      );
      if (record.branch && program === countdown) {
        await expect(page.locator('[data-stage="EX"]')).toBeInViewport({ ratio: 0.99 });
        await expect(page.locator(".cycle-details")).toContainText(/forward x1/i);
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
  const readout = page.locator(".readout");
  const speed = page.getByRole("combobox", { name: "Playback speed" });
  await main.press("ArrowRight");
  await main.press("Space");
  await expect(button(page, "Pause")).toBeVisible();
  await button(page, "Pause").click();
  await page.clock.runFor(2000);
  await expect(readout).toContainText("Cycle 2");
  await speed.press("4");
  await expect(speed).toBeFocused();
  await expect(speed.locator("option:checked")).toHaveText("4×");
  await expect(readout).toContainText("Paused");

  await button(page, "Play").click();
  await button(page, "Reset").click();
  await page.clock.runFor(1000);
  await expect(readout).toContainText("Cycle 0");
  await expect(speed.locator("option:checked")).toHaveText("4×");

  await button(page, "Play").click();
  await page.getByRole("combobox", { name: "Program" }).selectOption({ label: "Branch demo" });
  await page.clock.runFor(1000);
  await expect(readout).toContainText("Cycle 0");
  await expect(register(page, "x1")).toHaveText("1");
  await button(page, "Play").click();
  await page.clock.runFor(1750);
  await expect(readout).toContainText("Cycle 8");
  await expect(register(page, "x4")).toHaveText("1");
});

test("keyboard inspection pauses playback and stepping returns to the live CPU", async ({
  page,
}) => {
  await openWithClock(page);
  const main = page.getByRole("main");
  const readout = page.locator(".readout");
  await button(page, "Play").click();
  await page.clock.runFor(4000);
  await button(page, "Inspect cycle 3").press("Enter");
  await page.clock.runFor(2000);
  await expect(readout).toContainText("Cycle 5");
  await expect(readout).toContainText("Paused");
  await expect(register(page, "x1")).toHaveText("0");
  const selected = page.locator('th[data-cycle][aria-current="step"]');
  await expect(selected).toHaveText("3");
  await main.press("ArrowRight");
  await expect(readout).toContainText("Cycle 6");
  await expect(selected).toHaveText("6");
  await expect(register(page, "x1")).toHaveText("2");
  await main.press("Space");
  await page.clock.runFor(11000);
  await expect(readout).toContainText("Complete");
  await main.press("Space");
  await main.press("Space");
  await expect(readout).toContainText("Cycle 1");
  await expect(readout).toContainText("Paused");
});

test("local fonts load and all five stage rows fit without page overflow", async ({ page }) => {
  await page.goto("./");
  for (let i = 0; i < 11; i++) await button(page, "Step").click();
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

  for (const width of [1440, 768, 390, 320]) {
    await page.setViewportSize({ width, height: 844 });
    const matrix = page.getByRole("table", { name: "Stage history" });
    await expect(matrix.locator("tr[data-stage] th")).toHaveText([...stageOrder]);
    await expect(matrix.locator("th[data-cycle]").last()).toHaveText("11");
    const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
    expect(pageWidth).toBeLessThanOrEqual(width);
  }
});
