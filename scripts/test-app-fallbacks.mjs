// A crashed page or a wrong address shows a friendly page inside the app, with a way back.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const read = (path) => readFile(path, "utf8");

test("a page that crashes offers Try again and a way home", async () => {
  const ui = await read("src/app/error.tsx");
  assert.match(ui, /^"use client";/);
  assert.match(ui, /export default function PageError\(\{ error, reset \}/);
  assert.match(ui, /onClick=\{reset\}>Try again</);
  assert.match(ui, /href="\/">Go to home</);
  assert.match(ui, /role="alert"/);
});

test("an unknown address shows Page not found with links back", async () => {
  const ui = await read("src/app/not-found.tsx");
  assert.match(ui, /Page not found/);
  assert.match(ui, /href="\/">Go to home</);
  assert.match(ui, /href="\/mushaf">Open the Mushaf</);
});
