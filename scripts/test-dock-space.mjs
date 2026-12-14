// The last lines of a Mushaf page must be reachable above a fixed bottom dock (Recall, lesson, reading controls).
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = (path) => readFile(path, "utf8");
const { dockSpace } = await import("../src/lib/useDockSpace.ts");

test("dockSpace reserves the strip of screen a bottom dock covers, on phone and desktop sizes", () => {
  // Phone 800px tall, Recall dock 385px tall sitting 10px above the bottom edge.
  assert.equal(dockSpace({ top: 405, height: 385 }, 800), 395);
  // Small phone 640px tall: the dock is capped by CSS, the room follows whatever it covers.
  assert.equal(dockSpace({ top: 330, height: 300 }, 640), 310);
  // Desktop 1080px tall, compact dock.
  assert.equal(dockSpace({ top: 900, height: 170 }, 1080), 180);
  // A dock the learner moved needs only its own height.
  assert.equal(dockSpace({ top: 20, height: 150 }, 800, true), 150);
  // Never more than 85% of the screen, never negative, nothing when there is no dock.
  assert.equal(dockSpace({ top: 0, height: 800 }, 800), 680);
  assert.equal(dockSpace({ top: 900, height: 100 }, 800), 0);
  assert.equal(dockSpace(null, 800), 0);
  assert.equal(dockSpace({ top: 400, height: 0 }, 800), 0);
});

test("Mushaf Read, Learn and Recall reserve scroll room under their fixed dock", async () => {
  const ui = await read("src/components/MushafReader.tsx");
  assert.match(ui, /useDockSpace\(bottomDock,/);
  assert.match(ui, /"\.mushaf-recall-dock"/);
  assert.match(ui, /"\.mushaf-lesson-panel"/);
  assert.match(ui, /"\.mushaf-reading-dock"/);
  const css = await read("src/app/globals.css");
  assert.match(css, /html\.has-dock-space:not\(\.guided-mushaf-lesson\):not\(\.reader-focus\) main \{\s*padding-bottom: calc\(var\(--dock-space/);
  assert.match(css, /html\.guided-mushaf-lesson\.has-dock-space \.mushaf-page-shell \{\s*padding-bottom: calc\(var\(--dock-space/);
  // The rule must come after the lesson-focus padding it overrides.
  assert.ok(css.lastIndexOf("html.has-dock-space") > css.indexOf("html.lesson-focus main"));
});

test("Recall dock is compact and leads on to the next page once saved", async () => {
  const ui = await read("src/components/MushafReader.tsx");
  // One header row with the count, a slim progress bar, the current Ayah beside Reveal.
  assert.match(ui, /recall-dock-head[^\n]*\{rated\} of \{ayahs\.length\} rated/);
  assert.match(ui, /className="recall-progress" role="progressbar"[^\n]*aria-valuenow=\{rated\}/);
  assert.match(ui, /Now: <b>\{sname\(cur\[0\]\)\} \{cur\[1\]\}<\/b>\./);
  // After saving, the next page opens straight into Recall (never past page 604).
  assert.match(ui, /\{pg < 604 && <button[^\n]*go\(pg \+ 1, false, "recall"\)\}>Recall page \{pg \+ 1\}<\/button>\}/);
  const css = await read("src/app/globals.css");
  assert.match(css, /\.recall-progress > span \{[^}]*background: var\(--accent\)/);
});
