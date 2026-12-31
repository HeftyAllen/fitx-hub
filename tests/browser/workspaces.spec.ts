import { test, expect, type Page } from "@playwright/test";
import { initializeTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDocs, setDoc, getDoc, updateDoc, deleteField, Timestamp } from "firebase/firestore";
import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { readFile } from "node:fs/promises";
import { computeTargets } from "../../src/lib/nutrition";
import { decodeLine, encodeLine, encodeTrack, sketch } from "../../src/lib/run/geo";
import { bestsOf } from "../../src/lib/run/stats";
let env: RulesTestEnvironment;
const identities: Record<string, string> = {};
const password = "FitxTestOnly123!";
test.beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-fitx-workspaces",
    firestore: { host: "127.0.0.1", port: 8085 },
  });
  await env.clearFirestore();
  await fetch(
    "http://127.0.0.1:9099/emulator/v1/projects/demo-fitx-workspaces/accounts",
    { method: "DELETE" },
  );
  for (const role of [
    "admin",
    "moderator",
    "staff",
    "coach",
    "readonly",
    "member",
    "member2",
  ]) {
    const response = await fetch(
      "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: `${role}@fitx.test`,
          password,
          returnSecureToken: true,
        }),
      },
    );
    const account = await response.json();
    if (!account.localId) throw new Error(JSON.stringify(account));
    identities[role] = account.localId;
  }
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    for (const [role, uid] of Object.entries(identities)) {
      const profile = {
        name:
          role.startsWith("member")
            ? role === "member" ? "Alex Member" : "Taylor Member"
            : `${role[0].toUpperCase()}${role.slice(1)} Team`,
        email: `${role}@fitx.test`,
        goalType: "strength",
        createdAt: Timestamp.now(),
        consent: { version: "2026-12-25" },
      };
      await setDoc(doc(db, "users", uid), { ...profile, uid });
      await setDoc(doc(db, "users", uid, "profile", "data"), profile);
      if (!role.startsWith("member")) await setDoc(doc(db, "admins", uid), { role });
    }
    await setDoc(doc(db, "coachAssignments", "fixture-assignment"), {
      coachId: identities.coach,
      memberId: identities.member,
      memberName: "Alex Member",
      goal: "Build a consistent training routine",
      status: "active",
    });
    await setDoc(doc(db, "coachAssignments", "community-second-assignment"), { coachId: identities.coach, memberId: identities.member2, memberName: "Taylor Member", goal: "Shared training", status: "active" });
    await setDoc(doc(db, "supportTickets", "fixture-ticket"), {
      userId: identities.member,
      userEmail: "member@fitx.test",
      subject: "Help with my workout plan",
      status: "open",
      createdAt: Timestamp.now(),
    });
    await setDoc(
      doc(db, "users", identities.member, "workoutPlans", "fixture-plan"),
      {
        name: "Offline strength session",
        createdAt: Timestamp.now(),
        exercises: [
          {
            id: "squat",
            name: "Bodyweight squat",
            bodyPart: "legs",
            target: "quads",
            equipment: "body weight",
            sets: 1,
            reps: 10,
            restSeconds: 0,
          },
        ],
      },
    );
  });
});
test.afterAll(async () => env?.cleanup());

async function fillOnboardingBasics(page: Page, name = "New Friend") {
  const agree = page.getByRole("checkbox", { name: /I agree to the terms of use/ }), start = page.getByRole("button", { name: "Get Started", exact: true });
  await expect(agree).toBeVisible();
  // Someone who came back to the first screen has already agreed.
  if (!(await agree.isChecked())) { await expect(start).toBeDisabled(); await agree.check(); }
  await start.click();
  await expect(page.getByRole("heading", { name: "Basic Profile", exact: true })).toBeVisible();
  await page.getByLabel("Full Name", { exact: true }).fill(name);
  await page.getByLabel("Date of birth", { exact: true }).fill("2003-09-23");
  await page.getByRole("button", { name: "Female", exact: true }).click();
  await page.getByLabel("Height", { exact: true }).fill("169,5");
  await page.getByLabel("Weight", { exact: true }).fill("72,25");
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeEnabled();
}

async function finishOnboardingSteps(page: Page) {
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Fitness Goal", exact: true })).toBeVisible();
  await page.getByRole("button", { name: /Lose Weight/ }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Weight Goal Pace", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Experience Level", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Beginner", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Dietary Preferences", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Equipment Access", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Full Gym", exact: true }).click();
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your personalised plan", exact: true })).toBeVisible();
}

async function passwordLoginToOnboarding(page: Page, email: string) {
  await page.goto("/auth");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
}

async function restoreEmulatorGoogleSession(page: Page, email: string) {
  // Google's popup helper downloads apis.google.com, unavailable in this
  // isolated runtime. Use the real Auth SDK/emulator to issue a Google session
  // and restore its normal browser persistence; no production auth is bypassed.
  const { initializeApp, deleteApp } = await import("firebase/app");
  const { getAuth, connectAuthEmulator, signInWithCredential, GoogleAuthProvider } = await import("firebase/auth");
  const config = await readFile("src/lib/firebase.ts", "utf8");
  const apiKey = config.match(/apiKey: "([^"]+)"/)![1];
  const app = initializeApp({ apiKey, projectId: "demo-fitx-workspaces" }, `google-onboarding-${Date.now()}`);
  try {
    const auth = getAuth(app);
    connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
    const token = JSON.stringify({ sub: email, email, name: "Google Friend", email_verified: true });
    const credential = await signInWithCredential(auth, GoogleAuthProvider.credential(token));
    const user = { ...credential.user.toJSON(), appName: "[DEFAULT]" };
    await page.evaluate(async ({ apiKey, user }) => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("firebaseLocalStorageDb", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("firebaseLocalStorage", { keyPath: "fbase_key" });
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const database = request.result;
          const transaction = database.transaction("firebaseLocalStorage", "readwrite");
          transaction.objectStore("firebaseLocalStorage").put({ fbase_key: `firebase:authUser:${apiKey}:[DEFAULT]`, value: user });
          transaction.oncomplete = () => { database.close(); resolve(); };
          transaction.onerror = () => { database.close(); reject(transaction.error); };
        };
      });
    }, { apiKey, user });
  } finally { await deleteApp(app); }
  await page.reload();
}
test.beforeEach(async () => env.withSecurityRulesDisabled(async ctx => {
  await setDoc(doc(ctx.firestore(), "siteSettings", "branding"), {});
  await setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: {}, membership: {} });
  await setDoc(doc(ctx.firestore(), "memberAccess", identities.member), { plan: "free", features: [], expiresAt: null });
  await setDoc(doc(ctx.firestore(), "users", identities.member, "profile", "data"), { name: "Alex Member", greetingName: "", daysPerWeek: 3, membershipInterest: deleteField() }, { merge: true });
  await setDoc(doc(ctx.firestore(), "users", identities.member), { name: "Alex Member", membershipInterest: deleteField() }, { merge: true });
}));
async function login(page: Page, role: string) {
  // External fonts are optional; keep local regression checks independent of
  // network font failures and exercise the app's ordinary fallback typography.
  await page.route("**/fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
  await page.goto("/auth");
  await page
    .getByLabel("Email", { exact: true })
    .fill(`${role}@fitx.test`);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page).toHaveURL(role.startsWith("member") ? /\/dashboard$/ : /\/admin$/);
}
async function workoutLogCount() {
  let count = -1;
  await env.withSecurityRulesDisabled(async (ctx) => {
    const { getDocs, collection } = await import("firebase/firestore");
    count = (await getDocs(collection(ctx.firestore(), "users", identities.member, "workoutLogs"))).size;
  });
  return count;
}
const HOMES = { admin: /^Welcome back, /, moderator: "Review queue", staff: "Support inbox", coach: /here's your day$/, readonly: "Insights" } as const;
const PAGES = { admin: 13, moderator: 5, staff: 2, coach: 4, readonly: 2 } as const;
const publishFeatures = async (page: Page, feature: string, level: string) => {
  await page.goto("/admin/features"); await page.getByRole("radiogroup", { name: `Who gets ${feature}` }).getByRole("radio", { name: level, exact: true }).click();
  await page.getByRole("button", { name: "Publish features" }).click(); await expect(page.getByText("This is what members have now", { exact: true })).toBeVisible();
};
const openPlan = async (page: Page) => { await page.goto("/admin/money?tab=members"); await page.getByRole("button", { name: /member@fitx.test/ }).click(); return page.getByRole("dialog"); };
const givePlan = async (page: Page, plan: string) => { const sheet = await openPlan(page); await sheet.getByRole("radio", { name: plan, exact: true }).click(); await sheet.getByRole("button", { name: "Save plan" }).click(); await expect(sheet).toHaveCount(0); };
const endPlan = async (page: Page) => { const sheet = await openPlan(page); await sheet.getByRole("button", { name: "End access now" }).click(); await page.getByRole("button", { name: "Move to Free" }).click(); await expect(sheet).toHaveCount(0); };
for (const role of Object.keys(HOMES) as (keyof typeof HOMES)[])
  test(`${role} opens on their own home and can't reach other people's pages`, async ({ page }) => {
    await login(page, role);
    await expect(page.getByRole("heading", { level: 1, name: HOMES[role], exact: true })).toBeVisible();
    await expect(page.locator(".workspace-shell").first()).toHaveAttribute("data-role", role);
    const nav = page.getByRole("navigation", { name: /navigation$/ });
    await expect(nav.getByRole("link")).toHaveCount(PAGES[role]);
    await expect(page.getByText(/could not load/)).toHaveCount(0);
    await page.screenshot({ path: `test-results/${role}-desktop.png`, fullPage: true });
    if (role !== "admin") for (const path of ["money", "brand", "features", "settings"]) { await page.goto(`/admin/${path}`); await expect(page).toHaveURL(/\/admin$/); }
    await page.setViewportSize({ width: 390, height: 844 });
    if (role === "admin") { await page.getByRole("button", { name: "Open workspace menu" }).click(); await expect(page.getByRole("dialog").getByRole("link", { name: "Money", exact: true })).toBeVisible(); await page.keyboard.press("Escape"); }
    else await expect(nav.getByRole("link")).toHaveCount(PAGES[role]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: `test-results/${role}-mobile.png`, fullPage: true });
  });
test("support staff answer the longest wait first and close it in one step", async ({ page }) => {
  await env.withSecurityRulesDisabled(async ctx => { const db = ctx.firestore(); for (const [id, subject, hours] of [["old", "Waited all day", 20], ["new", "Just asked", 1]] as const) { const at = Timestamp.fromMillis(Date.now() - hours * 36e5); await setDoc(doc(db, "supportTickets", id), { userId: identities.member, userEmail: "member@fitx.test", subject, status: "open", category: "Account", createdAt: at, lastMessageAt: at }); await setDoc(doc(db, "supportTickets", id, "messages", "first"), { authorId: identities.member, authorRole: "user", body: `${subject}, please help`, createdAt: at, ...(id === "old" ? { attachmentURL: "https://example.com/shot.png" } : {}) }); } });
  await login(page, "staff");
  const list = page.getByRole("region", { name: "Tickets" }), chat = page.getByRole("region", { name: "Conversation" });
  await expect(list.getByRole("listitem").first()).toContainText("Waited all day"); await list.getByRole("button", { name: /Waited all day/ }).click();
  await expect(chat.getByRole("img", { name: "Attached by the member" })).toHaveAttribute("src", "https://example.com/shot.png");
  await chat.getByRole("button", { name: "Saved replies" }).click(); await page.getByRole("button", { name: /^That's fixed now/ }).click(); await expect(chat.getByLabel("Your reply")).toHaveValue(/^That's fixed now/);
  await chat.getByRole("button", { name: "Send and close" }).click(); await expect(chat.getByText(/^That's fixed now/)).toBeVisible(); await expect(chat.getByRole("button", { name: "Reopen" })).toBeVisible();
  await expect(list.getByRole("button", { name: /Waited all day/ })).toHaveCount(0); await list.getByRole("tab", { name: /^Closed/ }).click(); await expect(list.getByRole("button", { name: /Waited all day/ })).toBeVisible();
});
test("typing gray turns the whole app gray, for members, visitors and the team", async ({ page, browser }) => {
  test.setTimeout(90000); const other = await browser.newContext(), member = await other.newPage();
  const hue = (target: Page) => target.evaluate(() => { const pen = document.createElement("canvas").getContext("2d")!; return ["--primary", "--accent", "--tone-violet", "--tone-mint", "--background", "--t-hero"].map(name => { pen.fillStyle = `hsl(${getComputedStyle(document.documentElement).getPropertyValue(name)})`; const [r, g, b] = [1, 3, 5].map(i => parseInt(String(pen.fillStyle).slice(i, i + 2), 16)); return Math.max(r, g, b) - Math.min(r, g, b); }); });
  try {
    await login(member, "member"); await login(page, "admin"); await page.goto("/admin/brand");
    await page.getByLabel("Main colour", { exact: true }).fill("not a colour"); await expect(page.getByRole("alert").filter({ hasText: "such as gray" })).toBeVisible();
    await page.getByLabel("Main colour", { exact: true }).fill("gray"); await page.getByRole("radio", { name: "Only my colour" }).click();
    // The preview shows the draft while everyone else still has the published brand.
    const frame = page.frameLocator('iframe[title^="Preview"]'); await expect(frame.getByRole("heading", { level: 1 })).toBeVisible();
    await expect.poll(() => page.frame("fitx-brand-preview")!.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--primary").trim())).toBe("0 0% 50%");
    expect(Math.max(...await hue(member))).toBeGreaterThan(20);
    await page.getByRole("button", { name: "Publish brand" }).click(); await expect(page.getByText("This is what everyone sees", { exact: true })).toBeVisible();
    for (const target of [member, page]) await expect.poll(async () => Math.max(...await hue(target))).toBeLessThanOrEqual(1);
    await member.getByRole("button", { name: /Switch to light mode/ }).click(); await expect.poll(async () => Math.max(...await hue(member))).toBeLessThanOrEqual(1);
    const guest = await browser.newContext(), visitor = await guest.newPage(); await visitor.goto("/auth"); await expect.poll(async () => Math.max(...await hue(visitor))).toBeLessThanOrEqual(1); await guest.close();
    await page.getByRole("button", { name: "Kilojoy green" }).click(); await page.getByRole("button", { name: "Publish brand" }).click(); await expect.poll(async () => Math.max(...await hue(member))).toBeGreaterThan(20);
  } finally { await other.close(); }
});
test("money: record a payment, open the plan, spend, cancel and change prices", async ({ page, browser }) => {
  test.setTimeout(120000); const other = await browser.newContext(), member = await other.newPage();
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { recipes: { mode: "premium", requiredPlan: "plus" } } }));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "memberAccess", identities.member), { plan: "free", features: [], expiresAt: null, trialStartedAt: null, updatedAt: Timestamp.now(), updatedBy: identities.admin }));
  try {
    await login(member, "member"); await member.goto("/recipes"); await expect(member.getByRole("link", { name: "View membership", exact: true })).toBeVisible();
    await login(page, "admin"); await page.goto("/admin/money"); await expect(page.getByText("Nobody is paying yet")).toBeVisible();
    await page.getByRole("button", { name: "Record money" }).click(); const box = page.getByRole("dialog");
    await box.getByRole("button", { name: "Save" }).click(); await expect(box.getByRole("alert")).toContainText("Choose who paid");
    await box.getByLabel("Who paid").selectOption({ label: "Alex Member (member@fitx.test)" }); await expect(box.getByLabel("Amount")).toHaveValue("99"); await box.getByRole("radio", { name: "1 year" }).click(); await expect(box.getByLabel("Amount")).toHaveValue("990");
    await box.getByRole("radio", { name: "1 month" }).click(); await box.getByLabel("Amount").fill("89,50"); await box.getByRole("button", { name: "Save" }).click(); await expect(box).toHaveCount(0);
    const month = page.getByRole("region", { name: "This month" }); await expect(month).toContainText("R89.50"); await expect(page.getByText("From 1 paying member")).toBeVisible();
    await expect(member.getByRole("link", { name: "View membership", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Record money" }).click(); await box.getByRole("radio", { name: "I spent" }).click(); await box.getByLabel("Amount").fill("20"); await box.getByLabel("What for").fill("Hosting"); await box.getByRole("button", { name: "Save" }).click(); await expect(page.getByText("R69.50 left over")).toBeVisible();
    await page.getByRole("tab", { name: "Who's on what" }).click(); await page.getByRole("button", { name: /^Paying/ }).click(); await expect(page.getByRole("button", { name: /member@fitx.test/ })).toContainText("R89.50/mo");
    await page.getByRole("tab", { name: "Money book" }).click(); const saved = page.waitForEvent("download"); await page.getByRole("button", { name: "Download" }).click(); const csv = await readFile((await (await saved).path())!, "utf8"); expect(csv).toContain(",-20.00,"); expect(csv).toContain("Alex Member,Pro,1");
    await page.getByRole("button", { name: /^Cancel payment of R89.50/ }).click(); await page.getByRole("button", { name: "Cancel entry" }).click(); await expect(page.getByText("Payment, EFT, cancelled")).toBeVisible();
    await page.getByRole("tab", { name: "Overview" }).click(); await expect(month).toContainText("R0"); await expect(page.getByText("Nobody is paying yet")).toBeVisible();
    await page.getByRole("tab", { name: "Plans and prices" }).click(); const pro = page.getByRole("region", { name: "Pro plan" }); await pro.getByLabel("Price each month").fill("120"); await expect(pro).toContainText("R1,200 a year"); await page.getByRole("radio", { name: "9 months" }).click(); await expect(pro).toContainText("R1,080 a year");
    await page.getByRole("button", { name: "Publish prices" }).click(); await member.goto("/membership"); await expect(member.getByRole("region", { name: "Pro plan" })).toContainText("R120 / month"); await expect(member.getByRole("region", { name: "Pro plan" })).toContainText("R1,080 a year");
  } finally { await other.close(); }
});
test("members pay in Kilojoy's own checkout, get an open plan, and can stop it", async ({ page }) => {
  const ref = "fitx-0a1b2c3d-1111-4222-8333-444455556666", asked: Record<string, unknown>[] = []; let mine: Record<string, unknown> = { open: true, test: true, ways: ["capitec_pay", "google_pay", "apple_pay"], sub: null };
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { recipes: { mode: "premium", requiredPlan: "plus" } } }));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "memberAccess", identities.member), { plan: "free", features: [], expiresAt: null, trialStartedAt: null, updatedAt: Timestamp.now(), updatedBy: identities.admin }));
  await page.route("**/rpc/fitx_pay_mine", route => route.fulfill({ json: mine }));
  // A stand-in for Paystack's secure window that speaks the same messages.
  await page.route("https://checkout.paystack.com/**", route => route.fulfill({ contentType: "text/html", body: `<body style="background:#fff"><button id="pay">Pay test</button><button id="shut">Close test</button><script>const say = (event, data) => parent.postMessage({ event, data }, "*"); addEventListener("message", e => { if (e.data && e.data.type === "inline:url") say("loaded:transaction", { id: 1, customer: {}, accessCode: e.data.params.accessCode }); }); pay.onclick = () => say("success", { reference: "${ref}", status: "success" }); shut.onclick = () => say("close"); say("loaded:checkout");</script>` }));
  await page.route("**/functions/v1/paystack", route => { const body = route.request().postDataJSON(); asked.push(body); if (body.action === "checkout") return route.fulfill({ json: { url: `${new URL(page.url()).origin}/?trxref=${ref}&reference=${ref}`, code: "abc123", reference: ref } }); if (body.action === "confirm") { mine = { ...mine, sub: { plan: "plus", months: 12, cents: 99000, status: "active", next: "2027-12-24T10:00:00Z", card: "visa ending 4081" } }; return route.fulfill({ json: { status: "paid" } }); } mine = { ...mine, sub: { ...(mine.sub as object), status: "non-renewing" } }; return route.fulfill({ json: { stopped: 1 } }); });
  await login(page, "member"); await page.goto("/membership");
  await page.getByRole("radio", { name: /^Yearly, 2 months free/ }).click(); const pro = page.getByRole("region", { name: "Pro plan" }); await expect(pro).toContainText("R990 / year"); await expect(pro).toContainText("R82.50 a month");
  await pro.getByRole("link", { name: "Get Pro" }).click(); await expect(page.getByRole("heading", { name: "Get Pro" })).toBeVisible(); const order = page.getByRole("region", { name: "Your order" }), form = page.getByRole("region", { name: "Payment" });
  await expect(order).toContainText("R990"); await expect(order).toContainText("You save R198 on a year"); await expect(order).toContainText("then every year"); await expect(form).toContainText("Test mode"); await expect(form.getByRole("radio", { name: /^Apple Pay/ })).toHaveCount(0);
  await form.getByRole("radio", { name: /^Capitec Pay/ }).click(); await expect(form).toContainText("Capitec Pay can't renew by itself"); await expect(order).toContainText("Nothing renews"); await page.screenshot({ path: "test-results/checkout.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await page.screenshot({ path: "test-results/checkout-phone.png", fullPage: true }); await page.setViewportSize({ width: 1440, height: 1000 });
  await form.getByRole("radio", { name: /^Card/ }).click(); await form.getByRole("button", { name: "Pay R990" }).click(); const paystack = page.frameLocator('iframe[id^="inline-checkout"]');
  await expect(async () => { await paystack.getByRole("button", { name: "Close test" }).click({ timeout: 1000 }); await expect(form.getByRole("alert")).toBeVisible({ timeout: 1000 }); }).toPass(); await expect(form.getByRole("alert")).toContainText("You weren't charged"); expect(page.url()).toContain("/membership/checkout");
  await form.getByRole("button", { name: "Pay R990" }).click();
  // A frame that was just shown again drops clicks until it has painted.
  await expect(async () => { await paystack.getByRole("button", { name: "Pay test" }).click({ timeout: 1000 }); await expect(page).toHaveURL(/paid=/, { timeout: 1000 }); }).toPass();
  await expect(page.getByText("Payment received. Your plan is open.")).toBeVisible(); expect(asked).toMatchObject([{ action: "checkout", plan: "plus", months: 12, once: false, way: "card", cents: 99000, back: `${new URL(page.url()).origin}/` }, { action: "confirm", reference: ref }]);
  const card = page.getByRole("region", { name: "Your plan", exact: true }); await expect(card).toContainText("R990 every year"); await expect(card).toContainText("Visa ending 4081"); await page.screenshot({ path: "test-results/plan-paying.png", fullPage: true });
  await page.goto("/membership/checkout?plan=plus&yearly=1"); await expect(page.getByText("You already pay for Pro every year")).toBeVisible(); await page.getByRole("link", { name: "See my plan" }).click();
  await page.setViewportSize({ width: 390, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await card.getByRole("button", { name: "Stop renewing" }).click(); await page.getByRole("alertdialog").getByRole("button", { name: "Stop renewing" }).click(); await expect(card).toContainText("Pro won't renew");
  await page.setViewportSize({ width: 1440, height: 1000 }); mine = { open: true, test: true, ways: ["eft"], sub: null }; await page.goto("/membership/checkout?plan=pro"); await page.getByRole("radio", { name: /^Instant EFT/ }).click(); await page.getByRole("button", { name: "Pay R199" }).click(); await expect(async () => { await paystack.getByRole("button", { name: "Close test" }).click({ timeout: 1000 }); await expect(page).toHaveURL(new RegExp(`paid=${ref}`), { timeout: 1000 }); }).toPass();
  mine = { open: false, test: true, ways: [], sub: null }; await page.goto("/membership/checkout?plan=plus"); await expect(page.getByRole("region", { name: "Pro plan" }).getByRole("link", { name: "Ask about Pro" })).toBeVisible();
});
test("the plan card says the same thing as the plans, in every state", async ({ page }) => {
  let mine: Record<string, unknown> = { open: true, test: false, ways: ["capitec_pay", "eft"], sub: null }; await page.route("**/rpc/fitx_pay_mine", route => route.fulfill({ json: mine }));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { recipes: { mode: "premium", requiredPlan: "plus" }, library: { mode: "premium", requiredPlan: "pro" } } }));
  const give = (plan: string, days: number | null, trial: number | null) => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "memberAccess", identities.member), { plan, features: [], expiresAt: days === null ? null : Timestamp.fromMillis(Date.now() + days * 864e5), trialStartedAt: trial === null ? null : Timestamp.fromMillis(Date.now() - trial * 864e5), updatedAt: Timestamp.now(), updatedBy: identities.admin }));
  const card = page.getByRole("region", { name: "Your plan", exact: true }), plan = (name: string) => page.getByRole("region", { name: `${name} plan`, exact: true });
  await give("free", null, 3); await login(page, "member"); await page.goto("/membership"); await expect(card).toContainText("Premium trial"); await expect(card).toContainText("11 of 14"); await expect(plan("Premium").getByRole("link", { name: "Get Premium" })).toBeVisible(); await page.screenshot({ path: "test-results/plan-trial.png", fullPage: true });
  // Someone who pays during the trial sees what they pay for, never that they are about to lose it.
  mine = { ...mine, sub: { plan: "pro", months: 1, cents: 19900, status: "active", next: "2027-01-24T10:00:00Z", card: "visa ending 4081" } }; await give("pro", 60, 3); await page.reload(); await expect(card).toContainText("R199 every month"); await expect(card).toContainText("24 Jan 2027"); await expect(card).not.toContainText("trial"); await expect(plan("Premium").getByText("Your plan").first()).toBeVisible(); await expect(plan("Pro")).toContainText("Stop renewing Premium to move to Pro"); await expect(plan("Pro").getByRole("link")).toHaveCount(0); await page.goto("/membership/checkout?plan=plus"); await expect(page).toHaveURL(/membership$/); await expect(card).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await page.screenshot({ path: "test-results/plan-phone.png", fullPage: true }); await page.setViewportSize({ width: 1440, height: 1000 });
  mine = { ...mine, sub: { ...(mine.sub as object), status: "attention" } }; await page.goto("/dashboard"); await expect(page.getByText("Your Premium payment didn't go through")).toBeVisible(); await page.getByRole("link", { name: "Pay again" }).click(); await expect(card).toContainText("Your last payment didn't go through"); await card.getByRole("link", { name: "Pay again" }).click(); await expect(page.getByRole("button", { name: "Pay R199" })).toBeVisible(); await expect(page.getByRole("region", { name: "Payment" })).toContainText("This replaces the payment that failed"); await page.goto("/membership");
  mine = { ...mine, sub: null }; await give("plus", 20, null); await page.reload(); await expect(card).toContainText("Pro won't renew"); await expect(plan("Pro").getByRole("link", { name: "Renew Pro" })).toBeVisible(); await expect(plan("Premium").getByRole("link", { name: "Switch to Premium" })).toBeVisible();
  await give("free", null, null); await page.reload(); await expect(card).toContainText("Free"); await expect(card).toContainText("Yours to keep"); await expect(page.getByRole("region", { name: "Ways to pay" })).toContainText("Capitec Pay");
});
test("an administrator picks who can try test payments", async ({ page }) => {
  await page.route("**/rpc/fitx_pay_admin", async route => { const response = await route.fetch(); return route.fulfill({ json: { ...await response.json(), key: "test" } }); });
  await login(page, "admin"); await page.goto("/admin/money?tab=connect"); const testers = page.getByRole("region", { name: "Testers" });
  await testers.getByLabel("Add a tester").selectOption(identities.member); await expect(testers.getByRole("button", { name: /^Remove/ })).toBeVisible(); await expect(testers).not.toContainText("Nobody is on the list"); await expect(page.getByText("The list could not be saved", { exact: false })).toHaveCount(0);
  await expect(page.getByText(/can now try paying/)).toBeVisible();
  await testers.getByRole("button", { name: /^Remove/ }).click(); await expect(testers).toContainText("Nobody is on the list"); await page.getByRole("button", { name: "Undo" }).click(); await expect(testers.getByRole("button", { name: /^Remove/ })).toBeVisible();
  await testers.getByRole("button", { name: /^Remove/ }).click(); await expect(testers.getByRole("button", { name: /^Remove/ })).toHaveCount(0);
  const ways = page.getByRole("region", { name: "Ways to pay" }); await expect(ways.getByRole("switch", { name: "Card" })).toBeDisabled(); await expect(ways.getByRole("switch", { name: "Google Pay" })).toBeChecked(); await ways.getByRole("switch", { name: "Google Pay" }).click(); await expect(ways.getByRole("switch", { name: "Google Pay" })).not.toBeChecked(); await page.screenshot({ path: "test-results/ways.png", fullPage: true }); await page.reload(); await expect(ways.getByRole("switch", { name: "Capitec Pay" })).toBeChecked(); await expect(ways.getByRole("switch", { name: "Google Pay" })).not.toBeChecked();
});
test("a plan that won't renew is counted down on Today", async ({ page }) => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { recipes: { mode: "premium", requiredPlan: "plus" } } }));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "memberAccess", identities.member), { plan: "plus", features: [], expiresAt: Timestamp.fromMillis(Date.now() + 3 * 864e5), trialStartedAt: null, updatedAt: Timestamp.now(), updatedBy: identities.admin }));
  await login(page, "member"); await expect(page.getByText(/^Your Pro plan ends on/)).toBeVisible(); await page.getByRole("link", { name: "Renew Pro" }).click(); await expect(page).toHaveURL(/membership/);
});
test("the team page adds, changes and removes people, and opens one member", async ({ page, browser }) => {
  test.setTimeout(90000); await login(page, "admin"); await page.goto("/admin/users"); const other = await browser.newContext(), member = await other.newPage();
  try {
    await page.getByRole("button", { name: /member@fitx.test/ }).click(); const sheet = page.getByRole("dialog"); await expect(sheet.getByRole("region", { name: "Plan" })).toContainText("Free"); await expect(sheet.getByRole("region", { name: "About them" })).not.toContainText("Loading"); await expect(sheet.getByText(/could not load/)).toHaveCount(0);
    await sheet.getByRole("button", { name: "Suspend" }).click(); await page.getByRole("alertdialog").getByRole("button", { name: "Suspend" }).click(); await expect(sheet.getByText("Suspended", { exact: true })).toBeVisible(); await sheet.getByRole("button", { name: "Let them back in" }).click(); await expect(sheet.getByRole("button", { name: "Suspend" })).toBeVisible();
    await expect(sheet.getByRole("region", { name: "Lately" })).toBeVisible(); await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: /^Team/ }).click(); await expect(page.getByRole("region", { name: "Coach" })).toContainText("coach@fitx.test"); await page.screenshot({ path: "test-results/team.png", fullPage: true });
    await page.getByRole("button", { name: "Add someone" }).click(); const add = page.getByRole("dialog"); await add.getByLabel("Who").fill("member2"); await add.getByRole("button", { name: /member2@fitx.test/ }).click(); await add.getByRole("radio", { name: /^Analyst/ }).click(); await add.getByRole("button", { name: "Send invitation" }).click(); await expect(add).toHaveCount(0);
    await login(member, "member2"); await expect(member.getByText("Join the team", { exact: true })).toBeVisible(); await member.getByRole("button", { name: "Accept", exact: true }).click();
    const analysts = page.getByRole("region", { name: "Analyst" }); await expect(analysts).toContainText("member2@fitx.test"); await analysts.getByRole("button", { name: /member2@fitx.test/ }).click();
    await sheet.getByRole("button", { name: "Change role" }).click(); await sheet.getByRole("radio", { name: /^Coach/ }).click(); await sheet.getByRole("button", { name: "Save role" }).click(); await expect(page.getByRole("region", { name: "Coach", exact: true, includeHidden: true }).first()).toContainText("member2@fitx.test");
    await sheet.getByRole("button", { name: "Take off the team" }).click(); await page.getByRole("alertdialog").getByRole("button", { name: "Take off the team" }).click(); await page.goto("/admin/users"); await expect(page.getByRole("button", { name: /member2@fitx.test/ })).toBeVisible();
    await page.goto("/admin/users?show=staff"); await page.getByRole("button", { name: /admin@fitx.test/ }).click(); await expect(sheet.getByRole("button", { name: /Delete|Suspend|Change role/ })).toHaveCount(0);
  } finally { await other.close(); }
});
test("the activity trail groups a visit, counts repeats and gathers the same fault", async ({ page }) => {
  await env.withSecurityRulesDisabled(async ctx => { const add = (id: string, userId: string, action: string, minutes: number, meta: object = {}) => setDoc(doc(ctx.firestore(), "activityLogs", id), { userId, userEmail: "x@fitx.test", action, meta, createdAt: Timestamp.fromMillis(Date.now() - minutes * 6e4) });
    for (const i of [1, 2, 3]) await add(`m${i}`, identities.member, "meal.log", i / 10); await add("f1", identities.member, "app.error", 1, { message: "Chart exploded", page: "/progress" }); await add("f2", identities.member2, "app.error", 1, { message: "Chart exploded", page: "/progress" }); await add("t1", identities.admin, "admin.role.change", 1, { uid: identities.member, role: "coach" }); });
  await login(page, "admin"); await page.goto("/admin/activity");
  await expect(page.getByText("Logged food 3 times")).toBeVisible(); await page.screenshot({ path: "test-results/activity.png", fullPage: true });
  await page.getByRole("tab", { name: /^Faults/ }).click(); const fault = page.getByRole("listitem").filter({ hasText: "Chart exploded" }).first(); await expect(fault).toContainText("2 people, 2 times"); await fault.getByRole("button", { name: "Alex Member" }).click(); await expect(page.getByText("Only Alex Member")).toBeVisible();
  await page.getByRole("tab", { name: "Team changes" }).click(); await expect(page.getByText("Made Alex Member a coach")).toBeVisible(); await page.getByRole("link", { name: "Open", exact: true }).click(); await expect(page.getByRole("dialog").getByRole("heading", { name: "Alex Member" })).toBeVisible();
});
test("feature access says who would lose a feature before anything is published", async ({ page }) => {
  await login(page, "admin"); await page.goto("/admin/features");
  await page.getByRole("radiogroup", { name: "Who gets Nutrition" }).getByRole("radio", { name: "Premium" }).click();
  await expect(page.getByRole("status", { name: "Who this affects" })).toContainText("2 members will lose Nutrition"); await expect(page.getByRole("listitem", { name: "Recipes" })).toContainText("Needs Premium, because Nutrition does");
  await page.getByRole("button", { name: "Discard" }).click(); await expect(page.getByText("This is what members have now", { exact: true })).toBeVisible();
});
test("coach records a real check-in for an assigned member", async ({
  page,
}) => {
  await login(page, "coach");
  await page.goto("/admin/coaching");
  await page.getByRole("button", { name: /Alex Member/ }).click();
  await page.getByRole("tab", { name: "Check-ins", exact: true }).click();
  await page
    .getByLabel("New check-in", { exact: true })
    .fill("Keep your next workout focused on controlled form.");
  await page
    .getByRole("button", { name: "Save check-in", exact: true })
    .click();
  await expect(
    page
      .getByRole("article")
      .getByText("Keep your next workout focused on controlled form.", {
        exact: true,
      }),
  ).toBeVisible();
  await page.screenshot({
    path: "test-results/coach-check-in.png",
    fullPage: true,
  });
});
test("member recovers a workout offline and syncs completion once on reconnect", async ({
  page,
  context,
}) => {
  await login(page, "member");
  await page.goto("/workout-planner");
  await expect(
    page.getByText("Offline strength session", { exact: true }),
  ).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  const card = page
    .locator("div.glass-card")
    .filter({
      has: page.getByText("Offline strength session", { exact: true }),
    })
    .last();
  await card.getByRole("button", { name: /Start/ }).click();
  await expect(page).toHaveURL(/\/workout-session$/);
  await expect(
    page.getByRole("heading", { name: "Bodyweight squat", exact: true }),
  ).toBeVisible();
  await context.setOffline(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Bodyweight squat", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText(/where you left it/),
  ).toBeVisible();
  // Complete the set, then use the session's finish control.
  await page.getByRole("button", { name: /Complete set 1/ }).click();
  await page.getByRole("button", { name: /Finish workout/ }).click();
  await expect(page.getByText(/Workout saved offline/)).toBeVisible();
  await context.setOffline(false);
  await expect.poll(workoutLogCount, { timeout: 20000 }).toBe(1);
  await expect(page.getByText("All synced", { exact: true })).toBeVisible();
  await page.reload();
  await expect.poll(workoutLogCount, { timeout: 20000 }).toBe(1);
});

test("focused workout controls preserve edits, rest, pause and responsive recovery", async ({ page }) => {
  test.setTimeout(90000);
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), "users", identities.member, "workoutPlans", "focus-plan"), {
      name: "Focus strength session", createdAt: Timestamp.now(), exercises: [
        { name: "Bodyweight squat", target: "quads", equipment: "body weight", sets: 2, reps: 10, restSeconds: 60, instructions: ["Keep your movement controlled."] },
        { name: "Barbell bench press", target: "pectorals", equipment: "barbell", sets: 2, reps: 8, restSeconds: 0 },
      ],
    });
    await setDoc(doc(ctx.firestore(), "users", identities.member, "workoutLogs", "last-bench"), { date: Timestamp.fromMillis(Date.now() - 3 * 864e5), planName: "Push", duration: 600, totalVolume: 960, exercises: [{ name: "Barbell Bench Press", sets: [{ weight: 60, reps: 8, completed: true }, { weight: 62.5, reps: 6, completed: true }] }] });
  });
  await login(page, "member"); await page.goto("/workout-planner");
  await page.locator("div.glass-card").filter({ has: page.getByText("Focus strength session", { exact: true }) }).last().getByRole("button", { name: /Start/ }).click();
  await expect(page.getByRole("heading", { name: "Bodyweight squat", exact: true })).toBeVisible();
  const done = page.getByRole("progressbar", { name: "Sets completed" }), clock = page.getByRole("button", { name: "Pause session timer" }), restLeft = page.getByLabel("Rest time remaining", { exact: true });
  await page.getByRole("button", { name: "Turn voice coach off" }).click(); await page.getByRole("button", { name: "Add weight" }).click();
  await page.getByLabel("Reps for set 1", { exact: true }).fill("12"); await page.getByLabel("Weight for set 1", { exact: true }).fill("22,5");
  await page.getByRole("button", { name: "Complete set 1", exact: true }).click();
  await expect(page.getByLabel("Rest timer", { exact: true })).toBeVisible(); await expect(done).toHaveAttribute("aria-valuenow", "1");
  await expect(page.getByLabel("Weight for set 2", { exact: true })).toHaveValue("22.5");
  await page.getByRole("button", { name: "Edit completed set 1", exact: true }).click(); await page.getByLabel("Reps for set 1", { exact: true }).fill("11"); await page.getByRole("button", { name: "Save set 1", exact: true }).click();
  await expect(done).toHaveAttribute("aria-valuenow", "1"); await expect(page.getByRole("button", { name: "Edit completed set 1", exact: true })).toContainText("22.5 × 11");
  await page.getByRole("button", { name: "15 seconds more" }).click(); await expect.poll(() => restLeft.textContent()).toMatch(/^1:/);
  await clock.click(); await expect(page.getByRole("dialog")).toBeVisible();
  const before = [await page.locator(".session-clock span").textContent(), await page.locator(".session-rest strong").textContent()]; await page.waitForTimeout(1600);
  expect([await page.locator(".session-clock span").textContent(), await page.locator(".session-rest strong").textContent()]).toEqual(before);
  await page.getByRole("button", { name: "Resume workout", exact: true }).click(); await page.getByRole("button", { name: "Skip rest", exact: true }).click(); await expect(restLeft).toHaveCount(0);
  await page.getByRole("button", { name: "Add set", exact: true }).click(); await expect(page.getByRole("button", { name: "Go to set 3", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Remove last set", exact: true }).click(); await expect(page.getByRole("button", { name: "Go to set 3", exact: true })).toHaveCount(0);
  await page.locator(".session-notes summary").click(); await page.getByLabel("How did this exercise feel?", { exact: true }).fill("Controlled form. Keep this weight next time.");
  await expect(page.getByText("Keep your movement controlled.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Next exercise", exact: true }).click(); await expect(page.getByRole("heading", { name: "Barbell bench press", exact: true })).toBeVisible();
  // Starts from last time, with the plates worked out.
  await expect(page.getByLabel("Weight for set 1", { exact: true })).toHaveValue("60"); await expect(page.getByText("Last time, 3 days ago: 60 kg × 8")).toBeVisible(); await expect(page.locator(".session-load")).toContainText("20 on each side"); await expect(page.locator("[data-gear=barbell]")).toBeVisible();
  await page.getByRole("button", { name: "More, Weight for set 1" }).click(); await expect(page.locator(".session-load")).toContainText("20 + 1.25 on each side"); await page.getByRole("button", { name: "Less, Weight for set 1" }).click();
  await page.screenshot({ path: "test-results/workout-session-desktop.png" });
  await page.getByRole("button", { name: "Previous exercise", exact: true }).click(); await expect(page.getByLabel("How did this exercise feel?", { exact: true })).toHaveValue("Controlled form. Keep this weight next time.");
  for (const width of [390, 320]) { await page.setViewportSize({ width, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `fits ${width}px`).toBe(true); }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: /View form guide/ }).click(); await expect(page.getByRole("dialog").getByText("Keep your movement controlled.", { exact: true })).toBeVisible(); await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Complete set 2", exact: true }).click(); await expect(page.getByText("That's this one done.")).toBeVisible(); await page.screenshot({ path: "test-results/workout-session-mobile-rest.png" });
  await page.getByRole("button", { name: "Next: Barbell bench press" }).click(); await page.screenshot({ path: "test-results/workout-session-mobile.png" });
  await page.getByRole("button", { name: "Save draft and leave workout" }).click();
  // Another plan must not quietly throw away what was logged.
  await page.locator("div.glass-card").filter({ has: page.getByText("Offline strength session", { exact: true }) }).last().getByRole("button", { name: /Start/ }).click();
  await expect(page.getByRole("alertdialog")).toContainText("2 logged sets"); await page.getByRole("button", { name: "Go back to Focus strength session", exact: true }).click(); await expect(done).toHaveAttribute("aria-valuenow", "2");
  await page.getByRole("button", { name: "Save draft and leave workout" }).click(); await page.getByRole("button", { name: "Switch to light mode" }).click();
  await page.getByRole("button", { name: "Resume workout", exact: true }).click(); await expect(page.getByLabel("Weight for set 1", { exact: true })).toHaveValue("60");
  await page.emulateMedia({ reducedMotion: "reduce" }); await page.screenshot({ path: "test-results/workout-session-mobile-light.png" });
  await page.getByRole("button", { name: "Save draft and leave workout" }).click(); await page.getByRole("button", { name: "Discard", exact: true }).click(); await page.getByRole("button", { name: "Discard workout", exact: true }).click(); await expect(page.getByRole("region", { name: "Workout in progress" })).toHaveCount(0);
});

test("coach shares client programmes and group classes with live member feedback", async ({ page, browser }) => {
  test.setTimeout(120000);
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), "users", "fixture-second-client"), { name: "Casey Member" });
    await setDoc(doc(ctx.firestore(), "coachAssignments", "fixture-second-assignment"), { coachId: identities.coach, memberId: "fixture-second-client", memberName: "Casey Member", goal: "Build consistency", status: "active" });
  });
  await login(page, "coach");
  await page.goto("/admin/coaching");
  await page.getByRole("button", { name: /Alex Member/ }).click();
  await page.getByLabel("Programme title", { exact: true }).fill("Home strength together");
  await page.getByLabel("Instructions & what to bring", { exact: true }).fill("Warm up and use a controlled range of motion.");
  await page.getByLabel("Exercise 1", { exact: true }).fill("Bodyweight squat");
  await page.getByLabel("Sets for exercise 1", { exact: true }).fill("1");
  await page.getByLabel("Rest (sec) for exercise 1", { exact: true }).fill("0");
  await page.getByRole("button", { name: "Share programme", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Home strength together", exact: true })).toBeVisible();
  const memberContext = await browser.newContext();
  const member = await memberContext.newPage();
  try {
    await login(member, "member");
    await member.goto("/coaching");
    const home = member.getByRole("article").filter({ has: member.getByRole("heading", { name: "Home strength together", exact: true }) });
    await expect(home).toBeVisible();
    await home.getByRole("button", { name: "Save to training", exact: true }).click();
    await expect(member.getByText("Added to your training plans.", { exact: true })).toBeVisible();
    await home.getByRole("button", { name: "Start workout", exact: true }).click();
    await expect(member.getByRole("heading", { name: "Bodyweight squat", exact: true })).toBeVisible();
    await member.getByRole("button", { name: "Complete set 1", exact: true }).click();
    await member.getByRole("button", { name: "Finish workout", exact: true }).click();
    await expect(member.getByRole("heading", { name: "Another session in the books.", exact: true })).toBeVisible();
    await member.goto("/coaching");
    await home.locator("summary").click();
    await home.getByLabel("How is this programme going?", { exact: true }).fill("Home session done. Please add a variation next time.");
    await home.getByRole("button", { name: "Mark complete", exact: true }).click();
    await expect(page.getByText("Member marked complete", { exact: true })).toBeVisible();
    await expect(page.getByText("Home session done. Please add a variation next time.", { exact: true })).toBeVisible();
    await page.locator(".coach-compose summary").click();
    await page.getByRole("button", { name: "Gym / online class", exact: true }).click();
    await page.getByLabel("Programme title", { exact: true }).fill("Saturday home class");
    await page.getByLabel("Instructions & what to bring", { exact: true }).fill("Bring water and a mat. We will train together online.");
    await page.getByLabel("Class date & time", { exact: true }).fill("2026-12-12T09:00");
    await page.getByLabel("Online class link (optional)", { exact: true }).fill("https://example.org/fitx-class");
    await page.getByLabel("Casey Member", { exact: true }).check();
    await page.getByRole("button", { name: "Share programme", exact: true }).click();
    await expect(member.getByRole("heading", { name: "Saturday home class", exact: true })).toBeVisible();
    await expect(member.getByRole("link", { name: /Open class link/ })).toHaveAttribute("href", "https://example.org/fitx-class");
    await env.withSecurityRulesDisabled(async ctx => {
      const { getDocs, collection } = await import("firebase/firestore");
      const [first, second] = await Promise.all([getDocs(collection(ctx.firestore(), "coachAssignments", "fixture-assignment", "programmes")), getDocs(collection(ctx.firestore(), "coachAssignments", "fixture-second-assignment", "programmes"))]);
      const classPlan = first.docs.find(doc => doc.data().title === "Saturday home class");
      expect(classPlan).toBeDefined(); expect(second.docs.some(doc => doc.id === classPlan?.id)).toBe(true);
      expect((await getDoc(doc(ctx.firestore(), "memberAccess", identities.member))).data()?.plan).toBe("free");
    });
    await page.getByRole("button", { name: "Nutrition plan", exact: true }).click();
    await page.getByLabel("Programme title", { exact: true }).fill("Balanced meal guidance");
    await page.getByLabel("Meals, portions & daily guidance", { exact: true }).fill("Include vegetables with lunch and dinner. Use the portions we agreed.");
    await page.getByRole("button", { name: "Share programme", exact: true }).click();
    await expect(member.getByText("Include vegetables with lunch and dinner. Use the portions we agreed.", { exact: true })).toBeVisible();
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { nutrition: { mode: "disabled" } } }));
    await expect(member.getByText("Include vegetables with lunch and dinner. Use the portions we agreed.", { exact: true })).toHaveCount(0);
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: {} }));
    await expect(member.getByText("Include vegetables with lunch and dinner. Use the portions we agreed.", { exact: true })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await member.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: "test-results/coach-programmes-desktop.png", fullPage: true });
    await member.screenshot({ path: "test-results/member-coaching-desktop.png", fullPage: true });
    await member.setViewportSize({ width: 390, height: 844 });
    await member.getByRole("button", { name: "Switch to light mode" }).click();
    await member.screenshot({ path: "test-results/member-coaching-mobile-light.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    expect(await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: "test-results/coach-programmes-mobile.png", fullPage: true });
    await page.getByRole("button", { name: "Withdraw Home strength together", exact: true }).click();
    await expect(member.getByRole("heading", { name: "Home strength together", exact: true })).toHaveCount(0);
  } finally { await memberContext.close(); }
});

test("member features keep working in desktop, mobile and light mode", async ({ page }) => {
  test.setTimeout(120000);
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  await page.route("**/functions/v1/catalog", route => route.fulfill({ json: { data: String(route.request().postDataJSON()?.action).startsWith("recipes") ? { results: [], totalResults: 0 } : [] } }));
  await login(page, "member");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Alex");
  await expect(page.getByRole("heading", { name: "A tip for today", exact: true })).toBeVisible();
  await expect(page.locator(".member-content-stagger > *").last()).toHaveCSS("opacity", "1");
  await expect(page.getByRole("region", { name: "Your week", exact: true })).not.toContainText("—");
  await page.screenshot({ path: "test-results/member-today-desktop.png", fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: "test-results/member-today-mobile.png", fullPage: true });
  await page.getByRole("button", { name: "Switch to light mode" }).click();
  for (const path of ["/workout-planner", "/nutrition", "/progress", "/records", "/rewards", "/calendar", "/library", "/coaching", "/recipes", "/meal-planner", "/grocery-list", "/exercise-library", "/settings", "/support", "/membership"]) {
    await page.goto(path);
    await expect(page.locator(".member-shell").first()).toBeVisible();
    await expect(page.locator("main h1").first()).toBeVisible();
    await expect(page.getByText("We couldn't verify access.")).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${path} should fit the phone`).toBe(true);
  }
  await page.getByRole("button", { name: "More member features" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: "Grocery list" })).toBeVisible();
  await page.getByRole("dialog").getByRole("link", { name: "Grocery list" }).click();
  await expect(page).toHaveURL(/\/grocery-list$/);
  expect(errors).toEqual([]);
});

test("profile, grocery and nutrition writes survive the UI upgrade", async ({ page }) => {
  await login(page, "member");
  await page.goto("/settings");
  await page.getByPlaceholder("Your name", { exact: true }).fill("Alex Active");
  await page.getByRole("button", { name: "Save Changes", exact: true }).first().click();
  await expect.poll(async () => {
    let name;
    await env.withSecurityRulesDisabled(async ctx => { name = (await getDoc(doc(ctx.firestore(), "users", identities.member, "profile", "data"))).data()?.name; });
    return name;
  }).toBe("Alex Active");
  await page.goto("/grocery-list");
  await page.getByRole("combobox", { name: "Add an item" }).fill("Regression bananas");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Regression bananas", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Regression bananas", { exact: true })).toBeVisible();
  await page.goto("/nutrition");
  await page.getByRole("button", { name: "Add a glass of water" }).click();
  await expect(page.getByText("1 / 8 glasses", { exact: true })).toBeVisible();
  await expect(page.getByText("Diary saved", { exact: true })).toBeVisible();
  await expect.poll(async () => {
    let water;
    await env.withSecurityRulesDisabled(async ctx => { water = (await getDoc(doc(ctx.firestore(), "users", identities.member, "foodLogs", new Date().toISOString().slice(0, 10)))).data()?.water; });
    return water;
  }).toBe(1);
  await page.goto("/dashboard");
  await expect(page.getByText("1 / 8 glasses", { exact: true })).toBeVisible();
});

test("publishing a brand syncs member, team, sign-in and offline app metadata", async ({ page, browser }) => {
  test.setTimeout(90000);
  const memberContext = await browser.newContext();
  const member = await memberContext.newPage();
  await login(member, "member");
  await login(page, "admin");
  await page.goto("/admin/brand");
  await page.getByRole("tab", { name: "Name and logo", exact: true }).click();
  await page.getByLabel("App name", { exact: true }).fill("Pulse Studio");
  await page.getByLabel("Name under the phone icon").fill("Pulse");
  await page.getByLabel("Tagline", { exact: true }).fill("Built for your rhythm.");
  await page.getByLabel("Main logo", { exact: true }).fill("/placeholder.svg");
  await page.getByRole("tab", { name: "Look", exact: true }).click();
  await page.getByLabel("Main colour", { exact: true }).fill("262 65% 53%");
  await page.getByRole("tab", { name: "Words", exact: true }).click();
  await page.getByLabel("Line under the greeting").fill("Keep your own rhythm.");
  await page.getByLabel("Headline", { exact: true }).fill("Find your rhythm.");
  await page.getByRole("tab", { name: "Name and logo", exact: true }).click();
  await expect(page.getByLabel("App name", { exact: true })).toHaveValue("Pulse Studio");
  await page.getByRole("button", { name: "Publish brand", exact: true }).click();
  await expect(page.getByText("Brand published across the app", { exact: true })).toBeVisible();
  await expect(member.getByRole("link", { name: "Pulse Studio home" })).toBeVisible();
  await expect(member.getByText("Keep your own rhythm.", { exact: true })).toBeVisible();
  await expect.poll(() => member.locator(".member-shell").first().evaluate(element => getComputedStyle(element).getPropertyValue("--primary").trim())).toBe("262 65% 53%");
  await expect(member).toHaveTitle("Pulse Studio");
  await page.screenshot({ path: "test-results/brand-studio.png", fullPage: true });
  await member.evaluate(async () => { await navigator.serviceWorker.ready; });
  await member.reload();
  await expect.poll(() => member.evaluate(async () => (await (await fetch("/manifest.webmanifest")).json()).name)).toBe("Pulse Studio");
  await memberContext.setOffline(true);
  await member.reload();
  await expect(member.getByRole("link", { name: "Pulse Studio home" })).toBeVisible();
  await expect(member.getByText("Keep your own rhythm.", { exact: true })).toBeVisible();
  await memberContext.setOffline(false);
  const guest = await browser.newContext();
  const landing = await guest.newPage();
  await landing.goto("/");
  await expect(landing.getByRole("heading", { name: /Find your rhythm/ })).toBeVisible();
  await landing.goto("/auth");
  await expect(landing.getByText("Pulse Studio", { exact: true })).toBeVisible();
  await guest.close();
  await memberContext.close();
});

test("admins disable Nutrition, restore it behind a paywall and grant or revoke membership live", async ({ page, browser }) => {
  test.setTimeout(90000);
  const context = await browser.newContext();
  const member = await context.newPage();
  await login(member, "member");
  await member.goto("/nutrition");
  await login(page, "admin");
  await publishFeatures(page, "Nutrition", "Off");
  await expect(member.getByRole("heading", { name: "Nutrition is currently unavailable." })).toBeVisible();
  await expect(member.getByRole("navigation", { name: "Member navigation", exact: true }).getByRole("link", { name: "Nutrition", exact: true })).toHaveCount(0);
  for (const path of ["/recipes", "/meal-planner", "/grocery-list", "/NUTRITION/", "/n%75trition", "/Recipes/"]) {
    await member.goto(path);
    await expect(member.getByRole("heading", { name: "Nutrition is currently unavailable." })).toBeVisible();
  }
  await member.goto("/nutrition");
  await publishFeatures(page, "Nutrition", "Pro");
  await expect(member.getByRole("link", { name: "View membership", exact: true })).toBeVisible();
  await page.screenshot({ path: "test-results/feature-access.png", fullPage: true });
  await member.screenshot({ path: "test-results/member-paywall.png", fullPage: true });
  await givePlan(page, "Pro");
  await expect(member.getByRole("heading", { name: "Fuel your everyday." })).toBeVisible();
  await endPlan(page);
  await expect(member.getByRole("link", { name: "View membership", exact: true })).toBeVisible();
  await publishFeatures(page, "Nutrition", "Free");
  await expect(member.getByRole("heading", { name: "Fuel your everyday." })).toBeVisible();
  await context.close();
});

test("Nutrition child paywalls cannot be bypassed through embedded tabs", async ({ page }) => {
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { recipes: { mode: "premium", requiredPlan: "pro" }, mealPlanner: { mode: "disabled" }, barcode: { mode: "premium" } } });
    await setDoc(doc(ctx.firestore(), "users", identities.member, "mealPlanEntries", "hidden-meal-fixture"), { date: new Date().toISOString().slice(0, 10), meals: [{ id: 123, title: "Hidden meal-plan fixture" }] });
  });
  await login(page, "member");
  await page.goto("/nutrition");
  await page.getByRole("button", { name: "Recipes · Premium", exact: true }).click();
  await expect(page.getByRole("region", { name: "Recipes access", exact: true })).toBeVisible();
  await expect(page.getByLabel("Search recipes", { exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Meal Plan", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Barcode Scan · Premium", exact: true }).click();
  await expect(page.getByRole("region", { name: "Barcode scanner access", exact: true })).toBeVisible();
  await expect(page.getByPlaceholder("Type UPC/EAN (e.g. 028400064057)")).toHaveCount(0);
  await page.goto("/library");
  await expect(page.getByRole("button", { name: "Meal Plans", exact: true })).toHaveCount(0);
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "Your fitness calendar", exact: true })).toBeVisible();
  await page.getByRole("button", { name: String(new Date().getDate()), exact: true }).click();
  await expect(page.getByText("Meal Plan", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Hidden meal-plan fixture", { exact: true })).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/dashboard");
  expect(await page.locator(".member-today-hero").evaluate(element => getComputedStyle(element, "::after").animationName)).toBe("none");
});

test("member names survive sign-in, preferred greetings sync and weekly targets are editable", async ({ page }) => {
  test.setTimeout(90000);
  const visitedRoutes: string[] = [];
  page.on("framenavigated", frame => { if (frame === page.mainFrame()) visitedRoutes.push(new URL(frame.url()).pathname); });
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), "users", identities.member), { name: "FitX QA" }, { merge: true });
    await setDoc(doc(ctx.firestore(), "users", identities.member, "profile", "data"), { name: "Jamie Morgan" }, { merge: true });
  });
  await login(page, "member");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(", Jamie.");
  await page.goto("/settings");
  await expect(page.getByLabel("Display Name", { exact: true })).toHaveValue("Jamie Morgan");
  await page.getByLabel("Greeting name (optional)", { exact: true }).fill("Jamie");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect.poll(async () => {
    let savedName;
    await env.withSecurityRulesDisabled(async ctx => { savedName = (await getDoc(doc(ctx.firestore(), "users", identities.member, "profile", "data"))).data()?.greetingName; });
    return savedName;
  }).toBe("Jamie");
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(", Jamie.");
  await page.getByRole("link", { name: "Edit weekly training target" }).click();
  await page.getByLabel("Weekly training target", { exact: true }).selectOption("5");
  await page.getByRole("button", { name: "Save Changes", exact: true }).click();
  await expect.poll(async () => {
    let target;
    await env.withSecurityRulesDisabled(async ctx => { target = (await getDoc(doc(ctx.firestore(), "users", identities.member, "profile", "data"))).data()?.daysPerWeek; });
    return target;
  }).toBe(5);
  await page.goto("/dashboard");
  await expect(page.getByRole("region", { name: "Your week", exact: true })).toContainText(/\d \/ 5/);
  await page.getByRole("button", { name: "Account menu", exact: true }).click(); await page.getByRole("menuitem", { name: "Log out", exact: true }).click();
  await expect(page).toHaveURL(/\/(?:auth)?$/);
  await login(page, "member");
  await expect(page.getByRole("heading", { level: 1 })).toContainText(", Jamie.");
  await page.goto("/settings");
  await expect(page.getByLabel("Display Name", { exact: true })).toHaveValue("Jamie Morgan");
  await expect(page.getByLabel("Greeting name (optional)", { exact: true })).toHaveValue("Jamie");
  expect(visitedRoutes).not.toContain("/onboarding");
});

test("team accounts can switch into their own member view and return without changing roles", async ({ page }) => {
  await login(page, "admin");
  await page.locator(".workspace-member-switch").click();
  await expect(page).toHaveURL(/\/dashboard\?view=member$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(", Admin.");
  await expect(page.locator(".member-preview-banner")).toContainText("Administrator preview access");
  const nav = page.getByRole("navigation", { name: "Member navigation", exact: true });
  await nav.getByRole("link", { name: "Training", exact: true }).click();
  await nav.getByRole("link", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?view=member$/);
  await page.locator(".member-preview-banner").getByRole("link", { name: "Back to team workspace" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await page.screenshot({ path: "test-results/admin-colour-upgrade.png", fullPage: true });
});

test("free plans show future prices, save interest live for admins and preserve free access", async ({ page, browser }) => {
  test.setTimeout(90000);
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), "users", identities.member, "foodLogs", new Date().toISOString().slice(0, 10)), { foods: [], water: 2 });
  });
  const memberContext = await browser.newContext();
  const member = await memberContext.newPage();
  await login(member, "member");
  await member.goto("/membership");
  await expect(member.getByRole("region", { name: "Your plan", exact: true })).toContainText("Everything is free");
  await expect(member.getByRole("region", { name: "Free plan", exact: true })).toContainText("Nutrition");
  await expect(member.getByRole("region", { name: "Pro plan", exact: true })).toContainText("R99 / month");
  await expect(member.getByRole("region", { name: "Premium plan", exact: true })).toContainText("R199 / month");
  await member.screenshot({ path: "test-results/membership-desktop.png", fullPage: true });
  await member.getByRole("button", { name: "Notify me about Premium", exact: true }).click();
  await expect(member.getByRole("button", { name: "Interest saved", exact: true })).toBeVisible();
  await login(page, "admin");
  await page.goto("/admin/money?tab=members");
  await page.getByRole("button", { name: /^Asked to be told/ }).click();
  await expect(page.getByRole("button", { name: /member@fitx.test/ })).toContainText("Wants Premium");
  await expect(page.getByRole("button", { name: /member@fitx.test/ })).toContainText("Free");
  await member.reload();
  await expect(member.getByRole("button", { name: "Interest saved", exact: true })).toBeVisible();
  await page.goto("/admin/money?tab=prices");
  await page.getByRole("region", { name: "Pro plan" }).getByLabel("Price each month").fill("89");
  await page.getByRole("region", { name: "Pro plan" }).getByLabel("Still being built (one per line)").fill("Weekly performance insights\nPersonal training recommendations");
  await page.getByRole("button", { name: "Publish prices" }).click();
  await expect(member.getByRole("region", { name: "Pro plan", exact: true })).toContainText("R89 / month");
  await expect(member.getByText("Weekly performance insights", { exact: true })).toBeVisible();
  await member.getByRole("button", { name: "Remove my interest", exact: true }).click();
  await expect(member.getByRole("button", { name: "Notify me about Premium", exact: true })).toBeVisible();
  await member.setViewportSize({ width: 390, height: 844 });
  await member.getByRole("button", { name: "Switch to light mode", exact: true }).click();
  await member.evaluate(() => window.scrollTo(0, 0));
  await member.screenshot({ path: "test-results/membership-mobile-light.png", fullPage: true });
  expect(await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await member.goto("/dashboard");
  await expect(member.getByRole("region", { name: "Today check-in", exact: true })).toBeVisible();
  await expect(member.getByRole("link", { name: "Make time for water: complete", exact: true })).toBeVisible();
  await member.emulateMedia({ reducedMotion: "reduce" });
  expect(await member.locator(".member-hero-ring").evaluate(element => getComputedStyle(element).animationName)).toBe("none");
  await member.screenshot({ path: "test-results/member-today-light.png", fullPage: true });
  await memberContext.close();
});

test("community groups sync chat, collaborative workouts, class bookings and moderation between accounts", async ({ page, browser }) => {
  test.setTimeout(180000);
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { community: { mode: "free" } } }));
  await login(page, "coach"); await page.goto("/admin/community");
  await page.getByRole("button", { name: "Create group", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Group name", { exact: true }).fill("Momentum community");
  await dialog.getByLabel("About this group", { exact: true }).fill("A little encouragement between sessions.");
  await dialog.getByLabel("Alex Member", { exact: true }).check();
  await dialog.getByLabel("Taylor Member", { exact: true }).check();
  await dialog.getByRole("button", { name: "Create group", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Momentum community", exact: true })).toBeVisible();
  const contexts = await Promise.all([browser.newContext(), browser.newContext(), browser.newContext()]);
  const [member, second, mod] = await Promise.all(contexts.map(context => context.newPage()));
  const errors: string[] = [];
  [page, member, second, mod].forEach(surface => surface.on("pageerror", error => errors.push(error.message)));
  try {
    for (const [surface, role] of [[member, "member"], [second, "member2"]] as const) {
      await login(surface, role); await surface.goto("/community?view=groups");
      await surface.getByRole("button", { name: /Momentum community/ }).click();
      await expect(surface.getByRole("heading", { name: "Momentum community", exact: true })).toBeVisible();
    }
    await member.getByLabel("Message your group", { exact: true }).fill("Hello from Alex 💪");
    await expect(page.getByText("Alex is typing…", { exact: true })).toBeVisible();
    await member.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(page.getByText("Hello from Alex 💪", { exact: true })).toBeVisible();
    await expect(second.getByText("Hello from Alex 💪", { exact: true })).toBeVisible();
    await expect(member.getByLabel(/Read by [12] participants?/).first()).toBeVisible();
    await page.getByLabel("Message your group", { exact: true }).fill("Welcome to your group!");
    await page.getByRole("button", { name: "Send message", exact: true }).click();
    const welcome = member.getByRole("article").filter({ has: member.locator(".community-message-text").filter({ hasText: /^Welcome to your group!$/ }) });
    await expect(welcome).toBeVisible();
    await welcome.locator("..").getByRole("button", { name: /Actions for message/ }).click();
    await member.getByRole("button", { name: "React ❤️", exact: true }).click(); await member.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: /React ❤️ to message/ })).toBeVisible();
    await welcome.locator("..").getByRole("button", { name: /Actions for message/ }).click();
    await member.getByRole("button", { name: "Reply", exact: true }).click(); await member.keyboard.press("Escape");
    await member.getByLabel("Message your group", { exact: true }).fill("Ready for our next class 😊");
    await member.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(page.getByText("Ready for our next class 😊", { exact: true })).toBeVisible();
    await member.getByRole("button", { name: "Choose an emoji", exact: true }).click();
    await member.getByRole("button", { name: "Insert 🎉", exact: true }).click(); await member.keyboard.press("Escape");
    await member.getByRole("button", { name: "Send message", exact: true }).click();
    await expect(page.getByText("🎉", { exact: true })).toBeVisible();
    await member.setViewportSize({ width: 375, height: 667 });
    await member.getByRole("button", { name: "Switch to light mode" }).click();
    expect(await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await member.evaluate(() => window.scrollTo(0, 0));
    const composer = await member.getByLabel("Message your group", { exact: true }).boundingBox();
    const bottomNav = await member.getByRole("navigation", { name: "Mobile member navigation", exact: true }).boundingBox();
    expect((composer?.y || 0) + (composer?.height || 0)).toBeLessThanOrEqual(bottomNav?.y || 0);
    await member.screenshot({ path: "test-results/community-chat-mobile.png", fullPage: true });
    for (const surface of [member, second, page]) await surface.getByRole("navigation", { name: "Group sections", exact: true }).getByRole("button", { name: "Activities", exact: true }).click();
    await member.getByRole("button", { name: "Create shared workout", exact: true }).click();
    await member.getByLabel("Activity title", { exact: true }).fill("Our shared strength workout");
    await member.getByLabel("Instructions or message", { exact: true }).fill("A steady session we build together.");
    await member.getByLabel("Exercise 1", { exact: true }).fill("Bodyweight squat");
    await member.getByRole("button", { name: "Share workout draft", exact: true }).click();
    const shared = (surface: Page) => surface.getByRole("article").filter({ has: surface.getByRole("heading", { name: "Our shared strength workout", exact: true }) });
    await expect(shared(second)).toBeVisible();
    await expect(shared(member).getByRole("button", { name: "Start workout" })).toHaveCount(0);
    await shared(second).getByRole("button", { name: "Improve draft", exact: true }).click();
    await second.getByLabel("Instructions or message", { exact: true }).fill("A steady session. Taylor added a warm-up reminder.");
    await second.getByRole("button", { name: "Save changes", exact: true }).click();
    await expect(shared(page).getByText("A steady session. Taylor added a warm-up reminder.", { exact: true })).toBeVisible();
    await shared(page).getByRole("button", { name: "Approve & publish", exact: true }).click();
    await expect(shared(member).getByRole("button", { name: "Start workout", exact: true })).toBeVisible();
    await shared(member).getByRole("button", { name: "Save to training", exact: true }).click();
    await expect(member.getByText("Added to your training plans.", { exact: true })).toBeVisible();
    const today = new Date().toISOString().slice(0, 10);
    async function share(kind: string, title: string, details: string) {
      await page.getByRole("button", { name: "Share activity", exact: true }).click();
      await page.getByLabel("Activity type", { exact: true }).selectOption(kind);
      await page.getByLabel("Activity title", { exact: true }).fill(title);
      await page.getByLabel("Instructions or message", { exact: true }).fill(details);
      if (kind === "class") { await page.getByLabel("Class date and time", { exact: true }).fill(`${today}T18:30`); await page.getByLabel("Online class link (optional)", { exact: true }).fill("https://example.org/community-class"); }
      await page.getByRole("button", { name: "Share with group", exact: true }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await expect(member.getByRole("heading", { name: title, exact: true })).toBeVisible();
    }
    await share("class", "Home mobility together", "Bring your mat and water.");
    const classCard = member.getByRole("article").filter({ has: member.getByRole("heading", { name: "Home mobility together", exact: true }) });
    await classCard.getByRole("button", { name: "Book class", exact: true }).click();
    await expect(page.getByText("1 booked · Alex Member", { exact: true })).toBeVisible();
    await classCard.getByRole("button", { name: "Cancel booking", exact: true }).click();
    await expect(page.getByText("0 booked · Be the first to join", { exact: true })).toBeVisible();
    await classCard.getByRole("button", { name: "Book class", exact: true }).click();
    await classCard.getByRole("button", { name: "Add to Calendar", exact: true }).click();
    await expect(member.getByText("Class reminder added to Calendar. Check the group for schedule updates.", { exact: true })).toBeVisible();
    await member.goto("/calendar");
    await member.getByRole("button", { name: String(new Date().getDate()), exact: true }).click();
    await expect(member.getByText("Home mobility together", { exact: true })).toBeVisible();
    await member.getByRole("link", { name: "View class details", exact: true }).click();
    await expect(member.getByRole("heading", { name: "Home mobility together", exact: true })).toBeVisible();
    await share("nutrition", "Balanced plate guidance", "Include vegetables with lunch and dinner.");
    await share("challenge", "Five days of movement", "Keep a daily movement habit this week.");
    await member.getByRole("button", { name: "Join challenge", exact: true }).click();
    await share("announcement", "Saturday schedule update", "This Saturday’s session starts at 10.");
    await page.screenshot({ path: "test-results/community-activities-coach.png", fullPage: true });
    await member.screenshot({ path: "test-results/community-activities-mobile.png", fullPage: true });
    expect(await member.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await member.getByRole("navigation", { name: "Group sections" }).getByRole("button", { name: "Conversation", exact: true }).click();
    await welcome.locator("..").getByRole("button", { name: /Actions for message/ }).click();
    await member.getByRole("button", { name: "Report privately", exact: true }).click(); await member.keyboard.press("Escape");
    await login(mod, "moderator");
    await expect(mod.getByText("Welcome to your group!", { exact: true })).toBeVisible();
    await mod.getByRole("button", { name: "Remove message & resolve", exact: true }).click();
    await expect(member.getByText("This message was removed.", { exact: true })).toBeVisible();
    await mod.goto("/admin/community"); await mod.getByRole("button", { name: /Momentum community/ }).click();
    await mod.getByRole("navigation", { name: "Group sections" }).getByRole("button", { name: "Members", exact: true }).click();
    await mod.getByRole("button", { name: "Remove Taylor Member from group", exact: true }).click();
    await expect(mod.getByText("Member removed from the group", { exact: true })).toBeVisible();
    await expect(second.getByRole("heading", { name: "Momentum community", exact: true })).toHaveCount(0);
    await expect(second.getByText("Your next chapter starts together.", { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally { await Promise.all(contexts.map(context => context.close().catch(() => {}))); }
});

test("admin Community switch hides menus, blocks links and restores paid access live", async ({ page, browser }) => {
  test.setTimeout(90000);
  const context = await browser.newContext({ viewport: { width: 375, height: 667 } });
  const member = await context.newPage();
  try {
    await login(member, "member");
    await member.getByRole("button", { name: "More member features", exact: true }).click();
    await expect(member.getByRole("dialog").getByRole("link", { name: "Community", exact: true })).toHaveCount(0); await member.keyboard.press("Escape");
    await member.goto("/community");
    await expect(member.getByRole("heading", { name: "Community is currently unavailable.", exact: true })).toBeVisible();
    await login(page, "admin"); await publishFeatures(page, "Community", "Free");
    await expect(member.getByRole("heading", { level: 1, name: "Community", exact: true })).toBeVisible();
    await member.getByRole("button", { name: "More member features", exact: true }).click();
    await expect(member.getByRole("dialog").getByRole("link", { name: "Community", exact: true })).toBeVisible(); await member.keyboard.press("Escape");
    await publishFeatures(page, "Community", "Premium");
    await member.goto("/community"); await expect(member.getByRole("heading", { name: "Train with company", exact: true })).toBeVisible();
    // Free with a coach, and part of a plan without one.
    const coached = (status: string) => env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "coachAssignments", "fixture-assignment"), { status }));
    await member.getByRole("tab", { name: "Coach groups", exact: true }).click(); await expect(member.getByLabel("Search groups", { exact: true })).toBeVisible(); await coached("archived"); await expect(member.getByRole("link", { name: "View membership", exact: true })).toBeVisible();
    await givePlan(page, "Premium");
    await expect(member.getByLabel("Search groups", { exact: true })).toBeVisible();
    await endPlan(page);
    await expect(member.getByRole("link", { name: "View membership", exact: true })).toBeVisible();
    await coached("active"); await expect(member.getByLabel("Search groups", { exact: true })).toBeVisible();
  } finally { await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "coachAssignments", "fixture-assignment"), { status: "active" })); await context.close(); }
});

test("phone Account settings and meal-only Calendar stay within the viewport", async ({ page }) => {
  await env.withSecurityRulesDisabled(async ctx => {
    const { getDocs, collection, deleteDoc } = await import("firebase/firestore");
    const entries = await getDocs(collection(ctx.firestore(), "users", identities.member, "calendarEntries"));
    await Promise.all(entries.docs.map(item => deleteDoc(item.ref)));
    const date = new Date().toISOString().slice(0, 10);
    await setDoc(doc(ctx.firestore(), "users", identities.member, "mealPlanEntries", "overflow-meal"), { date, meals: [{ id: 333, title: "VegetableAndChickenMealWithAnExceptionallyLongUnbrokenNameForNarrowPhones", readyInMinutes: 25 }], nutrients: { calories: 123456, protein: 123456, carbohydrates: 123456, fat: 123456 } });
  });
  await login(page, "member");
  for (const width of [320, 375, 390]) {
    await env.withSecurityRulesDisabled(async ctx => { const { deleteDoc } = await import("firebase/firestore"); await deleteDoc(doc(ctx.firestore(), "users", identities.member, "calendarEntries", "overflow-with-workout")); });
    await page.setViewportSize({ width, height: 667 }); await page.goto("/settings");
    await page.getByRole("button", { name: "Account", exact: true }).click();
    await expect(page.getByRole("button", { name: "Send link", exact: true })).toBeVisible();
    await page.getByRole("button", { name: /Change password/ }).click();
    await page.getByRole("button", { name: /Delete account/ }).click();
    await expect(page.getByPlaceholder("Current password", { exact: true })).toBeVisible();
    await expect(page.getByPlaceholder("Type DELETE to confirm", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Account at ${width}px`).toBe(true);
    const securityButtons = page.getByRole("button", { name: /Send link|Update password|Delete forever/ });
    for (const button of await securityButtons.all()) { const box = await button.boundingBox(); expect(box?.x).toBeGreaterThanOrEqual(0); expect((box?.x || 0) + (box?.width || 0)).toBeLessThanOrEqual(width); }
    if (width === 375) await page.screenshot({ path: "test-results/account-settings-mobile.png", fullPage: true });
    await page.goto("/calendar");
    await page.getByRole("button", { name: String(new Date().getDate()), exact: true }).click();
    await expect(page.getByText("VegetableAndChickenMealWithAnExceptionallyLongUnbrokenNameForNarrowPhones", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Meal-only Calendar at ${width}px`).toBe(true);
    if (width === 375) await page.screenshot({ path: "test-results/meal-calendar-mobile.png", fullPage: true });
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member, "calendarEntries", "overflow-with-workout"), { date: new Date().toISOString().slice(0, 10), planId: "fixture-plan", planName: "Workout with a meal", completed: false }));
    await page.reload(); await page.getByRole("button", { name: String(new Date().getDate()), exact: true }).click();
    await expect(page.getByText("Workout with a meal", { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `Workout and meal Calendar at ${width}px`).toBe(true);
    await expect(page.getByRole("button", { name: "Open member menu" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "More member features", exact: true })).toHaveCount(1);
  }
});

test("a workout asks before finishing early, keeps its rest timer, and saves new records and badges", async ({ page }) => {
  test.setTimeout(90000);
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member2, "workoutPlans", "bar-plan"), {
    name: "Barbell morning", createdAt: Timestamp.now(), exercises: [
      { name: "Barbell row", target: "back", equipment: "barbell", sets: 2, reps: 8, restSeconds: 90 }, { name: "Plank", target: "core", equipment: "body weight", sets: 1, reps: 1, restSeconds: 0 },
    ],
  }));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { community: { mode: "premium", requiredPlan: "pro" } } }));
  await login(page, "member2"); await page.goto("/workout-planner");
  await page.locator("div.glass-card").filter({ has: page.getByText("Barbell morning", { exact: true }) }).last().getByRole("button", { name: /Start/ }).click();
  await page.getByRole("button", { name: "Turn voice coach off" }).click();
  await page.getByLabel("Weight for set 1", { exact: true }).fill("60"); await page.getByRole("button", { name: "Complete set 1", exact: true }).click();
  await expect(page.getByLabel("Weight for set 2", { exact: true })).toHaveValue("60");
  await page.waitForTimeout(1500); await page.reload();
  await expect(page.getByLabel("Rest timer", { exact: true })).toBeVisible(); await expect(page.getByLabel("Weight for set 2", { exact: true })).toHaveValue("60");
  await page.getByRole("button", { name: "Next exercise", exact: true }).click();
  await page.getByRole("button", { name: "Finish workout", exact: true }).click();
  await expect(page.getByRole("alertdialog")).toContainText("2 sets are still open"); await page.getByRole("button", { name: "Keep going", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Plank", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Finish workout", exact: true }).click(); await page.getByRole("button", { name: "Finish anyway", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Another session in the books.", exact: true })).toBeVisible();
  await expect(page.locator(".session-facts")).toContainText("Exercise1"); await page.screenshot({ path: "test-results/workout-finished.png" });
  await expect(page.getByText("New personal record: Barbell row, 60 kg", { exact: true })).toBeVisible();
  await fakeStorage(page); await page.getByRole("button", { name: "Share with the community", exact: true }).click();
  const share = page.getByRole("dialog"); await share.getByLabel("Name others will see").fill("Taylor"); await share.getByRole("button", { name: "Join the community", exact: true }).click();
  await share.getByLabel("Your post", { exact: true }).fill("Heavier than last week"); await expect(share.getByText("Barbell morning")).toBeVisible(); await share.getByRole("button", { name: "Share", exact: true }).click(); await expect(share).toHaveCount(0);
  await page.goto("/community"); const shared = page.getByRole("article", { name: "Post by Taylor" }); await expect(shared).toContainText("Barbell morning"); await expect(shared).toContainText("480 kg");
  await page.getByRole("button", { name: "Your community profile" }).click(); await page.getByRole("button", { name: "Edit profile", exact: true }).click(); await page.getByRole("button", { name: "Leave the community", exact: true }).click(); await page.getByRole("button", { name: "Leave and delete", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Train with company", exact: true })).toBeVisible();
  await page.goto("/records"); await expect(page.getByText("Barbell row", { exact: true })).toBeVisible();
  await page.goto("/rewards"); await expect(page.getByText("First Steps", { exact: true }).first()).toBeVisible(); await expect(page.getByText(/0 of \d+ unlocked/)).toHaveCount(0);
  await page.goto("/workout-planner");
  await page.getByRole("button", { name: "Delete", exact: true }).first().click(); await expect(page.getByRole("alertdialog")).toContainText("Delete Barbell morning?");
  await page.getByRole("button", { name: "Keep it", exact: true }).click(); await expect(page.getByText("Barbell morning", { exact: true })).toBeVisible();
});

test("weights have limits, units convert everything, and Settings shows the sign-up goal", async ({ page }) => {
  await env.withSecurityRulesDisabled(async ctx => {
    const at = (...path: string[]) => doc(ctx.firestore(), "users", identities.member2, path[0], path[1]);
    await setDoc(at("profile", "data"), { goalType: "muscle", daysPerWeek: 5, height: "180", heightUnit: "cm", weight: "80", weightUnit: "kg" }, { merge: true });
    await setDoc(at("workoutLogs", "volume"), { date: Timestamp.now(), planName: "Heavy day", exercises: [], duration: 600, totalVolume: 600 });
  });
  await login(page, "member2");
  await expect(page.getByRole("region", { name: "Your recorded progress", exact: true })).toContainText("80 kg");
  await page.goto("/progress"); await page.getByRole("button", { name: "Log weight", exact: true }).click();
  await page.getByLabel("Weight in kg", { exact: true }).fill("9999"); await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("alert")).toHaveText("Enter a weight between 20 and 650 kg.");
  await page.getByLabel("Weight in kg", { exact: true }).fill("81,5"); await page.getByLabel("Weight in kg", { exact: true }).press("Enter"); await expect(page.getByText("Weight logged!", { exact: true })).toBeVisible();
  await page.goto("/settings?section=prefs"); if (!await page.getByText("Primary Goal", { exact: true }).isVisible()) await page.getByRole("button", { name: "Preferences", exact: true }).click();
  await expect(page.locator("select").filter({ hasText: "Build Muscle" })).toHaveValue("Build Muscle"); await expect(page.locator("select").filter({ hasText: "Sedentary" })).toHaveValue("Very Active");
  await page.getByRole("button", { name: "Imperial (lbs, ft)", exact: true }).click(); await page.getByRole("button", { name: "Save Changes", exact: true }).click(); await expect(page.getByText("Changes saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Body metrics", exact: true }).click(); await expect(page.getByPlaceholder("e.g. 5'10\"")).toHaveValue("5'11\""); await expect(page.getByPlaceholder("e.g. 176")).toHaveValue("176.4");
  await page.goto("/progress"); await expect(page.getByText("2,381 lbs lifted in total", { exact: true })).toBeVisible();
});

test("the meal plan is built from our own recipes, leaves out what it is told to, and fills the grocery list", async ({ page }) => {
  const asked: string[] = [];
  await page.route("**/functions/v1/catalog", route => { asked.push(route.request().postDataJSON().action); return route.fulfill({ json: { data: { results: [] } } }); });
  await page.setViewportSize({ width: 390, height: 844 }); await login(page, "member2"); await page.goto("/nutrition"); await page.getByRole("button", { name: "Meal Plan", exact: true }).click();
  expect(Number(await page.locator('input[type="number"]').first().inputValue())).toBeGreaterThan(2200);
  const make = page.getByRole("button", { name: /Generate Plan|Regenerate/ }), avoid = page.getByLabel("Intolerances");
  // A word it does not know stops the plan instead of being ignored.
  await avoid.fill("penuts"); await make.click(); await expect(page.getByText(/We don't know “penuts”/)).toBeVisible();
  // Making another straight after is fine: there is no daily limit.
  await avoid.fill("peanuts, pork"); for (let i = 0; i < 2; i++) { await make.click(); await expect(page.getByText(/Meal plan generated/).last()).toBeVisible(); await expect(make).toBeEnabled(); }
  const dish = page.getByRole("button", { name: /^Open / }); await expect(dish).toHaveCount(3); await expect(dish.first().locator("svg")).toBeVisible(); await page.waitForTimeout(500); await page.screenshot({ path: "test-results/meal-plan-phone.png", fullPage: true });
  await dish.nth(1).click(); await expect(page.getByRole("dialog").getByRole("heading", { name: "Method" })).toBeVisible(); await page.keyboard.press("Escape");
  await page.goto("/grocery-list"); const add = page.getByRole("button", { name: "Add this week's meals", exact: true }); await add.click(); await expect(page.getByText("Onion", { exact: true })).toBeVisible();
  await add.click(); await expect(add).toBeEnabled(); await expect(page.getByText("Onion", { exact: true })).toHaveCount(1); await expect(page.getByText(/peanut|bacon|boerewors|pork/i)).toHaveCount(0); expect(asked.filter(action => action.startsWith("recipes"))).toEqual([]);
  await env.withSecurityRulesDisabled(async ctx => { const { collection, deleteDoc, getDocs } = await import("firebase/firestore"); await Promise.all((await getDocs(collection(ctx.firestore(), "users", identities.member2, "groceryList"))).docs.map(item => deleteDoc(item.ref))); });
});

test("one meal plan is shared by the planner and calendar, and finished workouts tick themselves", async ({ page }) => {
  const now = new Date(), date = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore(), at = (...path: string[]) => doc(db, "users", identities.member2, path[0], path[1]);
    const { collection, deleteDoc, getDocs } = await import("firebase/firestore");
    for (const name of ["mealPlanEntries", "mealPlan"]) await Promise.all((await getDocs(collection(db, "users", identities.member2, name))).docs.map(item => deleteDoc(item.ref)));
    await setDoc(at("mealPlanEntries", "generated"), { date, meals: [{ id: 1, title: "Made burrito" }, { id: 2, title: "Made burger" }, { id: 3, title: "Made pasta" }], nutrients: { calories: 2000, protein: 1, carbohydrates: 1, fat: 1 } });
    await setDoc(at("calendarEntries", "today"), { date, planId: "push-day", planName: "Push day", completed: false });
    await setDoc(at("workoutLogs", "today"), { date: Timestamp.fromDate(now), planId: "push-day", planName: "Push day", exercises: [], duration: 60, totalVolume: 10 });
    await setDoc(doc(db, "announcements", "team-only"), { title: "Private team note", body: "Not for members", audience: "admins", severity: "info", createdAt: Timestamp.fromDate(now) });
    await setDoc(doc(db, "announcements", "for-everyone"), { title: "Hello members", body: "For everyone", audience: "all", severity: "info", createdAt: Timestamp.fromDate(now) });
  });
  await login(page, "member2"); await page.goto("/meal-planner");
  for (const title of ["Made burrito", "Made burger", "Made pasta"]) await expect(page.getByRole("button", { name: title, exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Made burger", exact: true }).click();
  await page.getByPlaceholder("e.g. Chicken & rice").fill("Pap and chicken"); await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Pap and chicken", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Made pasta", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Clear", exact: true }).click(); await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("button", { name: "Pap and chicken", exact: true })).toBeVisible();
  await expect(page.getByText("Made pasta", { exact: true })).toHaveCount(0); await expect(page.getByText("Made burger", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await expect(page.getByText("Hello members", { exact: true })).toBeVisible(); await expect(page.getByText("Private team note", { exact: true })).toHaveCount(0);
  await page.goto("/calendar"); await page.getByRole("button", { name: String(now.getDate()), exact: true }).click();
  await expect(page.getByRole("button", { name: "Completed: Push day", exact: true })).toBeVisible();
  for (const title of ["Made burrito", "Pap and chicken"]) await expect(page.getByText(title, { exact: true })).toBeVisible();
  await expect(page.getByText("Made pasta", { exact: true })).toHaveCount(0);
});

test("earlier conversation history stays live and offline drafts survive reconnect", async ({ page, context }) => {
  test.setTimeout(90000);
  const groupId = "history-community";
  await env.withSecurityRulesDisabled(async ctx => {
    const db = ctx.firestore();
    await setDoc(doc(db, "siteSettings", "access"), { features: { community: { mode: "free" } } });
    await setDoc(doc(db, "communityGroups", groupId), { name: "Conversation history", description: "History and reconnection", tone: "blue", coachId: identities.coach, status: "active", createdBy: identities.coach, createdAt: Timestamp.now(), updatedAt: Timestamp.now() });
    await setDoc(doc(db, "communityGroups", groupId, "members", identities.member), { uid: identities.member, name: "Alex Member", role: "member", assignmentId: "fixture-assignment", status: "active", joinedAt: Timestamp.now() });
    await setDoc(doc(db, "communityGroups", groupId, "members", identities.coach), { uid: identities.coach, name: "Coach", role: "coach", assignmentId: "", status: "active", joinedAt: Timestamp.now() });
    await setDoc(doc(db, "communityMemberships", identities.member, "groups", groupId), { uid: identities.member, groupId, status: "active", joinedAt: Timestamp.now() });
    for (let i = 0; i < 100; i++) await setDoc(doc(db, "communityGroups", groupId, "messages", `history-${i}`), { senderId: identities.coach, senderName: "Coach", senderRole: "coach", text: `History message ${String(i).padStart(3, "0")}`, replyTo: "", reactions: {}, status: "visible", createdAt: Timestamp.fromMillis(Date.now() - 3600000 + i * 1000) });
  });
  await login(page, "member"); await page.goto("/community?view=groups");
  await page.getByRole("button", { name: /Conversation history/ }).click();
  await expect(page.getByText("History message 099", { exact: true })).toBeVisible();
  await expect(page.getByText("History message 000", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Load earlier messages", exact: true }).click();
  await expect(page.getByText("History message 000", { exact: true })).toBeVisible();
  const { updateDoc, serverTimestamp, writeBatch } = await import("firebase/firestore");
  await updateDoc(doc(env.authenticatedContext(identities.moderator).firestore(), "communityGroups", groupId, "messages", "history-0"), { status: "removed", text: "", reactions: {}, removedBy: identities.moderator, removedAt: serverTimestamp() });
  await expect(page.getByText("History message 000", { exact: true })).toHaveCount(0);
  await expect(page.getByText("This message was removed.", { exact: true })).toBeVisible();
  await page.getByLabel("Message your group", { exact: true }).fill("A draft I can keep 😊");
  await page.reload(); await expect(page.getByLabel("Message your group", { exact: true })).toHaveValue("A draft I can keep 😊");
  await context.setOffline(true);
  await expect(page.locator(".community-chat-toolbar")).toContainText("Offline");
  await expect(page.getByRole("button", { name: "Send message", exact: true })).toBeDisabled();
  const coachDb = env.authenticatedContext(identities.coach).firestore();
  const message = writeBatch(coachDb);
  message.set(doc(coachDb, "communityGroups", groupId, "messages", "reconnect"), { senderId: identities.coach, senderName: "Coach", senderRole: "coach", text: "Catch up when you return", replyTo: "", reactions: {}, status: "visible", createdAt: serverTimestamp() });
  message.update(doc(coachDb, "communityGroups", groupId), { lastMessageAt: serverTimestamp() });
  await message.commit();
  await context.setOffline(false);
  await expect(page.getByText("Catch up when you return", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Message your group", { exact: true })).toHaveValue("A draft I can keep 😊");
  await page.getByRole("button", { name: "Send message", exact: true }).click();
  await expect(page.getByRole("log", { name: "Group conversation", exact: true }).getByText("A draft I can keep 😊", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Message your group", { exact: true })).toHaveValue("");
  const adminDb = env.authenticatedContext(identities.admin).firestore();
  await updateDoc(doc(adminDb, "coachAssignments", "fixture-assignment"), { status: "archived" });
  await expect(page.getByRole("heading", { name: "Conversation history", exact: true })).toHaveCount(0);
  await updateDoc(doc(adminDb, "coachAssignments", "fixture-assignment"), { status: "active" });
  await expect(page.getByRole("button", { name: /Conversation history/ })).toBeVisible();
  await page.getByRole("button", { name: /Conversation history/ }).click();
  await expect(page.getByRole("heading", { name: "Conversation history", exact: true })).toBeVisible();
  await updateDoc(doc(coachDb, "communityGroups", groupId), { status: "archived", updatedAt: serverTimestamp() });
  await expect(page.getByRole("heading", { name: "Conversation history", exact: true })).toHaveCount(0);
  await updateDoc(doc(coachDb, "communityGroups", groupId), { status: "active", updatedAt: serverTimestamp() });
  await expect(page.getByRole("button", { name: /Conversation history/ })).toBeVisible();
});

test("new members complete onboarding with comma decimals and recover answers after reload", async ({ page }) => {
  test.setTimeout(90000);
  await page.setViewportSize({ width: 375, height: 812 });
  const email = "onboarding-friend@fitx.test";
  await page.goto("/auth?signup=true");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign Up", exact: true }).click();
  await expect(page).toHaveURL(/\/onboarding$/);
  await fillOnboardingBasics(page);
  await page.getByRole("button", { name: /^Height unit: cm/ }).click();
  await page.getByLabel("Height", { exact: true }).fill("169,5");
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("switch to cm");
  await page.getByRole("button", { name: /^Height unit: ft/ }).click();
  await expect(page.getByLabel("Height", { exact: true })).toHaveValue("169,5");
  await expect(page.getByRole("button", { name: "Next", exact: true })).toBeEnabled();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Basic Profile", exact: true })).toBeVisible();
  await expect(page.getByLabel("Full Name", { exact: true })).toHaveValue("New Friend");
  await expect(page.getByLabel("Height", { exact: true })).toHaveValue("169,5");
  await expect(page.getByLabel("Weight", { exact: true })).toHaveValue("72,25");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Switch account", exact: true }).click();
  await expect(page).toHaveURL(/\/(?:auth)?$/);
  await passwordLoginToOnboarding(page, email);
  await expect(page.getByLabel("Full Name", { exact: true })).toHaveValue("New Friend");
  await expect(page.getByLabel("Height", { exact: true })).toHaveValue("169,5");
  let uid = "";
  const { collection, getDocs } = await import("firebase/firestore");
  await expect.poll(async () => {
    await env.withSecurityRulesDisabled(async ctx => {
      const users = await getDocs(collection(ctx.firestore(), "users"));
      uid = users.docs.find(row => row.data().email === email)?.id ?? "";
    });
    return uid;
  }).not.toBe("");
  const admin = await page.context().browser()!.newPage();
  try {
    await login(admin, "admin");
    await admin.goto("/admin/users");
    await admin.getByPlaceholder("Search name, email or member ID…").fill(email);
    await expect(admin.getByText("Setup incomplete", { exact: true }).first()).toBeVisible();
    await finishOnboardingSteps(page);
    await page.getByRole("button", { name: "Enter Dashboard", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(", New.");
    await expect(admin.getByText("Setup incomplete", { exact: true })).toHaveCount(0);
    let saved: Record<string, unknown> = {};
    await env.withSecurityRulesDisabled(async ctx => {
      saved = (await getDoc(doc(ctx.firestore(), "users", uid, "profile", "data"))).data()!;
      const root = (await getDoc(doc(ctx.firestore(), "users", uid))).data()!;
      expect(root.onboardingCompleted).toBe(true);
      expect(root.name).toBe("New Friend");
      expect((await getDoc(doc(ctx.firestore(), "users", uid, "xp", "data"))).data()).toEqual({ total: 0, level: 1 });
      expect((await getDoc(doc(ctx.firestore(), "users", uid, "streaks", "data"))).data()).toEqual({ current: 0, best: 0, lastActiveDate: null });
    });
    expect(saved).toMatchObject({ height: "169.5", weight: "72.25", goalType: "lose", experienceLevel: "Beginner", ...computeTargets({ gender: "Female", dob: "2003-09-23", height: 169.5, weight: 72.25, daysPerWeek: 3, weeklyPace: 0 }) });
    expect(await page.evaluate(uid => sessionStorage.getItem(`fitx:onboarding:${uid}`), uid)).toBeNull();
    await page.getByRole("button", { name: "More member features", exact: true }).click();
    await page.getByRole("button", { name: "Log out", exact: true }).click();
    await expect(page).toHaveURL(/\/(?:auth)?$/);
    await page.goto("/auth");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(", New.");
  } finally { await admin.close(); }
});

test("onboarding save denial is retryable and preserves existing progress and join date", async ({ page }) => {
  test.setTimeout(90000);
  const email = "onboarding-retry@fitx.test";
  const account = await (await fetch("http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, password, returnSecureToken: true }),
  })).json();
  const uid = account.localId;
  expect(uid).toBeTruthy();
  const joined = Timestamp.fromDate(new Date("2026-08-01T12:00:00Z"));
  await env.withSecurityRulesDisabled(async ctx => {
    await setDoc(doc(ctx.firestore(), "users", uid), { uid, email, createdAt: joined, onboardingCompleted: false });
    await setDoc(doc(ctx.firestore(), "users", uid, "xp", "data"), { total: 420, level: 3 });
    await setDoc(doc(ctx.firestore(), "users", uid, "streaks", "data"), { current: 6, best: 9, lastActiveDate: "2026-10-10" });
  });
  await passwordLoginToOnboarding(page, email);
  await fillOnboardingBasics(page, "Retry Friend");
  await page.getByRole("button", { name: /^Height unit: cm/ }).click();
  await expect(page.getByLabel("Height", { exact: true })).toHaveValue("5.56");
  await page.getByRole("button", { name: /^Height unit: ft/ }).click();
  await expect(page.getByLabel("Height", { exact: true })).toHaveValue("169,5");
  await finishOnboardingSteps(page);
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "users", uid), { suspended: true }, { merge: true }); });
  await page.getByRole("button", { name: "Enter Dashboard", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("access was denied");
  await expect(page).toHaveURL(/\/onboarding$/);
  await env.withSecurityRulesDisabled(async ctx => {
    expect((await getDoc(doc(ctx.firestore(), "users", uid, "profile", "data"))).data()?.goalType).toBeUndefined();
    expect((await getDoc(doc(ctx.firestore(), "users", uid))).data()?.onboardingCompleted).toBe(false);
  });
  await page.reload();
  await expect(page.getByRole("heading", { name: "Your personalised plan", exact: true })).toBeVisible();
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "users", uid), { suspended: false }, { merge: true }); });
  await page.getByRole("button", { name: "Enter Dashboard", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await env.withSecurityRulesDisabled(async ctx => {
    expect((await getDoc(doc(ctx.firestore(), "users", uid, "xp", "data"))).data()).toEqual({ total: 420, level: 3 });
    expect((await getDoc(doc(ctx.firestore(), "users", uid, "streaks", "data"))).data()).toEqual({ current: 6, best: 9, lastActiveDate: "2026-10-10" });
    const root = (await getDoc(doc(ctx.firestore(), "users", uid))).data()!;
    expect(root.createdAt.toMillis()).toBe(joined.toMillis());
    expect(root.onboardingCompleted).toBe(true);
    expect((await getDoc(doc(ctx.firestore(), "users", uid, "profile", "data"))).data()!.createdAt.toMillis()).toBe(joined.toMillis());
  });
});

test("Google members complete onboarding and get correct guidance for password sign-in", async ({ page }) => {
  test.setTimeout(90000);
  const email = "google-onboarding@fitx.test";
  await page.goto("/auth");
  await restoreEmulatorGoogleSession(page, email);
  await expect(page).toHaveURL(/\/onboarding$/);
  await page.getByRole("checkbox", { name: /I agree to the terms of use/ }).check();
  await page.getByRole("button", { name: "Get Started", exact: true }).click();
  await expect(page.getByLabel("Full Name", { exact: true })).toHaveValue("Google Friend");
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await fillOnboardingBasics(page, "Google Friend");
  await finishOnboardingSteps(page);
  await page.getByRole("button", { name: "Enter Dashboard", exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(", Google.");
  await page.getByRole("button", { name: "Account menu", exact: true }).click(); await page.getByRole("menuitem", { name: "Log out", exact: true }).click();
  await expect(page).toHaveURL(/\/(?:auth)?$/);
  await page.goto("/auth");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign In", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("use Continue with Google");
  await expect(page.getByRole("alert")).not.toContainText("Firebase:");
  await restoreEmulatorGoogleSession(page, email);
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(", Google.");
});

test("a denied profile read shows recovery instead of restarting onboarding", async ({ page }) => {
  test.setTimeout(90000);
  const rules = await readFile("firestore.rules", "utf8");
  const denied = rules.replace("allow read: if owner(uid) || fullAdmin();", "allow read: if false;");
  expect(denied).not.toBe(rules);
  let temporary: RulesTestEnvironment | undefined;
  let restored: RulesTestEnvironment | undefined;
  try {
    temporary = await initializeTestEnvironment({ projectId: "demo-fitx-workspaces", firestore: { host: "127.0.0.1", port: 8085, rules: denied } });
    await page.goto("/auth");
    await page.getByLabel("Email", { exact: true }).fill("member@fitx.test");
    await page.getByLabel("Password", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Let's reconnect your profile", exact: true })).toBeVisible();
    await expect(page.getByRole("alert")).toContainText("access to your profile was denied");
    await expect(page.getByRole("heading", { name: "Basic Profile", exact: true })).toHaveCount(0);
    restored = await initializeTestEnvironment({ projectId: "demo-fitx-workspaces", firestore: { host: "127.0.0.1", port: 8085, rules } });
    await page.getByRole("button", { name: "Try again", exact: true }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(", Alex.");
  } finally {
    if (!restored) restored = await initializeTestEnvironment({ projectId: "demo-fitx-workspaces", firestore: { host: "127.0.0.1", port: 8085, rules } });
    await restored?.cleanup();
    await temporary?.cleanup();
  }
});

test("policies are public, older members are asked to agree once, and the team sees what members did", async ({ page, browser }) => {
  await page.goto("/privacy");
  await expect(page.getByRole("heading", { level: 1, name: "Privacy policy" })).toBeVisible();
  await page.getByRole("link", { name: "Terms of use" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Terms of use" })).toBeVisible();
  await env.withSecurityRulesDisabled(async ctx => { await setDoc(doc(ctx.firestore(), "users", identities.member, "profile", "data"), { consent: deleteField() }, { merge: true }); });
  await login(page, "member");
  const ask = page.getByRole("alertdialog", { name: "Your information, your choice" });
  await expect(ask).toBeVisible();
  await ask.getByRole("link", { name: "in Settings" }).click();
  await expect(page).toHaveURL(/\/settings$/); await expect(ask).toHaveCount(0);
  await page.goto("/dashboard"); await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "I agree" }).click(); await expect(ask).toHaveCount(0);
  await page.waitForTimeout(1000);
  await page.reload(); await expect(page.getByRole("heading", { level: 1 })).toContainText("Alex"); await expect(ask).toHaveCount(0);
  await page.goto("/progress");
  await page.evaluate(() => { void Promise.reject(new Error("Test fault from member@fitx.test")); });
  const team = await browser.newContext(), admin = await team.newPage();
  try {
    await login(admin, "admin"); await admin.goto("/admin/activity");
    await expect(admin.getByRole("heading", { level: 1, name: "Activity trail" })).toBeVisible();
    await expect(admin.getByText("Agreed to the terms and privacy policy", { exact: true }).first()).toBeVisible();
    await expect(admin.getByText("Test fault from [email] on /progress", { exact: true })).toBeVisible();
    for (const [path, name] of [["users?show=setup", "Members & team"], ["coaching", "Coach assignments"], ["content", "Plan studio"], ["support", "Support inbox"], ["reports", "Reports"], ["settings", "System"], ["money", "Money"], ["brand", "Brand studio"], ["features", "Feature access"], ["announcements", "Announcements"]]) {
      await admin.goto(`/admin/${path}`); await expect(admin.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
    }
  } finally { await team.close(); }
});

/** Stands in for Firebase Storage: keeps names, hands back a picture. Returns the names currently stored. */
async function fakeStorage(page: Page, stored = new Set<string>()) {
  await page.route("**/v0/b/**", async route => {
    const request = route.request(), url = new URL(request.url()), bucket = url.pathname.split("/")[3], path = decodeURIComponent(url.pathname.split("/o/")[1] ?? ""), name = url.searchParams.get("name") || path;
    const headers = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ headers });
    if (request.method() === "DELETE") { stored.delete(name); return route.fulfill({ status: 204, headers }); }
    if (request.method() === "POST") stored.add(name);
    else if (!path) return route.fulfill({ headers, json: { prefixes: [], items: [...stored].filter(item => item.startsWith(url.searchParams.get("prefix") ?? "")).map(item => ({ name: item, bucket })) } });
    else if (url.searchParams.get("alt") === "media") return route.fulfill({ headers, contentType: "image/png", body: await readFile("public/favicon.png").catch(() => readFile("public/icon-512.png")) });
    return route.fulfill({ headers, json: { name, bucket, downloadTokens: "test", contentType: "image/jpeg", size: "10" } });
  });
  return stored;
}

test("community: join, share, cheer, comment, report and hide between accounts", async ({ page, browser }) => {
  page.setDefaultTimeout(12000);
  test.setTimeout(120000);
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { community: { mode: "premium", requiredPlan: "pro" } } }));
  const other = await browser.newContext({ viewport: { width: 375, height: 760 } }), friend = await other.newPage(), team = await browser.newContext(), mod = await team.newPage();
  try {
    friend.setDefaultTimeout(12000); mod.setDefaultTimeout(12000);
    for (const [surface, role, name] of [[page, "member", "Alex"], [friend, "member2", "Taylor"]] as const) {
      await login(surface, role); await surface.goto("/community");
      await expect(surface.getByRole("heading", { name: "Train with company", exact: true })).toBeVisible();
      await surface.getByLabel("Name others will see").fill(name); await surface.getByRole("button", { name: "Join the community", exact: true }).click();
      await expect(surface.getByRole("button", { name: "Share something", exact: true }).first()).toBeVisible();
    }
    const stored = await fakeStorage(page); await fakeStorage(friend, stored);
    await page.getByRole("button", { name: "Share something", exact: true }).first().click();
    await page.getByLabel("Your post", { exact: true }).fill("Five kilometres before work"); await page.getByLabel("Choose photos").setInputFiles(["public/icon-512.png", "public/icon-512.png"]); await page.getByRole("button", { name: "Remove photo 2" }).click();
    await page.getByRole("button", { name: "Share", exact: true }).click();
    await expect(page.getByRole("article", { name: "Post by Alex" })).toContainText("Five kilometres before work"); await expect(page.getByRole("img", { name: "Photo 1 from Alex" })).toBeVisible(); expect(stored.size).toBe(1);
    await friend.reload(); const post = friend.getByRole("article", { name: "Post by Alex" }); await expect(post).toBeVisible();
    await post.getByRole("button", { name: "Cheer, 0" }).click(); await expect(post.getByRole("button", { name: "Cheer, 1" })).toHaveAttribute("aria-pressed", "true");
    await post.getByRole("button", { name: "Comment", exact: true }).click(); await post.getByLabel("Write a comment").fill("Strong!"); await post.getByRole("button", { name: "Send comment" }).click(); await expect(post.getByText("Strong!", { exact: true })).toBeVisible();
    expect(await friend.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await friend.getByRole("tab", { name: "People", exact: true }).click(); await friend.getByRole("button", { name: "Follow Alex", exact: true }).click(); await expect(friend.getByRole("button", { name: "Unfollow Alex", exact: true })).toBeVisible();
    await friend.getByRole("tab", { name: "Following", exact: true }).click(); await expect(post).toBeVisible();
    await friend.screenshot({ path: "test-results/community-feed-phone.png", fullPage: true });
    await page.reload(); await page.getByRole("button", { name: "Activity, 3 new" }).click(); await expect(page.getByRole("dialog", { name: "Activity" })).toContainText("Taylor commented"); await page.keyboard.press("Escape");
    await expect(page.getByRole("button", { name: "Activity", exact: true })).toBeVisible();
    await page.screenshot({ path: "test-results/community-feed.png", fullPage: true });
    await post.getByRole("button", { name: "Post options" }).click(); await friend.getByRole("menuitem", { name: "Report" }).click(); await friend.getByRole("button", { name: "Spam or a scam" }).click(); await expect(friend.getByText("Thanks. A moderator will take a look.")).toBeVisible();
    await login(mod, "moderator"); await expect(mod.getByRole("region", { name: "Reported posts" })).toContainText("Five kilometres before work"); await mod.getByRole("button", { name: "Hide", exact: true }).click(); await expect(mod.getByText("Nothing to review.", { exact: false })).toBeVisible();
    await friend.reload(); await expect(friend.getByRole("heading", { name: "Be the first to share", exact: true })).toBeVisible();
  } finally { await other.close(); await team.close(); }
});

test("community comes alive: train in the open, cheer someone on, react, and do the workout they shared", async ({ page, browser }) => {
  page.setDefaultTimeout(12000); test.setTimeout(150000);
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { community: { mode: "free", requiredPlan: "plus" }, training: { mode: "free", requiredPlan: "plus" } } }));
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } }), friend = await other.newPage();
  try {
    friend.setDefaultTimeout(12000);
    for (const [surface, role, name] of [[page, "member", "Alex"], [friend, "member2", "Taylor"]] as const) {
      await login(surface, role); await surface.goto("/community"); const field = surface.getByLabel("Name others will see"), joined = surface.getByRole("button", { name: "Count me in" }); await expect(field.or(joined)).toBeVisible(); if (await joined.isVisible()) await joined.click(); await field.fill(name); await surface.getByLabel(/Put me on the weekly board/).check(); await surface.getByLabel(/Show when I'm training/).check(); await surface.getByRole("button", { name: /^(Join the community|Save)$/ }).click(); await expect(surface.getByRole("region", { name: "Right now" })).toContainText("workouts");
    }
    await friend.goto("/workout-planner?tab=ready&area=home"); await friend.getByRole("button", { name: "Start Living room start" }).click(); await friend.getByRole("button", { name: "Turn voice coach off" }).click(); await expect(friend.getByRole("heading", { name: "Chair squat" })).toBeVisible(); await friend.waitForTimeout(800);
    await page.reload(); const now = page.getByRole("region", { name: "Right now" }); await now.getByRole("button", { name: "Taylor is training now: Living room start" }).click(); await expect(page.getByRole("dialog")).toContainText("just started"); await page.screenshot({ path: "test-results/community-cheer.png" });
    await page.getByRole("button", { name: "Cheer them on" }).click(); await expect(page.getByRole("button", { name: "Taylor will hear it" })).toBeDisabled(); await page.keyboard.press("Escape");
    // They see it in the middle of the workout, then finish and share it.
    await expect(friend.getByText("Alex is cheering you on")).toBeVisible({ timeout: 70000 }); await friend.getByRole("button", { name: "Complete set 1", exact: true }).click(); await friend.getByRole("button", { name: "Finish workout" }).click(); await friend.getByRole("button", { name: "Finish anyway" }).click();
    await friend.getByRole("button", { name: "Share with the community" }).click(); await friend.getByLabel("Your post").fill("Knees held up!"); await friend.getByRole("button", { name: "Share", exact: true }).click(); await expect(friend.getByText("Shared with the community", { exact: true })).toBeVisible();
    // Someone already looking at the feed is told, and nothing jumps.
    await expect(page.getByRole("button", { name: "1 new post" })).toBeVisible({ timeout: 60000 }); await page.getByRole("button", { name: "1 new post" }).click(); const post = page.getByRole("article", { name: "Post by Taylor" }); await expect(post).toContainText("Living room start");
    await post.getByRole("button", { name: "Strong, 0" }).click(); await expect(post.getByRole("button", { name: "Strong, 1" })).toHaveAttribute("aria-pressed", "true"); await post.getByRole("button", { name: "Fire, 0" }).click(); await expect(post.getByRole("button", { name: "Strong, 0" })).toBeVisible();
    await post.getByRole("button", { name: "Comment", exact: true }).click(); await post.getByLabel("Write a comment").fill("That is how it starts"); await post.getByRole("button", { name: "Send comment" }).click(); await expect(post.getByText("That is how it starts")).toBeVisible(); await expect(now).toContainText(/[1-9]\d* of \d+ workouts/); await page.waitForTimeout(900); await page.screenshot({ path: "test-results/community-alive.png" });
    await friend.goto("/community"); const own = friend.getByRole("article", { name: "Post by Taylor" }); await expect(own).toContainText("Alex liked this"); await expect(own).toContainText("That is how it starts"); await expect(friend.getByRole("button", { name: /^Activity, \d+ new/ })).toBeVisible(); expect(await friend.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await friend.waitForTimeout(700); await friend.screenshot({ path: "test-results/community-alive-phone.png" });
    await friend.getByRole("button", { name: "Share something", exact: true }).first().click(); await friend.getByRole("group", { name: "Ideas" }).getByRole("button").first().click(); await expect(friend.getByLabel("Your post")).not.toHaveValue(""); await friend.keyboard.press("Escape");
    await post.getByRole("button", { name: "Do this workout" }).click(); await expect(page.getByRole("heading", { name: "Chair squat" })).toBeVisible();
  } finally { await other.close(); }
});

test("groceries: typed, scanned and priced, with a budget and buying again", async ({ page }) => {
  await page.route("https://world.openfoodfacts.org/**", route => route.request().url().includes("6001275000003") ? route.fulfill({ json: { status: 1, product: { product_name: "Oats", brands: "Jungle", quantity: "1 kg", product_quantity: 1000, serving_quantity: 40, nutriments: { "energy-kcal_100g": 375, proteins_100g: 12, carbohydrates_100g: 60, fat_100g: 7 } } } }) : route.fulfill({ status: 404, json: { status: 0 } }));
  await page.route("**/functions/v1/fatsecret", route => route.fulfill({ json: { ok: true, data: { found: false } } }));
  await page.setViewportSize({ width: 390, height: 844 }); await login(page, "member2"); await page.goto("/grocery-list");
  const add = page.getByRole("combobox", { name: "Add an item" });
  await add.fill("2 clover milk"); await page.getByRole("option", { name: /Fresh Full Cream Milk/ }).click();
  const milk = page.getByRole("button", { name: "Edit Fresh Full Cream Milk" }); await expect(milk).toContainText("2 ×"); await expect(milk).toContainText("~R70.02");
  await milk.click(); const sheet = page.getByRole("dialog"); await sheet.getByLabel("Price for one (R)").fill("33,50"); await sheet.getByLabel("Shop").fill("Checkers"); await sheet.getByRole("button", { name: "Save", exact: true }).click(); await expect(milk).toContainText("R67.00");
  await page.getByRole("button", { name: "Set a budget" }).click(); await page.getByLabel("Grocery budget in rand").fill("60"); await page.getByRole("button", { name: "Save", exact: true }).click(); await expect(page.getByText(/over your budget/)).toBeVisible();
  await page.getByRole("button", { name: "Scan a barcode" }).click(); const scan = page.getByRole("dialog", { name: "Scan a product" });
  await scan.getByLabel("Barcode number").fill("6001275000004"); await scan.getByRole("button", { name: "Look up" }).click(); await expect(scan.getByRole("alert").last()).toContainText("doesn't look right");
  await scan.getByLabel("Barcode number").fill("6001275000003"); await scan.getByRole("button", { name: "Look up" }).click(); await expect(scan.getByRole("heading", { name: "Oats" })).toBeVisible();
  await scan.getByRole("button", { name: "Add to grocery list" }).click(); await expect(scan.getByRole("button", { name: "On your list" })).toBeVisible();
  await scan.getByRole("button", { name: "Log to diary" }).click(); await expect(page.getByText(/Oats logged to/)).toBeVisible();
  await scan.getByLabel("Barcode number").fill("6009522300371"); await scan.getByRole("button", { name: "Look up" }).click(); await scan.getByLabel("Product name").fill("Corner shop rusks"); await scan.getByRole("button", { name: "Save product" }).click(); await expect(scan.getByRole("heading", { name: "Corner shop rusks" })).toBeVisible();
  await page.keyboard.press("Escape"); await expect(page.getByRole("button", { name: "Edit Oats" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await page.screenshot({ path: "test-results/grocery-phone.png", fullPage: true });
  await page.getByRole("button", { name: "Tick off Fresh Full Cream Milk" }).click(); await page.getByRole("button", { name: "Clear checked" }).click(); await expect(milk).toHaveCount(0);
  await page.getByRole("region", { name: "Buy again" }).getByRole("button", { name: "Clover Fresh Full Cream Milk" }).click(); await expect(milk).toContainText("R33.50");
});

test("recipes: search, filter, save for later and shop the ingredients", async ({ page }) => {
  const asked: any[] = [], recipe = { id: 7, title: "Web chicken", servings: 2, readyInMinutes: 20, nutrition: { nutrients: [{ name: "Calories", amount: 420 }, { name: "Protein", amount: 35 }] } };
  let full = false; await page.route("**/functions/v1/catalog", route => { asked.push(route.request().postDataJSON()); return full ? route.fulfill({ status: 429, json: { error: "DAILY_LIMIT_REACHED" } }) : route.fulfill({ json: { data: { totalResults: 1, results: [recipe] } } }); });
  await login(page, "member2"); await page.goto("/recipes"); const box = page.getByLabel("Search recipes", { exact: true }), titles = page.locator("article h3");
  await expect(titles).toHaveCount(12); await expect(page.locator("article svg.lucide-bookmark").first()).toBeVisible(); await page.screenshot({ path: "test-results/recipes-laptop.png" });
  await box.fill("mogodu"); await expect(titles).toHaveText(["Mogodu"]); await box.fill("chicken"); await expect(titles.first()).toContainText(/chicken/i); await page.getByRole("button", { name: "Under 30 minutes", exact: true }).click(); await expect(page.getByRole("button", { name: "Remove Under 30 minutes" })).toBeVisible();
  // Allergies: what is typed is gone from the list, and a word it does not know is said out loud.
  await box.fill(""); await page.getByRole("button", { name: "Remove Under 30 minutes" }).click(); await page.getByRole("button", { name: "Filters" }).click(); const before = await page.getByText(/^\d+ recipes$/).innerText(); await page.getByLabel(/Leave out/).fill("dairy, penuts"); await expect(page.getByRole("alert").filter({ hasText: "penuts" })).toBeVisible(); await expect(page.getByText(before, { exact: true })).toHaveCount(0); await page.getByRole("button", { name: /Remove Without/ }).click();
  await box.fill("bobotie"); await expect(titles).toHaveCount(1); await page.getByRole("button", { name: "Save Bobotie" }).click(); await expect(page.getByRole("button", { name: "Remove Bobotie" })).toBeVisible();
  await page.getByRole("heading", { name: "Bobotie" }).click(); const sheet = page.getByRole("dialog", { name: "Bobotie" }); await expect(sheet.getByText(/^Contains .*milk/)).toBeVisible(); await expect(sheet.getByRole("heading", { name: "Method" })).toBeVisible(); expect(asked).toHaveLength(0); await page.waitForTimeout(400); await page.screenshot({ path: "test-results/recipe-laptop.png" });
  await sheet.getByRole("button", { name: "Add to grocery list" }).click(); await expect(page.getByText(/ingredients added to your grocery list/)).toBeVisible();
  await sheet.getByRole("button", { name: "Log 1 serving" }).click(); await expect(page.getByText(/"Bobotie" logged/)).toBeVisible();
  // Looking wider is the member's choice, and running out of it leaves our own in place.
  await box.fill("bobotie "); await page.getByRole("button", { name: /Look for more/ }).click(); await expect(page.getByRole("heading", { name: "Web chicken" })).toBeVisible(); expect(asked).toHaveLength(1);
  full = true; await box.fill("mogodu"); await page.getByRole("button", { name: /Look for more/ }).click(); await expect(page.getByText(/That's all the online recipe searches for today/)).toBeVisible(); await expect(titles).toHaveText(["Mogodu"]);
  await page.reload(); await page.getByRole("button", { name: "Saved 1" }).click(); await expect(page.getByRole("heading", { name: "Bobotie" })).toBeVisible();
  await page.goto("/grocery-list"); await expect(page.getByRole("button", { name: /Edit .*mince/i }).first()).toBeVisible();
});

test("training: find an exercise on a phone, build a plan with it, and put it in the calendar", async ({ page }) => {
  const list = [{ id: "0025", name: "barbell bench press", bodyPart: "chest", target: "pectorals", equipment: "barbell", gifUrl: "https://v2.exercisedb.io/image/today", instructions: ["Lie flat on the bench."], secondaryMuscles: ["triceps"] }], asked: any[] = [];
  await page.route("**/functions/v1/catalog", route => { asked.push(route.request().postDataJSON()); return route.fulfill({ json: { data: list } }); });
  await page.route("https://v2.exercisedb.io/**", async route => route.request().url().endsWith("today") ? route.fulfill({ contentType: "image/png", body: await readFile("public/icon-512.png") }) : route.fulfill({ status: 404 }));
  await page.setViewportSize({ width: 390, height: 844 }); await login(page, "member2"); await page.goto("/exercise-library"); await expect(page).toHaveURL(/workout-planner\?tab=exercises/);
  await page.getByRole("button", { name: "Back", exact: true }).click(); await expect.poll(() => asked.at(-1)).toMatchObject({ action: "exercises.bodyPart", value: "back" });
  await page.getByRole("button", { name: /^barbell bench press/ }).click(); await expect(page.getByRole("dialog").getByText("Lie flat on the bench.")).toBeVisible(); await page.getByRole("button", { name: "Add to plan", exact: true }).click();
  await page.getByRole("button", { name: "Start a new plan with it" }).click(); await expect(page.getByText("Added to My workout")).toBeVisible();
  await page.getByRole("tab", { name: "My plans" }).click(); const card = page.locator("div.glass-card").filter({ hasText: "My workout" }).last(); await card.getByRole("button", { name: "Edit", exact: true }).click();
  const editor = page.getByRole("dialog", { name: "Edit plan" }); await editor.getByLabel("Plan name").fill("Chest day"); await editor.getByLabel("Sets for barbell bench press").fill("4"); await editor.getByRole("button", { name: "Mon", exact: true }).click(); await editor.getByLabel("Put it in my calendar").check(); await editor.getByLabel("Weeks").fill("2");
  await page.screenshot({ path: "test-results/plan-editor-phone.png" }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await editor.getByRole("button", { name: "Save plan", exact: true }).click(); await expect(page.getByText("Plan saved, and 2 sessions added to your calendar")).toBeVisible();
  // A plan saved on another day has a dead picture link; the workout finds today's.
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member2, "workoutPlans", "old-link"), { name: "Old links", createdAt: Timestamp.now(), exercises: [{ ...list[0], gifUrl: "https://v2.exercisedb.io/image/last-week", instructions: [], sets: 1, reps: 5, restSeconds: 0 }] }));
  await page.locator("div.glass-card").filter({ hasText: "Old links" }).last().getByRole("button", { name: /Start/ }).click();
  await expect(page.locator(".session-thumb img")).toHaveAttribute("src", /today$/); await page.getByRole("button", { name: /View form guide/ }).click(); await expect(page.getByRole("dialog").getByText("Lie flat on the bench.")).toBeVisible();
});
test("ready-made workouts start with one tap, time their holds, and land in the history", async ({ page }) => {
  await page.route("**/functions/v1/catalog", route => route.fulfill({ json: { data: route.request().postDataJSON().value === "dead bug" ? [{ id: "1", name: "dead bug", gifUrl: "https://v2.exercisedb.io/image/bug" }] : [] } }));
  await page.route("https://v2.exercisedb.io/**", async route => route.fulfill({ contentType: "image/png", body: await readFile("public/icon-512.png") }));
  await login(page, "member2"); await page.goto("/workout-planner"); await page.getByRole("tab", { name: "Ready-made" }).click();
  await page.getByRole("radio", { name: "Chest" }).click(); await expect(page.getByRole("article", { name: "Bench builder" })).toContainText("5 exercises"); await page.waitForTimeout(700); await page.screenshot({ path: "test-results/ready.png" });
  await page.getByRole("button", { name: "Save Bench builder to my plans" }).click(); await expect(page.getByRole("button", { name: "Bench builder is in your plans" })).toBeDisabled();
  await page.getByRole("article", { name: "First press" }).getByRole("button", { name: /^Wall push-up/ }).click(); await expect(page.getByRole("dialog")).toContainText("Stand an arm's length from a wall"); await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1190, height: 1000 }); for (const [area, first, need] of [["Hamstrings", "Back of the leg", "something to hold your feet"], ["Plyometrics", "Learn to land", "a sturdy box"]]) { await page.getByRole("radio", { name: area }).click(); await expect(page.getByRole("article", { name: first })).toBeVisible(); await expect(page.getByText(new RegExp(need)).first()).toBeVisible(); await page.waitForTimeout(700); await page.screenshot({ path: `test-results/ready-${area.toLowerCase()}.png`, fullPage: true }); }
  for (const width of [1190, 1366, 1570, 1920]) { await page.setViewportSize({ width, height: 900 }); expect(await page.locator(".ready-areas button").evaluateAll(list => list.filter(item => item.scrollWidth > item.clientWidth + 1).map(item => item.textContent))).toEqual([]); }
  await page.setViewportSize({ width: 390, height: 844 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await page.screenshot({ path: "test-results/ready-phone.png" });
  await page.getByRole("radio", { name: "Core" }).click(); await page.getByRole("button", { name: "Start Switch it on" }).click(); await expect(page.getByRole("heading", { name: "Dead bug" })).toBeVisible(); await expect(page.locator(".session-thumb img")).toHaveAttribute("src", /bug$/);
  await page.getByRole("button", { name: "Turn voice coach off" }).click(); await page.getByRole("button", { name: "Complete set 1", exact: true }).click(); await page.getByRole("button", { name: "Go to exercise 4: Plank" }).click();
  // The plank counts down by itself. Stopping early keeps the seconds that were done.
  await expect(page.getByRole("heading", { name: "Plank" })).toBeVisible(); await page.getByLabel("Seconds for set 1", { exact: true }).fill("5"); await page.screenshot({ path: "test-results/timed-phone.png" }); await page.getByRole("button", { name: "Start 5 sec" }).click();
  await expect(page.getByRole("timer", { name: "Set timer" })).toContainText("Get ready"); await expect(page.getByRole("timer", { name: "Set timer" })).toContainText("Keep going", { timeout: 5000 }); await page.screenshot({ path: "test-results/timed-phone-going.png" });
  await expect(page.getByRole("button", { name: "Edit completed set 1" })).toContainText("5 sec", { timeout: 8000 }); await page.getByRole("button", { name: "Start 20 sec" }).click(); await page.waitForTimeout(5600); await page.getByRole("button", { name: "Stop here" }).click(); await expect(page.getByRole("button", { name: "Edit completed set 2" })).toContainText(/[23] sec/);
  await page.getByRole("button", { name: "Finish workout" }).click(); await page.getByRole("button", { name: "Finish anyway" }).click(); await expect(page.getByText("Another session in the books.")).toBeVisible(); await expect(page.getByText("5 sec")).toBeVisible();
  await expect.poll(async () => { let found: any; const { getDocs, collection } = await import("firebase/firestore"); await env.withSecurityRulesDisabled(async ctx => { found = (await getDocs(collection(ctx.firestore(), "users", identities.member2, "workoutLogs"))).docs.map(item => item.data()).find(log => log.planName === "Switch it on"); }); return found?.exercises.find((item: any) => item.name === "Plank"); }).toMatchObject({ timed: true, sets: [{ reps: 5 }, {}] });
  await page.getByRole("button", { name: "Back to your training" }).click(); await expect(page.getByRole("heading", { name: "Bench builder" })).toBeVisible();
});
test("a full device or a busy server never signs anyone out, but a blocked account does", async ({ page }) => {
  await login(page, "member"); const lookup = "**/accounts:lookup*", name = page.getByRole("heading", { level: 1 });
  // The browser throws away its databases when the disk is nearly full.
  await page.evaluate(() => Promise.all(["firebaseLocalStorageDb", "fitx-data", "fitx-offline-v1"].map(id => new Promise(done => { const request = indexedDB.deleteDatabase(id); request.onsuccess = request.onerror = request.onblocked = done; }))));
  await page.waitForTimeout(2500); await expect(page).toHaveURL(/dashboard$/); await page.reload(); await expect(page).toHaveURL(/dashboard$/); await expect(name).toBeVisible();
  // Someone who signed in before this change still has it in the old place.
  await page.evaluate(async () => {
    const key = Object.keys(localStorage).find(item => item.startsWith("firebase:authUser"))!, value = JSON.parse(localStorage.getItem(key)!);
    const base = await new Promise<IDBDatabase>((done, fail) => { const request = indexedDB.open("firebaseLocalStorageDb", 1); request.onupgradeneeded = () => request.result.createObjectStore("firebaseLocalStorage", { keyPath: "fbase_key" }); request.onsuccess = () => done(request.result); request.onerror = () => fail(request.error); });
    await new Promise(done => { const tx = base.transaction("firebaseLocalStorage", "readwrite"); tx.objectStore("firebaseLocalStorage").put({ fbase_key: key, value }); tx.oncomplete = done; }); base.close(); localStorage.removeItem(key); location.reload();
  });
  await page.waitForLoadState(); await expect(name).toBeVisible(); await expect(page).toHaveURL(/dashboard$/); await expect.poll(() => page.evaluate(() => Object.keys(localStorage).some(item => item.startsWith("firebase:authUser")))).toBe(true);
  await page.route(lookup, route => route.fulfill({ status: 503, json: { error: { code: 503, message: "UNAVAILABLE" } } })); await page.reload(); await expect(name).toBeVisible(); await expect(page).toHaveURL(/dashboard$/);
  await page.unroute(lookup); await page.route(lookup, route => route.fulfill({ status: 400, json: { error: { code: 400, message: "USER_DISABLED" } } })); await page.reload(); await expect(page).toHaveURL(/\/auth/);
});
test("on a phone Paystack opens as its own page, and cancelling comes back to the checkout", async ({ page }) => {
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { recipes: { mode: "premium", requiredPlan: "plus" } } }));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "memberAccess", identities.member), { plan: "free", features: [], expiresAt: null, trialStartedAt: null, updatedAt: Timestamp.now(), updatedBy: identities.admin }));
  await page.route("**/rpc/fitx_pay_mine", route => route.fulfill({ json: { open: true, test: true, ways: ["eft"], sub: null } })); let home = "";
  await page.route("https://checkout.paystack.com/**", route => route.fulfill({ contentType: "text/html", body: `<h1>Paystack page</h1><a href="${home}/?again=plus-12">Cancel</a>` }));
  await page.route("**/functions/v1/paystack", route => route.fulfill({ json: { url: "https://checkout.paystack.com/abc123", code: "abc123", reference: "fitx-0a1b2c3d-1111-4222-8333-444455556666" } }));
  await page.setViewportSize({ width: 375, height: 667 }); await login(page, "member"); home = new URL(page.url()).origin; await page.goto("/membership/checkout?plan=plus&yearly=1");
  await page.getByRole("radio", { name: /^Instant EFT/ }).click(); await page.getByRole("button", { name: "Pay R990" }).click(); await expect(page.getByRole("heading", { name: "Paystack page" })).toBeVisible();
  await page.getByRole("link", { name: "Cancel" }).click(); await expect(page).toHaveURL(/membership\/checkout\?plan=plus&yearly=1$/); await expect(page.getByRole("button", { name: "Pay R990" })).toBeEnabled();
});
test("finding exercises: muscle and equipment work together, and nothing is cut off", async ({ page }) => {
  const make = (id: number, name: string, equipment: string, bodyPart = "chest") => ({ id: String(id), name, equipment, bodyPart, target: "pectorals", instructions: ["Do it."], secondaryMuscles: [] }), chest = [make(1, "barbell bench press", "barbell"), make(2, "cable fly", "cable"), make(3, "cable crossover", "cable"), make(4, "band press", "resistance band"), make(5, "push-up (male)", "body weight")], asked: string[] = [];
  await page.route("**/functions/v1/catalog", route => { const { action, value } = route.request().postDataJSON(); asked.push(`${action}:${value}`); return route.fulfill({ json: { data: value === "chest" ? chest : value === "cable" ? [...chest.slice(1, 3), make(6, "cable row", "cable", "back")] : value === "stretch" ? [make(7, "hamstring stretch", "body weight", "upper legs"), make(8, "spine stretch", "body weight", "back")] : value === "press" ? [chest[0], make(9, "dumbbell press", "dumbbell", "shoulders")] : [] } }); });
  await login(page, "member2"); const cards = page.locator(".exercise-card"), muscles = page.getByRole("group", { name: "Muscle" });
  for (const width of [320, 375, 768, 1440]) {
    await page.setViewportSize({ width, height: 800 }); await page.goto("/workout-planner?tab=exercises"); await expect(cards).toHaveCount(5); await page.getByRole("button", { name: "Any equipment" }).click(); await expect(page.getByRole("group", { name: "Equipment" })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await page.screenshot({ path: `test-results/finder-${width}.png` });
  }
  await page.setViewportSize({ width: 375, height: 667 }); const kit = page.getByRole("group", { name: "Equipment" }); await expect(kit.getByRole("button")).toHaveCount(5); await expect(kit.getByRole("button", { name: "Kettlebell" })).toHaveCount(0);
  await kit.getByRole("button", { name: "Cable" }).click(); await expect(cards).toHaveCount(2); await expect(muscles.getByRole("button", { name: "Chest" })).toHaveAttribute("aria-pressed", "true"); expect(asked.at(-1)).toBe("exercises.bodyPart:chest");
  await muscles.getByRole("button", { name: "All" }).click(); await expect(cards).toHaveCount(3); expect(asked.at(-1)).toBe("exercises.equipment:cable");
  await muscles.getByRole("button", { name: "Neck" }).click(); await page.getByRole("button", { name: "Use any equipment" }).click(); await expect(page.getByText("Nothing here yet")).toBeVisible();
  await muscles.getByRole("button", { name: "Stretches" }).click(); await expect(cards).toHaveCount(2); await expect(cards.first()).toContainText("Timer, left and right"); await expect(cards.nth(1)).toContainText("Timer");
  await page.getByLabel("Search exercises").fill("press"); await page.keyboard.press("Enter"); await expect(cards).toHaveCount(2); await muscles.getByRole("button", { name: "Shoulders" }).click(); await expect(cards).toHaveCount(1); await page.getByRole("button", { name: "Clear search" }).click(); await expect(cards).toHaveCount(5); await expect(page.getByText("push-up", { exact: true })).toBeVisible();
  // A stretch starts on a timer, for both sides, and can be switched to counting.
  await muscles.getByRole("button", { name: "Stretches" }).click(); await page.getByRole("button", { name: "Add hamstring stretch" }).click(); const box = page.getByRole("dialog"); await expect(box.getByLabel("Seconds")).toHaveValue("30"); await expect(box.getByLabel("Each side")).toBeChecked(); await page.waitForTimeout(400); await page.screenshot({ path: "test-results/add-stretch.png" });
  await box.getByRole("button", { name: "Reps", exact: true }).click(); await expect(box.getByLabel("Reps", { exact: true })).toHaveValue("10");
});
test("typing finishes exercises, recipes, foods, meals and groceries by itself", async ({ page }) => {
  const make = (id: number, name: string, target = "glutes", equipment = "barbell", bodyPart = "upper legs") => ({ id: String(id), name, equipment, bodyPart, target, instructions: ["Do it."], secondaryMuscles: [] }), asked: string[] = [], foods: string[] = [];
  const legs = [make(1, "barbell full squat"), make(2, "barbell romanian deadlift"), make(3, "lever lying leg curl", "hamstrings", "leverage machine"), make(4, "hamstring stretch", "hamstrings", "body weight"), make(5, "lever seated hip adduction", "adductors", "leverage machine")];
  await page.route("**/functions/v1/catalog", route => { const { action, value, query } = route.request().postDataJSON(); asked.push(`${action}:${value ?? query}`); return route.fulfill({ json: { data: action === "recipes.search" ? { totalResults: 1, results: [{ id: 7, title: "Butter chicken", servings: 2, readyInMinutes: 30, nutrition: { nutrients: [{ name: "Calories", amount: 520 }] } }] } : value === "upper legs" ? legs : value === "jump" ? [make(8, "jump squat", "glutes", "body weight")] : value === "squat" ? [legs[0], make(9, "squeeze press", "pectorals", "dumbbell", "chest"), make(8, "jump squat", "glutes", "body weight")] : [] } }); });
  await page.route("**/functions/v1/fatsecret", route => { const { action, query } = route.request().postDataJSON(); foods.push(`${action}:${query}`); return route.fulfill({ json: { ok: true, data: { foods: { food: /banana|chicken/i.test(query) ? [{ food_id: "1", food_name: /banana/i.test(query) ? "Banana" : "Chicken Curry", food_description: "Per 1 serving - Calories: 105kcal | Fat: 0.4g | Carbs: 27g | Protein: 1g" }] : [] } } } }); });
  await page.setViewportSize({ width: 390, height: 844 }); await login(page, "member2"); await page.goto("/workout-planner?tab=exercises"); const cards = page.locator(".exercise-card"), muscles = page.getByRole("group", { name: "Muscle" }), box = page.getByRole("combobox", { name: "Search exercises" });
  // Hamstrings and thighs share one search. Kilojoy's own exercises come first, drawn, and stretches last.
  await muscles.getByRole("button", { name: "Hamstrings" }).click(); await expect(cards.first()).toContainText("Nordic hamstring curl"); await expect(cards.filter({ hasText: "barbell romanian deadlift" })).toHaveCount(1); await expect(cards.filter({ hasText: "full squat" })).toHaveCount(0); await expect(cards.last()).toContainText("hamstring stretch"); await expect(cards.first().locator("svg.load-art")).toBeVisible(); await page.waitForTimeout(500); await page.screenshot({ path: "test-results/hamstrings-phone.png" });
  await muscles.getByRole("button", { name: "Thighs" }).click(); await expect(cards.filter({ hasText: "full squat" })).toHaveCount(1); await expect(cards.filter({ hasText: "lying leg curl" })).toHaveCount(0); expect(asked.filter(item => item === "exercises.bodyPart:upper legs")).toHaveLength(1);
  await muscles.getByRole("button", { name: "Plyometrics" }).click(); await expect(cards.filter({ hasText: "Box jump" })).toHaveCount(1); await expect(cards.filter({ hasText: "jump squat" })).toHaveCount(1); await cards.filter({ hasText: "Box jump" }).getByRole("button", { name: /^Box jump/ }).click(); await expect(page.getByRole("dialog").locator("svg.load-art")).toBeVisible(); await expect(page.getByRole("dialog")).toContainText("sturdy box"); await page.waitForTimeout(400); await page.screenshot({ path: "test-results/box-jump-phone.png" }); await page.keyboard.press("Escape");
  // It searches once the typing stops, and forgives a slip. Half a word costs nothing until it is known.
  await box.pressSequentially("sqau", { delay: 30 }); await expect(page.getByRole("option").first()).toContainText(/squat/i); await page.screenshot({ path: "test-results/suggest-exercise-phone.png" }); await expect(page.getByText(/for “squat”/)).toBeVisible(); await expect(cards.filter({ hasText: "squeeze press" })).toHaveCount(0); expect(asked.filter(item => item === "exercises.name:squat")).toHaveLength(1);
  await box.fill("hamst"); await page.getByRole("option", { name: /^Hamstrings/ }).click(); await expect(muscles.getByRole("button", { name: "Hamstrings" })).toHaveAttribute("aria-pressed", "true"); await expect(box).toHaveValue("Hamstrings");
  await box.fill("nordic"); await page.keyboard.press("ArrowDown"); await page.keyboard.press("Enter"); await expect(box).toHaveValue("Nordic hamstring curl"); await expect(cards).toHaveCount(1);
  // Recipes: every letter narrows our own, and the outside service is only asked when a member chooses to look wider.
  await page.goto("/recipes"); const recipe = page.getByRole("searchbox", { name: "Search recipes" }); await recipe.fill("bobot"); await expect(page.getByRole("heading", { name: "Bobotie", exact: true })).toBeVisible(); await page.screenshot({ path: "test-results/search-recipe-phone.png" }); await recipe.fill("butter chicken"); await expect(page.getByText(/for “butter chicken”/).first()).toBeVisible(); expect(asked.some(item => item.startsWith("recipes"))).toBe(false); await page.getByRole("button", { name: /Look for more/ }).click(); await expect(page.getByRole("heading", { name: "From the web" })).toBeVisible(); expect(asked.at(-1)).toBe("recipes.search:butter chicken");
  // Food diary: a slip still finds the food.
  await page.goto("/nutrition"); await page.getByRole("button", { name: /Add food/i }).first().click(); const food = page.getByLabel("Search foods"); await food.fill("banan"); await expect(page.getByRole("group", { name: "Suggestions" }).getByRole("button", { name: "Banana", exact: true })).toBeVisible(); await food.fill("bnana"); await expect(page.getByRole("dialog").locator("button", { hasText: "Calories:" }).first()).toContainText("Banana"); await page.screenshot({ path: "test-results/suggest-food-phone.png" });
  // Meal plan: picking fills in the calories.
  await page.goto("/meal-planner"); await page.getByRole("button", { name: /Breakfast/ }).first().click(); const meal = page.getByRole("combobox", { name: "Meal name" }); await meal.fill("chicken cur"); await page.getByRole("option", { name: /^Chicken curry.*325 kcal/ }).waitFor(); await page.screenshot({ path: "test-results/suggest-meal-phone.png" }); await page.getByRole("option", { name: /^Chicken curry.*325 kcal/ }).click(); await expect(page.getByLabel("Calories")).toHaveValue("325"); await expect(meal).toHaveValue("Chicken curry");
  // Groceries: misspelled, and what this member buys often first.
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member2, "groceryUsual", "items"), { items: [{ name: "Rye bread", qty: "800 g", category: "bakery", times: 6 }] }));
  await page.goto("/grocery-list"); const item = page.getByRole("combobox", { name: "Add an item" }); await page.waitForTimeout(500); await item.fill("2 bread"); await expect(page.getByRole("option").first()).toContainText("Rye bread"); await expect(page.getByRole("option").first()).toContainText("you buy this often"); await page.screenshot({ path: "test-results/suggest-grocery-phone.png" }); await page.evaluate(() => document.documentElement.classList.replace("dark", "light")); await page.waitForTimeout(300); await page.screenshot({ path: "test-results/suggest-grocery-light.png" }); await page.getByRole("option").first().click(); await expect(page.getByRole("button", { name: "Edit Rye bread" })).toContainText("2 ×"); await item.fill("brocoli"); await expect(page.getByRole("option").first()).toContainText(/broccoli/i);
  // Records use the same spelling as the exercises.
  await page.goto("/records"); await page.getByRole("main").getByRole("button", { name: /Add|Log/ }).first().click(); await page.getByRole("combobox", { name: "Exercise name" }).fill("dedlift"); await expect(page.getByRole("option").first()).toContainText(/deadlift/i); await page.screenshot({ path: "test-results/suggest-record-phone.png" }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
test("a machine that helps says so, and draws the right movement", async ({ page }) => {
  await page.route("**/functions/v1/catalog", route => route.fulfill({ json: { data: [] } }));
  const one = (name: string, target: string, bodyPart: string, equipment: string) => ({ id: name, name, target, bodyPart, equipment, sets: 1, reps: 10, restSeconds: 0 });
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member2, "workoutPlans", "drawn"), { name: "Drawn", createdAt: Timestamp.now(), exercises: [one("assisted chest dip (kneeling)", "pectorals", "chest", "leverage machine"), one("bottoms-up", "abs", "waist", "body weight"), one("lever seated leg curl", "hamstrings", "upper legs", "leverage machine"), one("lever lateral raise", "delts", "shoulders", "leverage machine"), one("Nordic hamstring curl", "hamstrings", "upper legs", "body weight"), one("Box jump", "thighs", "upper legs", "body weight")] }));
  await page.setViewportSize({ width: 1440, height: 900 }); await login(page, "member2"); await page.goto("/workout-planner"); await page.locator("div.glass-card").filter({ hasText: "Drawn" }).getByRole("button", { name: /Start/ }).click(); await page.getByRole("button", { name: "Turn voice coach off" }).click();
  for (let i = 1; i <= 6; i++) { if (i > 1) await page.getByRole("button", { name: new RegExp(`^Go to exercise ${i}:`) }).click(); const dial = page.getByLabel(/^Weight for set 1$/); if (await dial.count()) await dial.fill("40"); await page.waitForTimeout(900); if (i === 1) await expect(page.getByText("Less is harder.")).toBeVisible(); await page.screenshot({ path: `test-results/drawn-${i}.png` }); }
  await page.setViewportSize({ width: 375, height: 667 }); await page.getByRole("button", { name: /^Go to exercise 1:/ }).click(); await page.waitForTimeout(600); await page.screenshot({ path: "test-results/drawn-phone.png" });
});
test("a stretch counts down the left, then the right, and the next set starts by itself", async ({ page }) => {
  await page.route("**/functions/v1/catalog", route => route.fulfill({ json: { data: [] } }));
  // Saved before Kilojoy could time a hold: ten "reps", and nothing about sides.
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member2, "workoutPlans", "loosen"), { name: "Loosen up", createdAt: Timestamp.now(), exercises: [{ id: "1", name: "hamstring stretch", bodyPart: "upper legs", target: "hamstrings", equipment: "body weight", sets: 2, reps: 10, restSeconds: 2 }, { id: "2", name: "barbell squat", bodyPart: "upper legs", target: "glutes", equipment: "barbell", sets: 1, reps: 5, restSeconds: 0 }] }));
  await page.setViewportSize({ width: 375, height: 667 }); await login(page, "member2"); await page.goto("/workout-planner"); await page.locator("div.glass-card").filter({ hasText: "Loosen up" }).getByRole("button", { name: /Start/ }).click(); await page.getByRole("button", { name: "Turn voice coach off" }).click();
  await expect(page.getByRole("list", { name: "Exercise sets" })).toContainText("30 sec"); for (const set of [1, 2]) { if (set === 2) await page.getByRole("button", { name: "Go to set 2" }).click(); await page.getByLabel(`Seconds for set ${set}`, { exact: true }).fill("5"); } await page.getByRole("button", { name: "Go to set 1" }).click();
  await page.screenshot({ path: "test-results/sides-1.png" }); await page.getByRole("button", { name: "Start left side" }).click(); const timer = page.getByRole("timer", { name: "Set timer" });
  await expect(timer).toContainText("Get ready"); await expect(timer).toContainText("Keep going"); await page.screenshot({ path: "test-results/sides-2.png" }); await expect(timer).toContainText("Switch sides", { timeout: 8000 }); await page.screenshot({ path: "test-results/sides-3.png" });
  await expect(timer).toContainText("Keep going", { timeout: 8000 }); await expect(timer.locator(".is-done")).toHaveText("Left side"); await page.screenshot({ path: "test-results/sides-4.png" });
  await expect(page.getByRole("button", { name: "Edit completed set 1" })).toContainText("5 sec", { timeout: 9000 }); await expect(page.getByRole("timer", { name: "Rest timer" })).toContainText("then it starts"); await expect(timer).toContainText("Get ready", { timeout: 5000 });
  // Halfway through, five seconds on the left alone is two or three each.
  await expect(timer).toContainText("Switch sides", { timeout: 12000 }); await page.getByRole("button", { name: "Stop here" }).click(); await expect(page.getByRole("button", { name: "Edit completed set 2" })).toContainText("3 sec");
  await page.getByRole("button", { name: /^Next: barbell squat/ }).click(); await expect(page.getByLabel("Reps for set 1", { exact: true })).toHaveValue("5"); await page.getByRole("button", { name: "Use a timer instead" }).click(); await expect(page.getByLabel("Seconds for set 1", { exact: true })).toHaveValue("30");
});
test("a member moves their renewal day and sees the price first", async ({ page }) => {
  const asked: Record<string, unknown>[] = []; let next = "2027-01-24T17:23:00Z", answer: { status?: number; json: unknown } = { status: 409, json: { error: "declined" } };
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "memberAccess", identities.member), { plan: "plus", features: [], expiresAt: Timestamp.fromMillis(Date.now() + 33 * 864e5), trialStartedAt: null, updatedAt: Timestamp.now(), updatedBy: identities.admin }));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { recipes: { mode: "premium", requiredPlan: "plus" } } }));
  await page.route("**/rpc/fitx_pay_mine", route => route.fulfill({ json: { open: true, test: true, ways: [], sub: { plan: "plus", months: 1, cents: 9900, status: "active", next, card: "visa ending 4081" } } }));
  const choices = [[1, "2027-02-01", 8, 2500], [15, "2027-02-15", 22, 7000], [24, "2027-01-24", 0, 0], [25, "2027-01-25", 1, 300], [28, "2027-01-28", 4, 1200]].map(([day, date, days, cents]) => ({ day, date: `${date}T06:00:00.000Z`, days, cents }));
  await page.route("**/functions/v1/paystack", route => { const body = route.request().postDataJSON(); asked.push(body); return route.fulfill(body.action === "days" ? { json: { choices, joined: 24, next } } : answer); });
  await login(page, "member"); await page.goto("/membership"); const card = page.getByRole("region", { name: "Your plan", exact: true }); await card.getByRole("button", { name: "Change renewal day" }).click();
  const box = page.getByRole("dialog", { name: "When should Pro renew?" }); await expect(box.getByRole("radio", { name: "24th, your day now, the day you joined" })).toBeChecked(); await expect(box.getByRole("button", { name: "Choose a day" })).toBeDisabled();
  await box.getByRole("radio", { name: "1st" }).click(); await expect(box).toContainText("Today, for 8 extra days"); await expect(box).toContainText("on the 1st of every month"); await expect(box).toContainText("Visa ending 4081"); await page.screenshot({ path: "test-results/renewal-day.png" });
  await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: "test-results/renewal-day-phone.png" }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await box.getByRole("button", { name: "Pay R25 and move to the 1st" }).click(); await expect(box.getByRole("alert")).toContainText("nothing changed"); expect(asked.at(-1)).toMatchObject({ action: "move", day: 1, cents: 2500 });
  answer = { json: { status: "paid", reference: "fitx-x", next: "2027-02-01T06:00:00.000Z" } }; next = "2027-02-01T06:00:00Z"; await box.getByRole("button", { name: "Pay R25 and move to the 1st" }).click(); await expect(page.getByText("Pro now renews on the 1st of every month.")).toBeVisible(); await expect(box).toHaveCount(0); await expect(card).toContainText(/1 Feb/);
});
test("Capitec Pay and Scan to Pay finish on Kilojoy's own screens", async ({ page }) => {
  const ref = "fitx-0a1b2c3d-2222-4222-8333-444455556666", asked: Record<string, unknown>[] = []; let answer: { status?: number; json: unknown } = { status: 409, json: { error: "capitec-none" } }, status = "pending";
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { recipes: { mode: "premium", requiredPlan: "plus" } } }));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "memberAccess", identities.member), { plan: "free", features: [], expiresAt: null, trialStartedAt: null, updatedAt: Timestamp.now(), updatedBy: identities.admin }));
  await page.route("**/rpc/fitx_pay_mine", route => route.fulfill({ json: { open: true, test: true, ways: ["capitec_pay", "eft", "qr"], sub: null } }));
  await page.route("https://files.paystack.co/**", route => route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><path d="M0 0h3v3H0zM5 0h3v3H5zM0 5h3v3H0zM4 4h1v1H4zM6 5h2v1H6zM5 6h1v2H5z"/></svg>` }));
  await page.route("**/functions/v1/paystack", route => { const body = route.request().postDataJSON(); asked.push(body); return route.fulfill(body.action === "checkout" ? answer : { json: { status } }); });
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true), shot = (name: string) => page.screenshot({ path: `test-results/${name}.png`, fullPage: true });
  await login(page, "member"); await page.goto("/membership/checkout?plan=plus"); const form = page.getByRole("region", { name: "Payment" });
  await form.getByRole("radio", { name: /^Capitec Pay/ }).click(); const number = form.getByLabel("Cellphone number on your Capitec account"); await number.fill("011 123 4567"); await form.getByRole("button", { name: "Pay R99" }).click();
  await expect(form.getByRole("alert")).toContainText("like 082 123 4567"); await expect(number).toBeFocused(); expect(asked).toEqual([]);
  await number.fill("+27 82 123 4567"); await form.getByRole("button", { name: "Pay R99" }).click(); await expect(form.getByRole("alert")).toContainText("Capitec couldn't find an app for that number"); expect(asked[0]).toMatchObject({ way: "capitec_pay", once: true, own: true, phone: "0821234567", cents: 9900 }); await shot("capitec-number");
  answer = { json: { reference: ref, seconds: 120 } }; await number.press("Enter"); await expect(form.getByRole("heading", { name: "Approve it in your Capitec app" })).toBeFocused(); await expect(form).toContainText("R99 to 082 ••• 4567"); await expect(form.getByRole("timer")).toContainText("1:5"); await fits(); await page.waitForTimeout(1300); await shot("capitec-wait");
  await page.setViewportSize({ width: 390, height: 844 }); await fits(); await shot("capitec-wait-phone");
  // Going back and paying again carries on with the same request instead of sending another.
  await form.getByRole("button", { name: "Choose another way" }).click(); const before = asked.filter(item => item.action === "checkout").length; await form.getByRole("button", { name: "Pay R99" }).click(); await expect(form.getByRole("timer")).toBeVisible(); expect(asked.filter(item => item.action === "checkout")).toHaveLength(before);
  status = "failed"; await expect(form.getByRole("heading", { name: "That payment didn't go through" })).toBeVisible({ timeout: 15_000 }); status = "pending"; answer = { json: { reference: ref.replace("2222", "3333"), seconds: 2 } };
  await form.getByRole("button", { name: "Send it again" }).click(); await expect(form.getByRole("heading", { name: "The request ran out" })).toBeVisible(); await expect(form).toContainText("don't pay again"); await fits(); await shot("capitec-late-phone");
  await form.getByRole("button", { name: "Choose another way" }).click(); await form.getByRole("radio", { name: /^Scan to Pay/ }).click(); await expect(number).toHaveCount(0); answer = { json: { reference: ref, image: "https://files.paystack.co/qr/one.png" } }; await form.getByRole("button", { name: "Pay R99" }).click();
  await expect(form.getByRole("img", { name: "Payment code to scan" })).toBeVisible(); await expect(form).toContainText("You need a second screen"); expect((await form.getByRole("img", { name: "Payment code to scan" }).boundingBox())!.y).toBeGreaterThan(70); await fits(); await shot("scan-phone"); await page.setViewportSize({ width: 1440, height: 1000 }); await shot("scan");
  status = "paid"; await expect(form.getByRole("heading", { name: "You're in" })).toBeVisible({ timeout: 15_000 }); await page.waitForTimeout(500); await shot("paid"); await expect(page).toHaveURL(new RegExp(`paid=${ref}`), { timeout: 15_000 }); await expect(page.getByText("Payment received. Your plan is open.")).toBeVisible();
});
/* ---------------------------------------------------------------- running */
const PARK = { lat: -26.1076, lng: 28.0567 };
/** A loop that wanders like a street does, `metres` around, with the way someone's pace drifts. */
function loop(metres: number, seed: number, seconds: number) {
  const steps = Math.round(metres / 12), raw: [number, number][] = []; let far = 0;
  for (let i = 0; i <= steps; i++) { const a = i / steps * Math.PI * 2, r = 1 + .28 * Math.sin(a * 2 + seed) + .17 * Math.cos(a * 3 + seed * 2) + .07 * Math.sin(a * 7 + seed * 3); raw.push([Math.sin(a) * r * (1 + (seed % 3) * .25), (1 - Math.cos(a)) * r]); }
  for (let i = 1; i <= steps; i++) far += Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]); const scale = metres / far; let d = 0, t = 0;
  return raw.map(([x, y], i) => { const step = i ? Math.hypot(x - raw[i - 1][0], y - raw[i - 1][1]) * scale : 0; d += step; t += step / metres * seconds * (1 + .22 * Math.sin(i / steps * 9 + seed)); return { lat: PARK.lat + y * scale / 111195, lng: PARK.lng + x * scale / 99850, d, t, h: 1500 + 22 * Math.sin(i / steps * 6 + seed) }; });
}
async function pastRuns(uid: string, list: [days: number, metres: number, pace: number, more?: Record<string, unknown>][]) {
  const { getDocs, collection, deleteDoc } = await import("firebase/firestore");
  await env.withSecurityRulesDisabled(async ctx => { for (const name of ["runs", "runTracks", "workoutLogs"]) for (const old of (await getDocs(collection(ctx.firestore(), "users", uid, name))).docs) await deleteDoc(old.ref);
   for (const [index, [days, metres, pace, more]] of list.entries()) {
    const id = `past-${index}`, points = loop(metres, index * 1.7 + 1, metres / 1000 * pace), typed = more?.sport === "treadmill", at = Timestamp.fromMillis(Date.now() - days * 864e5 - 3600e3), base = { name: "Morning run", sport: "run", distance: Math.round(points.at(-1)!.d), seconds: Math.round(points.at(-1)!.t), climb: 44, kcal: 380, source: typed ? "typed" : "gps", line: typed ? "" : encodeLine(sketch(points)), bests: typed ? {} : bestsOf(points), note: "", feel: 4, shoe: null, guide: null, bridged: 0, breaks: [], ...more };
    await setDoc(doc(ctx.firestore(), "users", uid, "runs", id), { ...base, date: at }); if (!typed) await setDoc(doc(ctx.firestore(), "users", uid, "runTracks", id), { track: encodeTrack(points) }); await setDoc(doc(ctx.firestore(), "users", uid, "workoutLogs", id), { planId: "run", planName: base.name, exercises: [], duration: base.seconds, totalVolume: 0, notes: {}, date: at, run: { sport: base.sport, distance: base.distance } });
  } });
}
/** A pretend phone: positions come when the test sends them, and everything said out loud is written down. */
async function pretendPhone(page: Page) {
  await page.addInitScript(() => { const w = window as any, real = Date.now.bind(Date); w.shift = 0; Date.now = () => real() + w.shift; w.said = []; w.speechSynthesis.speak = (line: SpeechSynthesisUtterance) => { w.said.push(line.text); }; w.fitxLocation = { background: false, watch: (onFix: any) => { w.go = (lat: number, lng: number, accuracy = 5) => onFix({ lat, lng, accuracy, altitude: 1500, at: Date.now() }); return () => { w.go = undefined; }; } }; });
}
test("a run from the first step to the community, with the voice, a pause and a reload on the way", async ({ page }) => {
  test.setTimeout(240_000); await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member2, "profile", "data"), { units: "metric" }, { merge: true })); await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { community: { mode: "free", requiredPlan: "pro", label: "", message: "" } } })); await pretendPhone(page); await page.setViewportSize({ width: 390, height: 844 }); await login(page, "member2"); await page.goto("/run"); await expect(page.getByRole("heading", { name: "Your first line goes here" })).toBeVisible(); await expect(page.getByRole("region", { name: "From zero to 5 km" })).toBeVisible(); await page.waitForTimeout(500); await page.screenshot({ path: "test-results/run-empty-phone.png", fullPage: true });
  await page.getByRole("radio", { name: "Distance" }).click(); await page.getByRole("radio", { name: "3 km" }).click(); await page.getByRole("button", { name: /Steady voice/ }).click(); await page.getByRole("radio", { name: /Loud/ }).click(); await page.waitForTimeout(300); await page.screenshot({ path: "test-results/run-voice-phone.png" }); expect(await page.locator(".go").evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0); await page.keyboard.press("Escape"); await expect(page.getByRole("button", { name: /Loud voice/ })).toBeVisible();
  await page.getByRole("button", { name: "Go", exact: true }).click(); await expect(page.getByText("Looking for you")).toBeVisible(); const way = loop(3300, 2, 3300 * .33);
  const fix = (at: { lat: number; lng: number }, wait = 0) => page.waitForFunction(() => !!(window as any).go).then(() => page.evaluate(([lat, lng, wait]) => { const w = window as any; w.shift += wait; w.go(lat, lng); }, [at.lat, at.lng, wait]));
  await fix(way[0]); await expect(page.getByText("Good signal")).toBeVisible(); await page.screenshot({ path: "test-results/run-ready-phone.png" });
  await page.getByRole("button", { name: "Start" }).click(); await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  let index = 0, passed = 0; const until = async (metres: number) => { while (index < way.length - 1 && way[index].d < metres) { index++; const wait = Math.round((way[index].t - passed) * 1000); passed = way[index].t; await fix(way[index], wait); } };
  await until(1250); await expect(page.locator(".run-big strong")).toHaveText(/^1\.2/); await expect(page.getByRole("progressbar", { name: "Goal" })).toHaveAttribute("aria-valuenow", /^4[0-3]$/); await page.screenshot({ path: "test-results/run-live-phone.png" });
  // Pocket mode ignores a tap and opens for a hold.
  await page.getByRole("button", { name: "Pocket" }).click(); const lock = page.getByRole("button", { name: "Hold to open" }); await expect(lock).toBeVisible(); await page.screenshot({ path: "test-results/run-pocket-phone.png" }); await lock.click(); await expect(lock).toBeVisible(); await lock.hover(); await page.mouse.down(); await page.waitForTimeout(1500); await page.mouse.up(); await expect(lock).toHaveCount(0);
  // A closed tab loses nothing. After a minute away it comes back paused.
  await page.getByRole("button", { name: "Pause" }).click(); await expect(page.getByText("Paused", { exact: true })).toBeVisible(); await page.screenshot({ path: "test-results/run-paused-phone.png" }); const said: string[] = await page.evaluate(() => (window as any).said); await page.waitForTimeout(500); await page.reload(); await expect(page.locator(".run-big strong")).toHaveText(/^1\.2/); await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Leave", exact: true }).click(); await page.getByRole("button", { name: "Pause and leave" }).click(); await expect(page.getByRole("region", { name: "Unfinished" })).toContainText("1.2"); await page.getByRole("button", { name: "Carry on" }).click(); await page.getByRole("button", { name: "Carry on" }).click();
  await until(3300); await expect(page.getByText("Goal reached")).toBeVisible(); said.push(...await page.evaluate(() => (window as any).said)); expect(said.filter(line => /^One down! \d+ /.test(line))).toHaveLength(1); expect(said.some(line => /^Halfway!/.test(line))).toBe(true); expect(said.filter(line => /That's the goal/.test(line))).toHaveLength(1); expect(said.some(line => /undefined|NaN/.test(line))).toBe(false);
  await page.getByRole("button", { name: "Pause" }).click(); await page.getByRole("button", { name: "Finish" }).click(); await expect(page.getByRole("heading", { name: "Your very first line." })).toBeVisible(); await expect(page.locator(".run-done-far strong")).toHaveText(/^3\.(2|3)/); await page.waitForTimeout(3000); await page.screenshot({ path: "test-results/run-done-phone.png", fullPage: true });
  await page.getByRole("radio", { name: "Good" }).click(); await page.getByLabel("Name").fill("Zoo Lake loop"); await page.getByLabel("Note to yourself").fill("Hot out"); await page.getByRole("button", { name: "Save and finish" }).click(); 
  await expect(page.getByRole("heading", { name: "Zoo Lake loop" })).toBeVisible(); await expect(page.getByText("Hot out")).toBeVisible(); await expect(page.getByRole("region", { name: "Splits" }).getByRole("listitem")).toHaveCount(4); await page.waitForTimeout(600);
  await expect(async () => { const [run, log, track] = await Promise.all(["runs", "workoutLogs", "runTracks"].map(async name => { let found: any[] = []; await env.withSecurityRulesDisabled(async ctx => { const { getDocs, collection } = await import("firebase/firestore"); found = (await getDocs(collection(ctx.firestore(), "users", identities.member2, name))).docs.map(item => item.data()); }); return found; })); expect(run).toHaveLength(1); expect(run[0]).toMatchObject({ name: "Zoo Lake loop", note: "Hot out", feel: 4, sport: "run" }); expect(run[0].breaks.length).toBeGreaterThan(0); expect(log.filter(item => item.planId === "run")).toMatchObject([{ planName: "Zoo Lake loop" }]); expect(track[0].track.length).toBeGreaterThan(500); }).toPass({ timeout: 15_000 });
  { const box = await page.locator(".run-stage-map").boundingBox(), canvas = await page.locator(".run-stage-map canvas").boundingBox(); expect(Math.abs(box!.height - canvas!.height)).toBeLessThan(2); expect(Math.abs(box!.width - canvas!.width)).toBeLessThan(2); } await page.screenshot({ path: "test-results/run-activity-phone.png", fullPage: true });
  await page.getByRole("button", { name: "Switch to light mode" }).click(); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/run-activity-phone-light.png", fullPage: true }); await page.getByRole("button", { name: "Switch to dark mode" }).click(); await page.waitForTimeout(900);
  // Shared as a shape. The place itself never leaves the phone.
  await page.getByRole("button", { name: "Share" }).click(); if (await page.getByRole("button", { name: "Join the community" }).count()) await page.getByRole("button", { name: "Join the community" }).click(); await expect(page.getByRole("radio", { name: /Just the shape/ })).toBeChecked(); await page.waitForTimeout(400); await page.screenshot({ path: "test-results/run-share-phone.png" });
  const sent = page.waitForRequest(request => /fitx_social_post/.test(request.url())); await page.getByLabel("Your post").fill("First one!"); await page.getByRole("dialog").getByRole("button", { name: "Share", exact: true }).click(); const details = (await sent).postDataJSON().p_details; expect(details.place).toBeUndefined(); expect(decodeLine(details.route).every((point: { lat: number; lng: number }) => Math.abs(point.lat) < 1 && Math.abs(point.lng) < 1)).toBe(true); await expect(page.getByText("Shared with the community")).toBeVisible();
  await page.goto("/community"); const post = page.getByRole("article").filter({ hasText: "Zoo Lake loop" }); await expect(post).toContainText("Went for a run"); await expect(post.getByRole("img", { name: "The shape of the route" })).toBeVisible(); await expect(post.getByRole("button", { name: "See it on the map" })).toHaveCount(0); await post.scrollIntoViewIfNeeded(); await page.screenshot({ path: "test-results/run-post-phone.png" });
  await page.getByRole("tab", { name: "People" }).click(); await page.getByRole("button", { name: "Put me on the board" }).click(); await expect(page.getByRole("region", { name: "Distance this week" }).getByRole("button", { name: /You, 3\.\d km/ })).toBeVisible();
  await page.goto("/dashboard"); await expect(page.getByRole("link", { name: /On foot this week/ })).toContainText("3."); await page.goto("/records"); await page.getByRole("button", { name: /Personal bests/i }).first().click(); await expect(page.getByText("1 km run")).toBeVisible();
});
test("a wall of runs, bests, shoes, a session, a race and a file from a watch", async ({ page }) => {
  test.setTimeout(180_000); await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member2, "profile", "data"), { units: "metric" }, { merge: true })); await pastRuns(identities.member2, [[1, 5200, 345], [3, 3100, 372], [6, 8000, 365], [8, 5050, 332, { name: "Parkrun" }], [11, 4000, 380, { sport: "treadmill", name: "Lunch treadmill run" }], [15, 10200, 371, { name: "Long one" }], [22, 6100, 352], [24, 2400, 720, { sport: "walk", name: "Evening walk" }], [30, 21400, 382, { name: "Soweto half" }], [37, 3300, 366], [40, 18000, 160, { sport: "ride", name: "Cradle ride" }], [45, 5000, 358], [52, 4100, 361], [60, 7000, 349]]);
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member2, "runSettings", "main"), { weekGoal: 20000, shoes: [{ id: "s1", name: "Blue Asics", worn: 610000 }, { id: "s2", name: "Trail shoes", worn: 80000 }] }));
  await pretendPhone(page); await page.setViewportSize({ width: 1440, height: 900 }); await login(page, "member2"); await page.goto("/run"); const wall = page.getByRole("region", { name: "Your lines" }); await expect(wall.getByRole("link")).toHaveCount(12); await page.waitForTimeout(600); await page.screenshot({ path: "test-results/run-hub.png", fullPage: true }); await wall.getByRole("button", { name: "Show more" }).click(); await expect(wall.getByRole("link")).toHaveCount(14);
  await expect(page.getByRole("region", { name: "Best times" }).getByRole("link", { name: /Half marathon/ })).toBeVisible(); await expect(page.getByRole("region", { name: "Shoes" })).toContainText("Getting tired"); await expect(page.getByRole("region", { name: "Medals" }).locator(".is-won")).not.toHaveCount(0); await expect(page.getByRole("region", { name: "From zero to 5 km" })).toHaveCount(0);
  // Go once vanished into a blue brand. It stands out in any of them now.
  for (const primaryHsl of ["221 83% 53%", "42 92% 48%", "0 0% 14%"]) { await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "branding"), { primaryHsl })); await page.reload(); const button = page.getByRole("button", { name: "Go", exact: true }); await expect(button).toBeInViewport({ ratio: 1 }); expect(await button.evaluate(el => { const pen = document.createElement("canvas").getContext("2d")!, light = (colour: string) => { pen.fillStyle = colour; pen.fillRect(0, 0, 1, 1); const [r, g, b] = [...pen.getImageData(0, 0, 1, 1).data].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; }, on = light(getComputedStyle(el).backgroundColor), ground = light(getComputedStyle(document.querySelector(".land-near")!).fill), words = light(getComputedStyle(el).color); return Math.min((on + .05) / (ground + .05), (on + .05) / (words + .05)); })).toBeGreaterThan(7); }
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "branding"), {})); await page.reload(); await expect(wall.getByRole("link")).toHaveCount(12);
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300); await page.screenshot({ path: "test-results/run-hub-phone.png", fullPage: true }); await page.setViewportSize({ width: 1440, height: 900 }); await page.getByRole("button", { name: "Switch to light mode" }).click(); await page.waitForTimeout(700); await page.screenshot({ path: "test-results/run-hub-light.png", fullPage: true }); await page.getByRole("button", { name: "Switch to dark mode" }).click();
  // The place can be found from the map only without its ends.
  await wall.getByRole("link", { name: /Parkrun/ }).click(); await expect(page.getByRole("heading", { name: "Parkrun" })).toBeVisible(); await expect(page.getByRole("region", { name: "Hills" })).toBeVisible(); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/run-activity.png", fullPage: true });
  const download = page.waitForEvent("download"); await page.getByRole("button", { name: "Download as GPX" }).click(); const file = await download; expect(file.suggestedFilename()).toMatch(/^parkrun-.*\.gpx$/); const gpx = await readFile((await file.path())!, "utf8"); expect(gpx).toContain("<trkpt");
  await page.getByRole("button", { name: "Edit" }).click(); await page.getByLabel("Shoes").selectOption({ label: "Blue Asics" }); await page.getByRole("button", { name: "Save" }).click(); await expect(page.getByText("in the Blue Asics")).toBeVisible();
  await page.getByRole("button", { name: "Race this one" }).click(); const way = loop(5050, 1.7 * 3 + 1, 1300), fix = (at: { lat: number; lng: number }, wait = 0) => page.waitForFunction(() => !!(window as any).go).then(() => page.evaluate(([lat, lng, wait]) => { const w = window as any; w.shift += wait; w.go(lat, lng); }, [at.lat, at.lng, wait])); await fix(way[0]); await page.getByRole("button", { name: "Start" }).click(); await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  let before = 0; for (const point of way.slice(1, 60)) { const wait = Math.round((point.t - before) * 1000); before = point.t; await fix(point, wait); } await expect(page.getByText(/ahead of last time/)).toBeVisible(); await expect(page.locator(".map-pin.is-ghost")).toBeVisible(); await page.waitForTimeout(1200); await page.screenshot({ path: "test-results/run-race.png" }); await page.getByRole("button", { name: "Leave", exact: true }).click(); await page.getByRole("button", { name: "Pause and leave" }).click(); await page.getByRole("button", { name: "Throw away" }).click(); await page.getByRole("button", { name: "Throw it away" }).click();
  // A guided session says what to do.
  await page.getByRole("radio", { name: "Session" }).click(); await page.getByRole("combobox", { name: "Which session?" }).selectOption("pyramid"); await page.screenshot({ path: "test-results/run-session.png" }); await page.getByRole("button", { name: "Go", exact: true }).click(); await page.setViewportSize({ width: 390, height: 844 }); await fix(way[0]); await page.getByRole("button", { name: "Start" }).click(); await expect(page.getByRole("button", { name: "Pause" })).toBeVisible(); await expect(page.locator(".guide-step")).toContainText("Warm up");
  for (let i = 0; i < 100; i++) { await fix(way[i % way.length], 5000); } await expect(page.locator(".guide-step")).toContainText("Fast"); await page.screenshot({ path: "test-results/run-guided-phone.png" }); expect(await page.evaluate(() => (window as any).said.filter((line: string) => /quicker|warm up/i.test(line)).length)).toBe(2); await page.getByRole("button", { name: "Leave", exact: true }).click(); await page.getByRole("button", { name: "Pause and leave" }).click(); await page.getByRole("button", { name: "Throw away" }).click(); await page.getByRole("button", { name: "Throw it away" }).click();
  // From a watch.
  await page.getByRole("button", { name: "Add one you did" }).click(); await page.getByLabel("Choose GPX or TCX files").setInputFiles([{ name: "garmin.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from(gpx.replace(/<name>.*?<\/name>/, "<name>From my watch</name>").replaceAll(/<time>(\d{4})/g, (_, year) => `<time>${Number(year) - 1}`)) }, { name: "same.gpx", mimeType: "application/gpx+xml", buffer: Buffer.from(gpx) }]); await expect(page.getByText("From my watch")).toBeVisible(); await expect(page.getByText(/same\.gpx: you already have this one/)).toBeVisible(); await page.waitForTimeout(300); await page.screenshot({ path: "test-results/run-import-phone.png" }); await page.getByRole("button", { name: "Add it" }).click(); await page.getByRole("button", { name: "Show more" }).click(); await expect(wall.getByRole("link", { name: /From my watch/ })).toBeVisible();
  await wall.getByRole("link", { name: /From my watch/ }).click(); await page.getByRole("button", { name: /Delete this run/ }).click(); await page.getByRole("button", { name: "Delete", exact: true }).click(); await expect(wall).toBeVisible(); await expect(page.getByText("From my watch")).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

/* ---------------------------------------------------------------- getting in, and phones */
test("an emailed link signs someone in, on the same phone and on another one", async ({ page, browser }) => {
  test.setTimeout(120_000); const codes = async (mail: string) => { const list = (await (await fetch("http://127.0.0.1:9099/emulator/v1/projects/demo-fitx-workspaces/oobCodes")).json()).oobCodes as { email: string; requestType: string; oobLink: string }[]; return list.filter(item => item.email === mail && item.requestType === "EMAIL_SIGNIN").at(-1)!.oobLink; };
  await page.goto("/auth"); await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible(); await expect(page.getByRole("button", { name: "Email me a sign-in link" })).toHaveCount(0); await expect(page.getByRole("button", { name: /Apple|Facebook|Microsoft/ })).toHaveCount(0);
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "branding"), { signInLink: true, signInApple: true }, { merge: true })); await page.reload(); await expect(page.getByRole("button", { name: "Continue with Apple" })).toBeVisible();
  const ask = async () => { await page.getByRole("button", { name: "Email me a sign-in link" }).click(); await expect(page.getByLabel("Password", { exact: true })).toHaveCount(0); await page.getByLabel("Email", { exact: true }).fill("member2@fitx.test"); await page.getByRole("button", { name: "Send me a link" }).click(); await expect(page.getByRole("status")).toContainText("We've sent a sign-in link to member2@fitx.test"); return codes("member2@fitx.test"); };
  const link = await ask(); await page.goto(link); await expect(page).toHaveURL(/\/dashboard$/); expect(page.url()).not.toContain("oobCode"); await page.reload(); await expect(page).toHaveURL(/\/dashboard$/); await expect(page.locator("main").first()).toBeVisible();
  // A second phone never saw the address, so it asks. A spent link says so instead of failing quietly.
  const other = await browser.newContext(), phone = await other.newPage(); await phone.goto(link); await expect(phone.getByRole("heading", { name: "Almost in" })).toBeVisible(); await phone.getByLabel("Email", { exact: true }).fill("member2@fitx.test"); await phone.getByRole("button", { name: "Sign In", exact: true }).click(); await expect(phone.getByRole("alert")).toContainText("already used or is too old");
  await page.getByRole("button", { name: "Account menu" }).click(); await page.getByRole("menuitem", { name: "Log out" }).click(); await page.goto("/auth"); await expect(page.getByText("Last time on this device you used an emailed link.")).toBeVisible();
  const fresh = await ask(); await phone.goto(fresh); await phone.getByLabel("Email", { exact: true }).fill("member2@fitx.test"); await phone.getByRole("button", { name: "Sign In", exact: true }).click(); await expect(phone).toHaveURL(/\/dashboard$/); await other.close();
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "branding"), {}));
});

test("Kilojoy opens with a fingerprint, stays shut without one, and never locks in the middle of a workout", async ({ browser }) => {
  // Browsers only do this for a named site, so not for 127.0.0.1.
  test.setTimeout(120_000); const page = await (await browser.newContext({ baseURL: "http://localhost:4173" })).newPage(); await pretendPhone(page); const device = await page.context().newCDPSession(page); await device.send("WebAuthn.enable"); const { authenticatorId } = await device.send("WebAuthn.addVirtualAuthenticator", { options: { protocol: "ctap2", transport: "internal", hasUserVerification: true, isUserVerified: true, hasResidentKey: true, automaticPresenceSimulation: true } });
  const hide = (hidden: boolean) => page.evaluate(hidden => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => hidden ? "hidden" : "visible" }); document.dispatchEvent(new Event("visibilitychange")); }, hidden), door = page.getByRole("main", { name: "Kilojoy is locked" });
  await login(page, "member"); await page.goto("/settings"); await page.getByRole("button", { name: "Account", exact: true }).click(); const row = page.getByRole("switch", { name: /^Open with/ }); await row.scrollIntoViewIfNeeded(); await expect(row).not.toBeChecked(); await row.click(); await expect(row).toBeChecked(); await page.getByLabel("Ask me").selectOption({ label: "every time" }); await page.screenshot({ path: "test-results/lock-settings.png" });
  await page.goto("/nutrition"); await expect(door).toBeVisible(); await expect(page.getByRole("navigation", { name: "Member navigation" })).toHaveCount(0); await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: "test-results/lock-phone.png" });
  // Someone else's finger.
  await device.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: false }); await door.getByRole("button", { name: "Unlock" }).click(); await expect(door).toContainText("That didn't work", { timeout: 70_000 }); await page.waitForTimeout(600); await page.screenshot({ path: "test-results/lock-wrong.png" }); await device.send("WebAuthn.setUserVerified", { authenticatorId, isUserVerified: true }); await door.getByRole("button", { name: "Unlock" }).click(); await expect(door).toHaveCount(0); await expect(page).toHaveURL(/\/nutrition$/);
  // Coming back finds things the way they were left.
  await page.getByRole("button", { name: /Add food to Breakfast/ }).first().click(); await page.getByLabel("Search foods").fill("pap"); await hide(true); await page.waitForTimeout(60); await hide(false); await expect(door).toBeVisible(); await door.getByRole("button", { name: "Unlock" }).click(); await expect(door).toHaveCount(0); await expect(page.getByLabel("Search foods")).toHaveValue("pap"); await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "More member features" }).click(); await page.getByRole("navigation", { name: "All member features" }).getByRole("link", { name: "Run" }).click(); await page.getByRole("button", { name: "Go", exact: true }).click(); await expect(page).toHaveURL(/\/run\/live$/); await hide(true); await page.waitForTimeout(60); await hide(false); await page.waitForTimeout(300); await expect(door).toHaveCount(0);
  // Signing out is always possible, and takes the lock with it.
  await page.goto("/dashboard"); await door.getByRole("button", { name: "Sign out" }).click(); await expect(door).toHaveCount(0); await login(page, "member"); await page.reload(); await expect(door).toHaveCount(0); expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("fitx-lock:")))).toEqual([]);
  await page.context().close();
});

test("the food window fits a phone, counts in grams, and the menu lights up one page", async ({ page }) => {
  test.setTimeout(90_000); await page.setViewportSize({ width: 360, height: 740 });
  await page.route("**/functions/v1/fatsecret", route => route.fulfill({ json: { ok: true, data: route.request().postDataJSON().action === "search" ? { foods: { food: [{ food_id: "1", food_name: "Beef Steak", food_type: "Generic", food_description: "Per 1 oz" }] } } : { food: { food_id: "1", food_name: "Beef Steak", servings: { serving: [{ serving_id: "7", serving_description: "1 oz boneless, cooked", metric_serving_amount: "28.35", metric_serving_unit: "g", calories: "71", protein: "7.7", carbohydrate: "0", fat: "4.2" }, { serving_id: "8", serving_description: "1 medium (yield after cooking, bone removed)", metric_serving_amount: "200", metric_serving_unit: "g", calories: "500", protein: "54", carbohydrate: "0", fat: "30" }] } } } } }));
  await login(page, "member"); await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member, "profile", "data"), { units: "metric" }, { merge: true })); await page.goto("/nutrition"); await page.getByRole("button", { name: /Add food to Breakfast/ }).first().click(); const box = page.getByRole("dialog"); await box.getByLabel("Search foods").fill("beef"); await box.getByRole("button", { name: /Beef Steak Per/ }).click();
  await expect(box.getByLabel("How much")).toHaveValue("100"); await expect(box.getByLabel("Measured in")).toHaveValue("0"); await box.getByLabel("How much").fill("150"); const add = box.getByRole("button", { name: "Add 375 kcal" }); await expect(add).toBeInViewport({ ratio: 1 }); expect(await box.evaluate(el => [el.scrollWidth - el.clientWidth, Math.max(...[...el.querySelectorAll("*")].map(item => item.getBoundingClientRect().right)) <= innerWidth])).toEqual([0, true]);
  await box.getByLabel("Measured in").selectOption({ label: "1 oz boneless, cooked" }); await expect(box.getByLabel("How much")).toHaveValue("1"); await box.getByRole("button", { name: "More", exact: true }).click(); await expect(box.getByLabel("How much")).toHaveValue("1.5"); await box.getByLabel("Measured in").selectOption({ label: "grams" }); await box.getByLabel("How much").fill("150"); await add.click(); await expect(box).toHaveCount(0); await expect(page.getByText("150 g").first()).toBeVisible();
  await page.goto("/exercise-library"); await page.goto("/nutrition"); await page.getByRole("button", { name: "More member features" }).click(); const menu = page.getByRole("navigation", { name: "All member features" }); await expect(menu.locator("[aria-current=page]")).toHaveCount(1); await expect(menu.getByRole("link", { name: "Nutrition" })).toHaveAttribute("aria-current", "page");
});

test("South African foods show at once, work when the food service is down, and save its allowance", async ({ page }) => {
  const asked: string[] = []; let down = false;
  await page.route("**/functions/v1/fatsecret", route => { const { action, query } = route.request().postDataJSON(); asked.push(`${action}:${query}`); return down ? route.fulfill({ status: 500, json: { ok: false, error: "limit" } }) : route.fulfill({ json: { ok: true, data: { foods: { food: [{ food_id: "77", food_name: "Papaya Juice", food_type: "Generic", food_description: "Per 100g - Calories: 57kcal | Fat: 0.15g | Carbs: 14.51g | Protein: 0.17g" }] } } } }); });
  await page.setViewportSize({ width: 390, height: 844 }); await login(page, "member"); await page.goto("/nutrition"); await page.getByRole("button", { name: /add food to breakfast/i }).first().click();
  const box = page.getByRole("dialog"), search = box.getByLabel("Search foods"); await search.pressSequentially("pap", { delay: 60 });
  const rows = box.locator("button", { hasText: "Calories:" }); await expect(rows.first()).toContainText("Stiff pap"); expect(asked).toHaveLength(0); await expect(rows.filter({ hasText: "Papaya Juice" })).toHaveCount(1); expect(asked).toEqual(["search:pap"]);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/food-list.png` });
  down = true; await search.fill("magwinya"); await expect(rows.first()).toContainText("Vetkoek"); await page.waitForTimeout(2500); await expect(box.getByText("Food search failed")).toHaveCount(0);
  await rows.first().click(); await expect(box.getByText("Worked out from a typical home recipe")).toBeVisible(); await box.getByLabel("Measured in").selectOption({ label: "1 vetkoek" });
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/food-portion.png` });
  await box.getByRole("button", { name: "Add 254 kcal" }).click(); await expect(page.getByRole("button", { name: "Remove Vetkoek" })).toBeVisible();
});

test("a new member joins with a coach's code, leaves and comes back", async ({ page, browser }) => {
  test.setTimeout(150000); const other = await browser.newContext({ viewport: { width: 390, height: 844 } }), member = await other.newPage();
  await member.route("**/fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
  const fixture = (status: string) => env.withSecurityRulesDisabled(async ctx => { const second = doc(ctx.firestore(), "coachAssignments", "fixture-second-assignment"); await updateDoc(doc(ctx.firestore(), "coachAssignments", "community-second-assignment"), { status }); if ((await getDoc(second)).exists()) await updateDoc(second, { status }); }); await fixture("archived");
  const fits = async (target: Page) => expect(await target.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  try {
    await login(page, "coach"); await page.goto("/admin/coaching"); const card = page.getByRole("region", { name: "Invite your people" });
    await expect(card.getByLabel("Your code")).toHaveText(/^[A-Z2-9]{3} [A-Z2-9]{3}$/); const first = (await card.getByLabel("Your code").innerText()).replace(" ", "");
    await page.screenshot({ path: "test-results/coach-invite-desktop.png", fullPage: true });
    // A coach with nobody yet is shown how to begin.
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "coachAssignments", "fixture-assignment"), { status: "archived" })); await page.goto("/admin"); await expect(page.getByRole("region", { name: "Get started" }).getByRole("link")).toHaveCount(3); await page.getByRole("button", { name: /Switch to light mode/ }).click(); await page.screenshot({ path: "test-results/coach-start-light.png", fullPage: true });
    await env.withSecurityRulesDisabled(ctx => updateDoc(doc(ctx.firestore(), "coachAssignments", "fixture-assignment"), { status: "active" })); await expect(page.getByRole("region", { name: "Your members" }).getByRole("link", { name: /Alex Member/ })).toBeVisible(); await page.screenshot({ path: "test-results/coach-home-light.png", fullPage: true }); await page.goto("/admin/coaching");
    await card.getByRole("button", { name: "Show the code full size" }).click(); await expect(page.getByRole("dialog").getByRole("img", { name: /Square code/ })).toBeVisible(); await page.screenshot({ path: "test-results/coach-invite-big.png" }); await page.keyboard.press("Escape");
    await card.getByRole("button", { name: "Get a new code" }).click(); await page.getByRole("alertdialog").getByRole("button", { name: "Get a new code" }).click(); await expect(card.getByLabel("Your code")).not.toHaveText(`${first.slice(0, 3)} ${first.slice(3)}`);
    const code = (await card.getByLabel("Your code").innerText()).replace(" ", "");
    // Someone who has never used the app opens the link, signs up, sets up a profile and lands on the invitation.
    await member.goto(`/join/${code}`); await expect(member.getByRole("heading", { name: "You're invited to train with a coach" })).toBeVisible(); await member.screenshot({ path: "test-results/join-visitor.png" }); await fits(member);
    await member.getByRole("link", { name: "I have an account" }).click(); await expect(member.getByText("we'll take you straight back to your coach's invitation", { exact: false })).toBeVisible();
    await member.getByLabel("Email", { exact: true }).fill("member2@fitx.test"); await member.getByLabel("Password", { exact: true }).fill(password); await member.getByRole("button", { name: "Sign In", exact: true }).click();
    await expect(member.getByRole("heading", { name: /^Train with .+\?$/ })).toBeVisible(); await member.screenshot({ path: "test-results/join-ready.png", fullPage: true }); await fits(member);
    await member.getByLabel(/What do you want to work on/).fill("Run my first 5 km"); await member.getByRole("button", { name: /^Connect with/ }).click(); await expect(member.getByRole("heading", { name: /^You're connected with/ })).toBeVisible(); await member.screenshot({ path: "test-results/join-done.png" });
    const row = page.getByRole("region", { name: "Member list" }).getByRole("button", { name: /Run my first 5 km/ }); await expect(row).toBeVisible(); await row.click();
    await page.getByRole("button", { name: "Change" }).click(); await page.getByLabel("Goal", { exact: true }).fill("Run 10 km"); await page.getByRole("button", { name: "Save", exact: true }).click(); await expect(page.getByText("Goal saved")).toBeVisible();
    // The trial is over and the coach library costs money, but what your own coach shares stays free.
    await env.withSecurityRulesDisabled(async ctx => { const db = ctx.firestore(); await setDoc(doc(db, "siteSettings", "access"), { features: { library: { mode: "premium", requiredPlan: "pro" }, community: { mode: "premium", requiredPlan: "pro" } } }); await setDoc(doc(db, "memberAccess", identities.member2), { plan: "free", features: [], expiresAt: null, trialStartedAt: Timestamp.fromMillis(Date.now() - 20 * 864e5), updatedAt: Timestamp.now(), updatedBy: identities.admin }); });
    await page.getByLabel("Programme title", { exact: true }).fill("Easy first week"); await page.getByLabel("Instructions & what to bring", { exact: true }).fill("Take it slowly."); await page.getByLabel("Exercise 1", { exact: true }).fill("Bodyweight squat"); await page.getByRole("button", { name: "Share programme", exact: true }).click(); await expect(page.getByRole("heading", { name: "Easy first week", exact: true })).toBeVisible();
    await member.goto("/library"); await expect(member.getByRole("link", { name: "View membership", exact: true })).toBeVisible(); await member.goto("/coaching"); const plan = member.getByRole("article").filter({ hasText: "Easy first week" }); await expect(plan).toBeVisible(); await expect(member.getByRole("link", { name: /Explore the coach library/ })).toHaveCount(0);
    await plan.locator("summary").click(); await plan.getByRole("button", { name: "Mark complete", exact: true }).click(); await expect(page.getByText("Member marked complete", { exact: true })).toBeVisible(); await expect(member.getByText("Run 10 km")).toBeVisible(); await member.screenshot({ path: "test-results/my-coach-mobile.png", fullPage: true }); await fits(member);
    // Their own coach's groups are open too, though Community costs money on their plan.
    await member.goto("/community?view=groups"); await expect(member.getByText("Your groups", { exact: true })).toBeVisible(); await expect(member.getByRole("link", { name: "View membership", exact: true })).toHaveCount(0); await member.goto("/coaching");
    await member.getByRole("button", { name: "Leave coach" }).click(); await member.getByRole("alertdialog").getByRole("button", { name: "Leave coach" }).click(); await expect(member.getByLabel("Coach code")).toBeVisible(); await expect(row).toHaveCount(0);
    // An old code no longer works, and typing the new one by hand does.
    await member.getByLabel("Coach code").fill(first.toLowerCase()); await member.getByRole("button", { name: "Next" }).click(); await expect(member.getByRole("heading", { name: "That code doesn't work" })).toBeVisible(); await member.screenshot({ path: "test-results/join-wrong.png" });
    await member.getByLabel("Coach code").fill(`${code.slice(0, 3)} ${code.slice(3)}`); await member.getByRole("button", { name: "Next" }).click(); await member.getByRole("button", { name: /^Connect with/ }).click(); await expect(member.getByRole("heading", { name: /^You're connected with/ })).toBeVisible();
    await page.goto("/admin/coaching"); await page.getByRole("region", { name: "Member list" }).getByRole("button", { name: /Run 10 km/ }).click(); await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: "test-results/coach-member-mobile.png", fullPage: true }); await fits(page);
    await page.getByRole("button", { name: "End coaching" }).click(); await page.getByRole("alertdialog").getByRole("button", { name: "End coaching" }).click(); await expect(page.getByText(/Coaching has ended, so/)).toBeVisible();
    await page.getByRole("button", { name: "All members" }).click(); await page.getByRole("button", { name: /^Show \d+ ended$/ }).click(); await expect(page.getByRole("region", { name: "Member list" }).getByRole("button", { name: /Run 10 km/ })).toBeVisible(); await page.screenshot({ path: "test-results/coach-members-mobile.png", fullPage: true }); await fits(page);
  } finally { await fixture("active"); await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: {} })); await other.close(); }
});
test("a coach writes a recipe that works itself out, and only their member sees it", async ({ page, browser }) => {
  test.setTimeout(150000); const other = await browser.newContext(), member = await other.newPage();
  try {
    await login(page, "coach"); await page.goto("/admin/content?tab=recipes"); await page.screenshot({ path: "test-results/coach-recipes-empty.png" }); await page.getByRole("button", { name: "New recipe" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Coach's oats bowl"); await page.getByRole("combobox", { name: "Meal" }).selectOption("breakfast"); await page.getByLabel("Servings").fill("1"); await page.getByLabel(/A tip from you/).fill("Eat it an hour before you train."); const stored = await fakeStorage(page); await page.getByLabel("Photo of the dish").setInputFiles("public/icon-512.png");
    const add = async (i: number, amount: string, typed: string, pick: string, unit?: string) => { await page.getByLabel(`Ingredient ${i}`, { exact: true }).fill(typed); await page.getByRole("option", { name: new RegExp(`^${pick}`) }).first().click(); if (unit) await page.getByLabel(`Unit ${i}`, { exact: true }).selectOption({ label: unit }); await page.getByLabel(`Amount ${i}`, { exact: true }).fill(amount); };
    await add(1, "50", "rolled", "Rolled oats"); await add(2, "1", "low fat m", "Low fat milk", "cups"); await add(3, "1", "banan", "Banana");
    await expect(page.getByLabel("Calories in one serving")).not.toHaveValue("0"); const allergens = page.getByRole("region", { name: "Allergens" });
    for (const name of ["Milk", "Gluten"]) await expect(allergens.getByRole("button", { name, exact: true })).toHaveAttribute("aria-pressed", "true"); await expect(page.getByRole("button", { name: "Vegan", exact: true })).toBeDisabled();
    await allergens.getByRole("button", { name: "Milk", exact: true }).click(); await expect(allergens.getByRole("alert")).toContainText("milk"); await allergens.getByRole("button", { name: "Milk", exact: true }).click();
    await page.getByRole("button", { name: "Vegetarian", exact: true }).click(); await page.getByRole("textbox", { name: "Method" }).fill("1. Simmer the oats in the milk.\n2. Slice the banana on top."); await page.screenshot({ path: "test-results/coach-recipe-editor.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: "test-results/coach-recipe-editor-mobile.png", fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole("button", { name: "Publish recipe" }).click(); await expect(page.getByText("Your members can see it")).toBeVisible(); expect([...stored]).toEqual([expect.stringMatching(/^users\/.+\/recipes\//)]); await page.screenshot({ path: "test-results/coach-recipes.png", fullPage: true });
    await page.getByRole("button", { name: "Edit", exact: true }).click(); await expect(page.getByLabel("Unit 2", { exact: true })).toHaveValue("cup"); await expect(page.getByRole("textbox", { name: "Method" })).toHaveValue("Simmer the oats in the milk.\nSlice the banana on top."); await page.getByRole("button", { name: "Close" }).click();
    await login(member, "member"); await member.goto("/coaching"); await member.getByRole("button", { name: /Coach's oats bowl/ }).first().click(); const box = member.getByRole("dialog"); await expect(box.getByText("1 cup low fat milk")).toBeVisible(); await expect(box.getByText(/^Contains milk/)).toBeVisible(); await expect(box.getByText("Eat it an hour before you train.")).toBeVisible(); await member.screenshot({ path: "test-results/coach-recipe-member.png" }); await member.keyboard.press("Escape");
    await member.goto("/recipes"); await member.getByLabel("Search recipes").fill("oats bowl"); await expect(member.getByRole("button", { name: /Coach's oats bowl/ }).first()).toBeVisible(); await member.getByRole("button", { name: "Filters" }).click(); await member.getByLabel(/Leave out/).fill("milk"); await expect(member.getByRole("button", { name: /Coach's oats bowl/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Delete Coach's oats bowl" }).click(); await page.getByRole("button", { name: "Delete recipe" }).click(); await expect(page.getByText("Share what you cook")).toBeVisible(); await expect.poll(() => stored.size).toBe(0);
  } finally { await other.close(); }
});
test("a published workout plan can be added and started by a member", async ({ page, browser }) => {
  test.setTimeout(120000); const other = await browser.newContext(), member = await other.newPage();
  try {
    await login(page, "coach"); await page.goto("/admin/content"); await page.getByRole("button", { name: "New workout plan" }).first().click();
    await page.getByLabel("Name", { exact: true }).fill("Two day strength"); await page.getByLabel("Name of day 1").fill("Push"); await page.getByLabel("Find exercises").fill("bench pre"); await page.getByRole("button", { name: "Add Barbell bench press", exact: true }).click(); await page.getByLabel("Sets of Barbell bench press").fill("4");
    await page.getByRole("button", { name: "Add a day" }).click(); await page.getByLabel("Find exercises").fill("goblet"); await page.getByRole("button", { name: "Add Dumbbell goblet squat", exact: true }).click(); await page.screenshot({ path: "test-results/plan-builder.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 }); await page.screenshot({ path: "test-results/plan-builder-mobile.png", fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await page.setViewportSize({ width: 1440, height: 1000 });
    await page.getByRole("button", { name: "Publish to members" }).click(); await expect(page.getByText("2 days. Members can see it.")).toBeVisible(); await page.screenshot({ path: "test-results/plan-studio.png", fullPage: true });
    await login(member, "member"); await member.goto("/library"); const card = member.locator(".glass-card").filter({ hasText: "Two day strength" }); await expect(card.getByText("2 days, 2 exercises")).toBeVisible(); await card.getByRole("button", { name: "Add to my plans" }).click(); await expect(card.getByText("Added")).toBeVisible();
    await member.goto("/workout-planner"); await expect(member.getByRole("heading", { name: "Two day strength: Push" })).toBeVisible(); await expect(member.getByRole("heading", { name: "Two day strength: Day 2" })).toBeVisible();
    await page.getByRole("button", { name: "Delete Two day strength" }).click(); await page.getByRole("button", { name: "Delete plan" }).click(); await expect(page.getByText("Build your first workout plan")).toBeVisible();
    await env.withSecurityRulesDisabled(async ctx => { const { deleteDoc, getDocs, collection } = await import("firebase/firestore"), db = ctx.firestore(); for (const name of ["workoutPlans", "libraryOptIns"]) for (const row of (await getDocs(collection(db, "users", identities.member, name))).docs) if (row.data().title === "Two day strength" || row.data().source === "library") await deleteDoc(doc(db, "users", identities.member, name, row.id)); });
  } finally { await other.close(); }
});
test("someone new signs up from a coach's link and ends up connected", async ({ page, browser }) => {
  test.setTimeout(120000); const other = await browser.newContext(), fresh = await other.newPage(); await fresh.route("**/fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" }));
  let uid = "";
  try {
    await login(page, "coach"); await page.goto("/admin/coaching"); await expect(page.getByLabel("Your code")).toHaveText(/^[A-Z2-9]{3} [A-Z2-9]{3}$/); const code = (await page.getByLabel("Your code").innerText()).replace(" ", "");
    await fresh.goto(`/join/${code}`); await fresh.getByRole("link", { name: "Create an account" }).click(); await fresh.getByLabel("Email", { exact: true }).fill("invited-friend@fitx.test"); await fresh.getByLabel("Password", { exact: true }).fill(password); await fresh.getByRole("button", { name: "Sign Up", exact: true }).click();
    await expect(fresh).toHaveURL(/\/onboarding$/); await fillOnboardingBasics(fresh, "Invited Friend"); await finishOnboardingSteps(fresh); await fresh.getByRole("button", { name: "Enter Dashboard", exact: true }).click();
    await expect(fresh.getByRole("heading", { name: /^Train with .+\?$/ })).toBeVisible(); await fresh.getByRole("button", { name: /^Connect with/ }).click(); await expect(fresh.getByRole("heading", { name: /^You're connected with/ })).toBeVisible();
    await expect(page.getByRole("region", { name: "Member list" }).getByRole("button", { name: /Invited Friend/ })).toBeVisible();
    // Answered, so signing in again goes to Today as usual.
    await fresh.goto("/"); await expect(fresh).toHaveURL(/\/dashboard$/);
  } finally {
    await env.withSecurityRulesDisabled(async ctx => { const { getDocs, collection } = await import("firebase/firestore"); for (const row of (await getDocs(collection(ctx.firestore(), "coachAssignments"))).docs) if (row.data().memberName === "Invited Friend") { uid = row.id; await updateDoc(doc(ctx.firestore(), "coachAssignments", row.id), { status: "archived" }); } });
    await other.close();
  }
  expect(uid).not.toBe("");
});
test("visitors can read how to cancel and get a refund before they pay", async ({ page }) => {
  await page.route("**/fonts.googleapis.com/**", route => route.fulfill({ contentType: "text/css", body: "" })); await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/"); await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Refunds" }).click(); await expect(page.getByRole("heading", { level: 1, name: "Refund and cancellation policy" })).toBeVisible(); await expect(page.getByText(/ask within 7 days and we refund all of it/).first()).toBeVisible();
  await page.screenshot({ path: "test-results/refunds.png", fullPage: true }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true); await page.getByRole("link", { name: "Terms of use" }).click(); await expect(page.getByRole("heading", { level: 1, name: "Terms of use" })).toBeVisible();
});
test("one paid plan and a yearly offer: what visitors see, what Free holds back, and how the price goes back", async ({ page, browser }) => {
  test.setTimeout(180_000); const pro = { mode: "premium", requiredPlan: "plus" }, until = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10), ends = new Date(`${until}T12:00:00`).toLocaleDateString("en-ZA", { day: "numeric", month: "long" });
  const settings = (offer: object | null) => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { ...Object.fromEntries(["recipes", "mealPlanner", "grocery", "barcode", "records", "plans", "ready", "guided", "body", "history"].map(id => [id, pro])), community: { mode: "free" } }, membership: { plusName: "Pro", plusPrice: "R99 / month", proName: "Premium", proPrice: "R199 / month", yearMonths: 10, offer, sellPremium: false, plusRoadmap: "", proRoadmap: "" } }));
  const give = (plan: string, trial: number | null) => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "memberAccess", identities.member), { plan, features: [], expiresAt: null, trialStartedAt: trial === null ? null : Timestamp.fromMillis(Date.now() - trial * 864e5), updatedAt: Timestamp.now(), updatedBy: identities.admin }));
  const phone = async (name: string) => { await page.setViewportSize({ width: 375, height: 667 }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), name).toBe(true); await page.screenshot({ path: `test-results/${name}-phone.png`, fullPage: true }); await page.setViewportSize({ width: 1440, height: 900 }); };
  await page.route("**/rpc/fitx_pay_mine", route => route.fulfill({ json: { open: true, test: true, ways: ["eft"], sub: null } }));
  await settings({ months: 7, until }); await page.setViewportSize({ width: 1440, height: 900 }); await page.goto("/"); const pricing = page.locator("#pricing"); await pricing.scrollIntoViewIfNeeded();
  const card = pricing.locator('[data-plan="plus"]'); await expect(card.locator("s")).toContainText("R990"); await expect(card).toContainText("R693"); await expect(card).toContainText(`Launch offer until ${ends}. After that a year costs R990.`); await expect(pricing).not.toContainText("Premium"); await expect(pricing).not.toContainText("Still being built"); await expect(pricing).toContainText("4 workout plans"); await expect(pricing.getByRole("row", { name: /Unlimited workout plans/ })).toContainText("4"); await expect(page.getByText("30% off")).toBeVisible();
  await page.waitForTimeout(900); await page.setViewportSize({ width: 1440, height: 3300 }); await page.waitForTimeout(700); await pricing.screenshot({ path: "test-results/offer-pricing.png" }); await phone("offer-landing");
  await pricing.getByRole("button", { name: "Monthly" }).click(); await expect(card).toContainText("R99"); await expect(card).toContainText("Or R693 for a whole year"); await expect(card.locator("s")).toHaveCount(0);
  // The trial is called what it leads to.
  await give("free", 3); await login(page, "member"); await page.goto("/membership"); const mine = page.getByRole("region", { name: "Your plan", exact: true }), plan = page.getByRole("region", { name: "Pro plan", exact: true });
  await expect(mine).toContainText("Pro trial"); await expect(page.getByRole("region", { name: "Premium plan" })).toHaveCount(0); await expect(plan).toContainText("R693 / year"); await expect(plan).toContainText("R57.75 a month"); await expect(plan.locator("s")).toContainText("R990"); await page.screenshot({ path: "test-results/offer-membership.png", fullPage: true }); await phone("offer-membership");
  await plan.getByRole("link", { name: "Get Pro" }).click(); const order = page.getByRole("region", { name: "Your order" }); await expect(order).toContainText("You save R297"); await expect(order).toContainText("you keep paying R693"); await expect(page.getByRole("button", { name: "Pay R693" })).toBeVisible(); await page.screenshot({ path: "test-results/offer-checkout.png", fullPage: true }); await phone("offer-checkout");
  await page.goto("/membership/checkout?plan=pro"); await expect(page).toHaveURL(/membership$/);
  // On Free: four plans, beginner workouts, tracking without the voice, three months back.
  await give("free", null); await env.withSecurityRulesDisabled(async ctx => { for (const left of (await getDocs(collection(ctx.firestore(), "users", identities.member, "workoutPlans"))).docs) await deleteDoc(left.ref); for (const n of [1, 2, 3]) await setDoc(doc(ctx.firestore(), "users", identities.member, "workoutPlans", `own${n}`), { name: `Mine ${n}`, exercises: [], createdAt: Timestamp.now() }); await setDoc(doc(ctx.firestore(), "users", identities.member, "workoutPlans", "theirs"), { name: "From my coach", source: "coach", exercises: [], createdAt: Timestamp.now() }); await setDoc(doc(ctx.firestore(), "users", identities.member, "progressPhotos", "old"), { photoURL: "data:image/gif;base64,R0lGODlhAQABAAAAACw=", pose: "Front", date: Timestamp.now() }); });
  await page.goto("/workout-planner"); await expect(page.getByText("You've used 3 of your 4 plans on Free.")).toBeVisible(); await page.getByRole("button", { name: "New plan" }).click(); await expect(page.getByRole("dialog", { name: "New plan" })).toBeVisible(); await page.keyboard.press("Escape");
  await page.goto("/workout-planner?tab=ready&area=chest"); await page.getByRole("button", { name: /^Save .* to my plans/ }).click(); await expect(page.getByRole("button", { name: /^Unlock/ })).toHaveCount(2); await page.screenshot({ path: "test-results/offer-ready.png", fullPage: true }); await page.getByRole("button", { name: /^Unlock/ }).first().click(); await expect(page.getByRole("dialog")).toContainText("Ready for something harder?"); await page.screenshot({ path: "test-results/offer-prompt.png" }); await expect(page.getByRole("dialog").getByRole("link", { name: "See Pro, R99 a month" })).toBeVisible(); await page.getByRole("button", { name: "Not now" }).click();
  await page.goto("/workout-planner"); await expect(page.getByText("You've used your 4 plans on Free.")).toBeVisible(); await page.getByRole("button", { name: "New plan" }).click(); await expect(page.getByRole("dialog")).toContainText("You have 4 plans"); await page.getByRole("button", { name: "Not now" }).click(); await page.screenshot({ path: "test-results/offer-plans.png", fullPage: true });
  await page.goto("/run"); await page.getByRole("button", { name: "Voice coach" }).click(); await expect(page.getByRole("dialog")).toContainText("Run with someone in your ear"); await page.getByRole("button", { name: "Not now" }).click(); await page.getByRole("button", { name: "Start this one" }).click(); await expect(page.getByRole("dialog")).toContainText("Tracking your runs on a map stays free"); await page.getByRole("button", { name: "Not now" }).click(); await page.screenshot({ path: "test-results/offer-run.png", fullPage: true }); await phone("offer-run");
  await page.goto("/progress"); await page.getByRole("button", { name: /^1Y/ }).click(); await expect(page.getByRole("dialog")).toContainText("further back than 3 months"); await page.getByRole("button", { name: "Not now" }).click(); await page.getByRole("button", { name: "Upload", exact: true }).click(); await expect(page.getByRole("dialog")).toContainText("Your weight stays free"); await page.getByRole("button", { name: "Not now" }).click(); await expect(page.getByRole("img", { name: "Front" })).toBeVisible(); await page.screenshot({ path: "test-results/offer-progress.png", fullPage: true });
  await page.goto("/calendar"); for (let i = 0; i < 5; i++) { await page.getByRole("button", { name: "Previous month" }).click(); if (await page.getByRole("dialog").isVisible()) break; } await expect(page.getByRole("dialog")).toContainText("further back than 3 months");
  // Everything opens again with the plan.
  await give("plus", null); await page.goto("/workout-planner?tab=ready&area=chest"); await expect(page.getByRole("button", { name: /^Start / })).toHaveCount(3); await expect(page.getByRole("button", { name: /^Unlock/ })).toHaveCount(0);
  const other = await browser.newContext(); try { const boss = await other.newPage(); await login(boss, "admin"); await boss.goto("/admin/money?tab=prices"); await expect(boss.getByRole("region", { name: "Pro plan" })).toContainText("R990 a year, R693 on offer"); await expect(boss.getByRole("region", { name: "Premium plan" })).toHaveCount(0); await boss.screenshot({ path: "test-results/offer-admin.png", fullPage: true });
    await boss.getByLabel("A year costs (months)").fill("8"); await expect(boss.getByText("R792 until the end of")).toBeVisible(); await boss.getByLabel("Yearly offer").click(); await boss.getByRole("button", { name: "Publish prices" }).click(); await page.goto("/membership"); await expect(plan).toContainText("R99 / month"); await expect(plan).toContainText("Or R990 a year"); await expect(plan.locator("s")).toHaveCount(0);
    await boss.goto("/admin/features"); await expect(boss.getByRole("radiogroup", { name: "Who gets Guided runs and voice coach" })).toBeVisible(); await boss.screenshot({ path: "test-results/offer-features.png", fullPage: true }); } finally { await other.close(); }
  // An offer whose day has passed is simply gone.
  await settings({ months: 7, until: "2026-01-31" }); await page.reload(); await expect(plan).toContainText("Or R990 a year"); await expect(page.getByRole("region", { name: "Pro plan" })).not.toContainText("R693");
});
test("the Log button adds water, food and weight from any page", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 }); await login(page, "member"); await expect(page).toHaveURL(/dashboard/); const log = page.locator(".quick-log"), list = page.getByRole("dialog", { name: "What do you want to log?" });
  await page.waitForTimeout(900); await page.screenshot({ path: "test-results/log-bar.png" }); await log.click(); await expect(list).toContainText("glasses today"); await page.waitForTimeout(400); await page.screenshot({ path: "test-results/log-open.png" }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const today = await page.evaluate(() => { const now = new Date(); return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`; }), glasses = async () => { let water = 0; await env.withSecurityRulesDisabled(async ctx => { water = (await getDoc(doc(ctx.firestore(), "users", identities.member, "foodLogs", today))).data()?.water ?? 0; }); return water; };
  const before = Number((await list.innerText()).match(/(\d) of 8/)![1]); if (before > 5) for (let i = 0; i < 3; i++) await list.getByRole("button", { name: "Take away a glass of water" }).click(); const start = before > 5 ? before - 3 : before;
  await list.getByRole("button", { name: "Add a glass of water" }).click(); await list.getByRole("button", { name: "Add a glass of water" }).click(); await expect(list).toContainText(`${start + 2} of 8 glasses today`); await expect.poll(glasses).toBe(start + 2); await list.getByRole("button", { name: "Take away a glass of water" }).click(); await expect.poll(glasses).toBe(start + 1);
  await list.getByRole("link", { name: /^Food/ }).click(); await expect(page).toHaveURL(/nutrition$/); await expect(list).toHaveCount(0); await expect(page.getByRole("dialog", { name: /^Add food to/ }).getByRole("textbox", { name: "Search foods" })).toBeFocused(); await page.waitForTimeout(600); await page.screenshot({ path: "test-results/log-food.png" }); await page.keyboard.press("Escape"); await expect(page.getByRole("dialog")).toHaveCount(0);
  await log.click(); await list.getByRole("link", { name: /^Weight/ }).click(); await expect(page).toHaveURL(/progress$/); await expect(page.getByLabel(/^Weight in/)).toBeFocused(); await expect(page.getByLabel(/^Weight in/)).toBeInViewport(); await page.waitForTimeout(500); await page.screenshot({ path: "test-results/log-weight.png" });
  await page.setViewportSize({ width: 1440, height: 900 }); await log.click(); await page.waitForTimeout(400); await page.screenshot({ path: "test-results/log-wide.png" }); await list.getByRole("link", { name: /^Run or walk/ }).click(); await expect(page).toHaveURL(/run$/);
});
test("the installed app introduces itself with the prices, and the trial says hello once", async ({ page }) => {
  test.setTimeout(150_000); const pro = { mode: "premium", requiredPlan: "plus" }, until = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10);
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "access"), { features: { ...Object.fromEntries(["recipes", "mealPlanner", "grocery", "barcode", "records", "plans", "ready", "guided", "body", "history"].map(id => [id, pro])), community: { mode: "free" } }, membership: { plusName: "Pro", plusPrice: "R99 / month", proName: "Premium", proPrice: "R199 / month", yearMonths: 10, offer: { months: 7, until }, sellPremium: false, plusRoadmap: "", proRoadmap: "" } }));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "memberAccess", identities.member), { plan: "free", features: [], expiresAt: null, trialStartedAt: Timestamp.now(), updatedAt: Timestamp.now(), updatedBy: identities.admin })); await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member, "profile", "data"), { trialWelcomed: deleteField() }, { merge: true }));
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "siteSettings", "branding"), { primaryHsl: "221 83% 53%", accentHsl: "187 76% 38%" }));
  // A browser tab still gets the website.
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto("/"); await expect(page.locator("#pricing")).toBeAttached(); await expect(page.locator(".app-intro")).toHaveCount(0);
  await page.addInitScript(() => { const real = window.matchMedia.bind(window); window.matchMedia = query => query.includes("display-mode: standalone") ? { ...real("all"), matches: true, media: query, addEventListener() {}, removeEventListener() {} } as MediaQueryList : real(query); });
  await page.goto("/"); const start = page.getByRole("link", { name: "Start 14 days free" }), wide = (name: string) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth).then(ok => expect(ok, name).toBe(true)); await expect(start).toBeVisible(); await page.waitForTimeout(1600); await page.screenshot({ path: "test-results/intro-1.png" });
  for (const [index, name] of (["Training", "Food", "Plans and prices"] as const).entries()) { await page.getByRole("button", { name, exact: true }).click(); await expect(page.getByRole("button", { name, exact: true })).toHaveAttribute("aria-current", "step"); await page.waitForTimeout(index ? 900 : 2600); await page.screenshot({ path: `test-results/intro-${index + 2}.png` }); await expect(start).toBeInViewport(); }
  const plans = page.locator('[data-slide="plans"]'); await expect(plans).toContainText("14 days of Pro, free."); await expect(plans.locator("s")).toContainText("R990"); await expect(plans).toContainText("R693 a year"); await expect(plans).toContainText("or R99 a month"); await expect(plans).not.toContainText("Premium");
  await page.getByRole("button", { name: "Compare everything" }).click(); await expect(page.getByRole("dialog").getByRole("row", { name: /Barcode scanner/ })).toBeVisible(); await page.waitForTimeout(300); await page.screenshot({ path: "test-results/intro-compare.png" }); await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 360, height: 640 }); await page.goto("/"); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/intro-small-1.png" }); await wide("small"); await page.getByRole("button", { name: "See prices" }).click(); await page.waitForTimeout(1200); await page.screenshot({ path: "test-results/intro-small-4.png" }); await expect(start).toBeInViewport();
  await page.evaluate(() => { for (const key of Object.keys(localStorage).filter(key => key.includes("theme"))) localStorage.setItem(key, "light"); }); await page.setViewportSize({ width: 1280, height: 800 }); await page.goto("/"); await page.waitForTimeout(1500); await page.screenshot({ path: "test-results/intro-wide-1.png" }); await page.getByRole("button", { name: "See prices" }).click(); await page.waitForTimeout(1200); await page.screenshot({ path: "test-results/intro-wide-4.png" }); await wide("computer");
  await start.click(); await expect(page.getByRole("heading", { name: "Create Account" })).toBeVisible(); await expect(page.getByText("Your first 14 days have everything in Pro, free.")).toBeVisible(); await page.getByRole("link", { name: "Back", exact: true }).click(); await expect(start).toBeVisible();
  // Signed in, the trial is explained once and never again, on this phone or another one.
  await page.setViewportSize({ width: 390, height: 844 }); await login(page, "member"); const hello = page.getByRole("dialog", { name: "You have 14 days of Pro, free" }); await expect(hello).toBeVisible(); await expect(hello).toContainText("nothing can be charged"); await expect(hello).toContainText("R693 for a whole year"); await expect(hello).toContainText("you move to Free automatically"); await page.waitForTimeout(500); await page.screenshot({ path: "test-results/trial-hello.png" }); await expect(hello.getByRole("button", { name: "Let's go" })).toBeInViewport();
  await hello.getByRole("button", { name: "Let's go" }).click(); await expect(hello).toHaveCount(0); await expect.poll(async () => { let seen: unknown; await env.withSecurityRulesDisabled(async ctx => { seen = (await getDoc(doc(ctx.firestore(), "users", identities.member, "profile", "data"))).data()?.trialWelcomed; }); return seen; }).toBe(true);
  await page.reload(); await expect(page.getByText("14 days of Pro left")).toBeVisible(); await page.waitForTimeout(800); await expect(page.getByRole("dialog")).toHaveCount(0);
});
test("the bell tells people what really happened, leads there, and remembers what they read", async ({ page, browser }) => {
  test.setTimeout(180_000); page.setDefaultTimeout(15_000); const day = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date().getDay()], put = (path: string[], data: object) => env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), path[0], ...path.slice(1)), data));
  await put(["siteSettings", "access"], { features: { community: { mode: "free" }, recipes: { mode: "premium", requiredPlan: "plus" } }, membership: {} }); await put(["siteSettings", "branding"], { primaryHsl: "221 83% 53%", accentHsl: "187 76% 38%" });
  await env.withSecurityRulesDisabled(async ctx => { for (const name of ["workoutLogs", "workoutPlans", "personalRecords", "inbox"]) for (const left of (await getDocs(collection(ctx.firestore(), "users", identities.member, name))).docs) await deleteDoc(left.ref); });
  await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member, "profile", "data"), { trialWelcomed: true, notifications: deleteField() }, { merge: true })); await put(["users", identities.member, "workoutPlans", "bell"], { name: "Push day", days: [day], exercises: [{ name: "Push-up", sets: 3, reps: 10 }, { name: "Dip", sets: 3, reps: 8 }], createdAt: Timestamp.now() }); await put(["users", identities.member, "personalRecords", "bell"], { exerciseName: "Bench press", value: 80, unit: "kg", date: Timestamp.fromMillis(Date.now() - 20 * 36e5) });
  await put(["supportTickets", "bell"], { userId: identities.member, subject: "My plan", status: "pending", category: "account", createdAt: Timestamp.now(), userEmail: "member@fitx.test" }); await put(["supportTickets", "bell", "messages", "1"], { authorId: identities.admin, authorRole: "admin", body: "You can change that in Settings. Shout if it still looks wrong.", createdAt: Timestamp.fromMillis(Date.now() - 26 * 36e5) });
  const other = await browser.newContext({ viewport: { width: 390, height: 844 } }), friend = await other.newPage(); friend.setDefaultTimeout(15_000); await page.setViewportSize({ width: 390, height: 844 });
  try {
    for (const [surface, role, name] of [[page, "member", "Alex"], [friend, "member2", "Taylor"]] as const) {
      await login(surface, role); await surface.goto("/community"); const share = surface.getByRole("button", { name: "Share something", exact: true }).first(), box = surface.getByLabel("Name others will see"); await expect(share.or(box).first()).toBeVisible();
      if (await box.isVisible()) { await box.fill(name); await surface.getByRole("button", { name: "Join the community", exact: true }).click(); } await expect(share).toBeVisible();
    }
    await page.getByRole("button", { name: "Share something", exact: true }).first().click(); await page.getByLabel("Your post", { exact: true }).fill("Bell test post"); await page.getByRole("button", { name: "Share", exact: true }).click(); await expect(page.getByText("Bell test post")).toBeVisible();
    await friend.reload(); const post = friend.getByRole("article").filter({ hasText: "Bell test post" }); await post.getByRole("button", { name: "Cheer, 0" }).click(); await post.getByRole("button", { name: "Comment", exact: true }).click(); await post.getByLabel("Write a comment").fill("Strong start!"); await post.getByRole("button", { name: "Send comment" }).click(); await expect(post.getByText("Strong start!", { exact: true })).toBeVisible();
    await page.goto("/dashboard"); const bell = page.locator(".member-topbar").getByRole("button", { name: /^Notifications/ }), sheet = page.getByRole("dialog", { name: "Notifications" }), row = (name: RegExp) => sheet.getByRole("listitem").filter({ hasText: name }); await expect(bell).toHaveAccessibleName(/\d+ new/); await bell.click();
    for (const words of [/Taylor.* cheered your post/, /Taylor.* commented/, /Push day is on today/, /New personal record/, /We answered your question.*Shout if it still/]) await expect(row(words)).toHaveCount(1); await page.waitForTimeout(500); await page.screenshot({ path: "test-results/bell-new.png" }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // Nothing runs off the side of a small phone, in light mode too.
    await page.keyboard.press("Escape"); await page.setViewportSize({ width: 320, height: 640 }); await page.getByRole("button", { name: "Switch to light mode" }).click(); await bell.click(); await page.waitForTimeout(600); for (const item of await sheet.getByRole("listitem").all()) { const box = (await item.boundingBox())!; expect(box.x + box.width).toBeLessThanOrEqual(320); }
    await page.screenshot({ path: "test-results/bell-light.png" }); await page.keyboard.press("Escape"); await page.getByRole("button", { name: "Switch to dark mode" }).click(); await page.setViewportSize({ width: 390, height: 844 }); await bell.click();
    // Filters only offer what there is.
    await expect(sheet.getByRole("radio").filter({ hasNotText: "Coach" })).toHaveText(["All", "Community", "Training", "Kilojoy"]); await sheet.getByRole("radio", { name: "Community" }).click(); await expect(row(/Push day/)).toHaveCount(0); await expect(row(/commented/)).toHaveCount(1); await sheet.getByRole("radio", { name: "All" }).click();
    await row(/commented/).getByRole("link").click(); await expect(sheet).toHaveCount(0); await expect(page.getByRole("dialog").getByText("Strong start!")).toBeVisible(); await page.keyboard.press("Escape"); await expect(page).toHaveURL(/community$/);
    // Cleared by mistake comes back. Cleared on purpose stays away, also after a reload.
    await bell.click(); await expect(sheet.getByRole("region", { name: "Earlier" })).toContainText("commented"); await sheet.getByRole("button", { name: /^Clear: New personal record/ }).click(); await expect(row(/New personal record/)).toHaveCount(0); await page.getByRole("button", { name: "Undo" }).click(); await expect(row(/New personal record/)).toHaveCount(1);
    await row(/New personal record/).scrollIntoViewIfNeeded(); await page.waitForTimeout(500); const target = (await row(/New personal record/).boundingBox())!; await page.mouse.move(target.x + 220, target.y + 30); await page.mouse.down(); await page.mouse.move(target.x + 20, target.y + 32, { steps: 10 }); await page.mouse.up(); await expect(row(/New personal record/)).toHaveCount(0);
    await sheet.getByRole("button", { name: "Mark all as read" }).click(); await expect(sheet).toContainText("You've seen everything"); await page.waitForTimeout(400); await page.screenshot({ path: "test-results/bell-read.png" }); await page.waitForTimeout(400); await page.reload(); await expect(bell).toHaveAccessibleName("Notifications"); await bell.click(); await expect(row(/Push day/)).toHaveCount(1); await expect(row(/New personal record/)).toHaveCount(0);
    await sheet.getByRole("link", { name: "Choose what you hear about" }).click(); await expect(page).toHaveURL(/section=notif/); await page.getByLabel(/^Community/).click(); await expect(page.getByLabel(/^Community/)).not.toBeChecked(); await page.waitForTimeout(400); await page.screenshot({ path: "test-results/bell-settings.png" }); await bell.click(); await expect(row(/Push day/)).toHaveCount(1); await expect(row(/commented/)).toHaveCount(0);
    await sheet.getByRole("button", { name: "Clear all" }).click(); await expect(sheet).toContainText("All quiet"); await page.waitForTimeout(4500); await page.screenshot({ path: "test-results/bell-empty.png" });
    await env.withSecurityRulesDisabled(ctx => setDoc(doc(ctx.firestore(), "users", identities.member2, "profile", "data"), { trialWelcomed: true }, { merge: true }));
    await friend.setViewportSize({ width: 1440, height: 900 }); await friend.goto("/dashboard"); await friend.getByRole("button", { name: /^Notifications/ }).click(); await friend.waitForTimeout(900); await friend.screenshot({ path: "test-results/bell-wide.png" });
  } finally { await other.close(); }
});
test("opened as an app Kilojoy starts with its own opening, and signing in carries on from there", async ({ browser }) => {
  test.setTimeout(120_000); const context = await browser.newContext({ viewport: { width: 390, height: 844 } }), page = await context.newPage(); page.setDefaultTimeout(15_000); await page.addInitScript(() => Object.defineProperty(document, "referrer", { get: () => "android-app://za.co.toran.kilojoy/" }));
  const curtain = page.locator(".kj-curtain"); await page.goto("/", { waitUntil: "commit" }); await expect(curtain).toBeVisible(); await expect(curtain).toHaveAttribute("aria-hidden", "true"); await expect(page.getByRole("link", { name: "I already have an account" })).toBeVisible(); await expect(curtain).toHaveCount(0); expect(await page.evaluate(() => document.documentElement.style.background)).toBe("");
  // Every logo on the way in is the real one.
  expect(await page.locator("img").evaluateAll(images => (images as HTMLImageElement[]).filter(image => /logo-mark/.test(image.src) || !image.complete || !image.naturalWidth).map(image => image.src))).toEqual([]);
  // A refresh isn't a fresh start.
  await page.reload(); await expect(page.getByRole("link", { name: "I already have an account" })).toBeVisible(); await expect(curtain).toHaveCount(0);
  await page.getByRole("link", { name: "I already have an account" }).click(); const bell = page.locator(".auth-stage .kj-live"); await expect(bell).toHaveAttribute("data-mood", "idle"); await page.waitForTimeout(900); await page.screenshot({ path: "test-results/in-phone.png" });
  await page.getByLabel("Email", { exact: true }).fill("member@fitx.test"); await expect(bell).toHaveAttribute("data-mood", "lean"); await page.getByLabel("Password", { exact: true }).fill("not the password"); await page.getByRole("button", { name: "Sign In", exact: true }).click(); await expect(page.getByRole("alert")).toBeVisible(); await expect(bell).not.toHaveAttribute("data-mood", "busy"); await expect(curtain).toHaveCount(0); await page.screenshot({ path: "test-results/in-wrong.png" });
  await page.getByRole("button", { name: "Sign Up", exact: true }).click(); await expect(page.getByRole("heading", { name: "Create Account" })).toBeVisible(); await page.waitForTimeout(800); await page.screenshot({ path: "test-results/in-new.png" }); expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true); await page.getByRole("button", { name: "Sign In", exact: true }).last().click();
  await page.setViewportSize({ width: 340, height: 480 }); await page.waitForTimeout(500); await page.screenshot({ path: "test-results/in-keyboard.png" }); await page.setViewportSize({ width: 1366, height: 800 }); await page.waitForTimeout(300); await page.screenshot({ path: "test-results/in-wide.png" }); await page.setViewportSize({ width: 390, height: 844 });
  await page.getByLabel("Password", { exact: true }).fill(password); await page.getByRole("button", { name: "Sign In", exact: true }).click(); await expect(curtain).toContainText("You're in."); await page.waitForTimeout(1100); await page.screenshot({ path: "test-results/in-curtain.png" }); await expect(curtain).toHaveCount(0); await expect(page).toHaveURL(/\/(dashboard|onboarding)/); await expect(page.getByRole("main").first()).toBeVisible(); await page.screenshot({ path: "test-results/in-after.png" });
  // Opened again while signed in: the same show, name and all, and then straight to today.
  await page.goto("/dashboard", { waitUntil: "commit" }); await expect(page.locator(".kj-letter")).toHaveCount(7); await expect.poll(() => page.locator(".kj-letter").evaluateAll(letters => letters.length ? letters.every(letter => getComputedStyle(letter).opacity === "1") : null), { intervals: [40] }).toBe(true); await expect(curtain).toHaveCount(0); await expect(page.getByRole("main").first()).toBeVisible();
  // Someone who asked for less movement gets the logo and then the page. An app with another name never opens as Kilojoy.
  const calm = await browser.newContext({ reducedMotion: "reduce" }), quiet = await calm.newPage(); await quiet.addInitScript(() => Object.defineProperty(document, "referrer", { get: () => "android-app://za.co.toran.kilojoy/" })); await quiet.goto("/", { waitUntil: "commit" }); await expect(quiet.locator(".kj-curtain.is-still")).toBeVisible(); await expect(quiet.locator(".kj-curtain")).toHaveCount(0);
  await quiet.evaluate(() => localStorage.setItem("fitx-own-brand", "1")); const other = await calm.newPage(); await other.addInitScript(() => Object.defineProperty(document, "referrer", { get: () => "android-app://za.co.toran.kilojoy/" })); await other.goto("/", { waitUntil: "commit" }); await expect(other.locator("#root > *").first()).toBeAttached(); await expect(other.locator(".kj-curtain")).toHaveCount(0);
  await calm.close(); await context.close();
});
