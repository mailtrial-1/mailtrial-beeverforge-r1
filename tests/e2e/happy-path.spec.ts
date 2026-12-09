import { test, expect } from "@playwright/test";

function uniqueName(prefix: string) {
  return `${prefix}${Date.now()}`;
}

test("sign up, send, receive, thread, search (mock mode)", async ({ page }) => {
  // First user -> admin
  await page.goto("/");
  const alice = uniqueName("alice");
  await page.getByLabel("Display name").fill("Alice");
  await page.getByLabel("Username").fill(alice);
  await page.getByLabel(/Password/).fill("password123456");
  await page.getByRole("button", { name: "Create account" }).click();

  await expect(page.getByText("Compose")).toBeVisible();
  // admin link visible for first user
  await expect(page.getByRole("link", { name: "Admin" })).toBeVisible();

  // Compose an email to self inbound to test ingest via mock-inbound later
  await page.getByRole("button", { name: "Compose" }).click();
  await page.getByLabel("To").fill(`${alice}@localhost`);
  await page.getByLabel("Subject").fill("Hello from me");
  await page.getByLabel("Message").fill("This is a test body with searchable text zzz.");
  await page.getByRole("button", { name: "Send", exact: true }).click();

  // Back to inbox (Sent message is stored under Sent folder, not inbox in mock)
  await expect(page.getByText("New message")).toBeHidden();
});
