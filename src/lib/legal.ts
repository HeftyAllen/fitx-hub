import { usingPostgres } from "@/lib/data/firestore";

/** Change this date whenever the wording changes in a way members must agree to again. */
export const LEGAL_VERSION = "2026-12-25";
export const hasConsented = (profile: { consent?: { version?: string } } | null | undefined) => profile?.consent?.version === LEGAL_VERSION;
export interface LegalSection { title: string; body?: string; points?: string[] }

export function privacyPolicy(name: string, app: string, contact: string): LegalSection[] {
  return [
    { title: "Who is responsible", body: `${name === app ? `The owner of ${app} runs it` : `${name} runs ${app}`} and decides how your information is used. ${contact}` },
    { title: "What we keep", points: [
      "Your account: email address, name, profile photo and how you sign in. We never see your password.",
      "Your body and health details: date of birth, gender, height, weight, measurements, food preferences and progress photos.",
      "Where you were during a run, walk, hike or ride, but only while you are recording one. We use it to draw your route and work out distance, pace and climb.",
      "What you log: workouts, personal records, meals, water, goals and calendar entries.",
      "Messages you send to support, your coach or a community group.",
      "What you share in the community, if you join it: your chosen name, bio, photos, posts, comments and cheers.",
      "Grocery prices you add, with the shop if you name it.",
      "How the app is used: sign-ins, which kinds of things you logged and when, faults, and your browser type.",
    ] },
    { title: "Why we keep it", body: "To run your account, work out your calorie and training targets, show your progress, connect you with a coach if you have one, answer support requests, and find and fix faults. We don't sell your information or use it for advertising." },
    { title: "Your consent for health details", body: "Your weight, measurements, food and photos can say something about your health, so we only keep them because you agree to it. You can choose not to add optional details such as photos and measurements. You can withdraw your consent at any time by deleting your account. The app can't work without your basic details." },
    { title: "Who can see it", points: [
      "You, when you are signed in.",
      "Administrators can see your profile details and your activity trail, and can reach your stored records when they need to help you or fix a fault. Moderators see your account summary and activity trail. Analysts see the activity trail.",
      "A coach you connect with, or are assigned to, sees your name, your goal, which of their programmes you finish and the messages you send them. They can keep private notes about your coaching. They don't see your weight, photos, food diary or email address. You can leave a coach at any time.",
      "Everyone in the community sees your chosen name, posts and comments, and your weekly workout count if you turn that on. If you choose to be seen while you train, they also see the name of the workout you are busy with. Nobody sees you there until you join.",
      "Nobody else sees the route of a run unless you share it. You choose each time whether others see only its shape, the real map without the first and last stretch, or no route. If you join the distance board, others see how far you went on foot that week. We never show anyone that you are out on a run right now.",
      "Members of a coach group you join see your name and what you post there.",
      "Prices you add are only shown to others as a typical price, once at least three people have added one.",
    ] },
    { title: "Services we use", points: [
      usingPostgres ? "Google Firebase handles sign-in, photos and notifications. Supabase stores the rest of your app data on servers in London, United Kingdom."
        : "Google Firebase handles sign-in and notifications, and stores your photos and app data.",
      "Spoonacular, ExerciseDB and FatSecret answer recipe, exercise and food searches. They receive the search, not your name or email address.",
      "Nutrition figures for Kilojoy's own foods and recipes are worked out from US Department of Agriculture data, read through TempoLife's food database (licensed CC BY 4.0). They are estimates, and brands differ.",
      "OpenFreeMap draws the streets behind your route. Your phone asks it directly for the area you are looking at, so it sees that area and your internet address, not who you are or your route.",
      "Open Food Facts tells us what a barcode belongs to. Your phone asks it directly, so it sees the barcode and your internet address.",
      ...(usingPostgres ? ["Paystack takes online payments. It receives your email address and your payment details. We only see how you paid and, for a card, its type and last four digits."] : []),
      "These companies may handle information outside South Africa. By agreeing to this policy you agree to that.",
    ] },
    { title: "How long we keep it", body: "We keep your information while you have an account. When you delete your account in Settings, your profile, logs, photos, posts, tickets and messages are deleted from the app. You can also leave only the community, which deletes everything you shared there. Copies in backups can last a little longer before they are replaced." },
    { title: "Your rights", points: [
      "Ask what we hold about you and get a copy.",
      "Correct anything that is wrong. You can change most details in Settings.",
      "Delete your account and your information in Settings.",
      "Object to how we use your information.",
      "Complain to the Information Regulator of South Africa: enquiries@inforegulator.org.za or 010 023 5200.",
    ] },
    { title: "Keeping it safe", body: "Information travels over encrypted connections, and each record can only be opened by the people listed above. If someone gets hold of your information without permission, we will tell you and the Information Regulator as soon as reasonably possible." },
    { title: "Age", body: `${app} is for people aged 16 and over. If you are under 18, please get permission from a parent or guardian before you sign up.` },
    { title: "Changes", body: "If we change this policy in a way that affects you, the app will ask you to agree again." },
  ];
}
export const REFUNDS_CHANGED = "2026-12-31";
export function refundPolicy(name: string, app: string, contact: string): LegalSection[] {
  return [
    { title: "Try it first", body: `${app} is free to use, and new members get 14 days of every paid feature without giving us a card. You only pay when you choose a plan yourself, and you see the full price before you do.` },
    { title: "Cancelling a plan", points: [
      "Open Membership in the app and stop your plan. It takes a few seconds and you don't need to give a reason.",
      "You won't be charged again. You keep the plan until the end of the month or year you already paid for, and then move to the Free plan.",
      "A plan you paid for once ends by itself. There is nothing to cancel.",
      "Your workouts, meals and progress stay in your account.",
    ] },
    { title: "When you get your money back", points: [
      "Your first payment for a plan: ask within 7 days and we refund all of it.",
      "A yearly plan that renewed by itself: ask within 7 days of the renewal and we refund all of it.",
      "You were charged twice, charged by mistake, or charged after you cancelled: we refund it in full, up to a year after the payment.",
      "The paid features didn't work and we couldn't fix it: we refund the part of the time you couldn't use.",
    ] },
    { title: "When we don't refund", body: "Otherwise we don't refund the part of a month or year that is left when you cancel, because you keep the plan until it ends. Nothing here takes away rights you have under South African consumer law." },
    { title: "How to ask", body: `Write to us through Help & support in the app, or use the contact details below. Tell us the email address of your account and the day you paid. We answer, and send any refund we owe you, within 30 days of your message. ${contact}` },
    { title: "How the money comes back", body: `${name === app ? "We send" : `${name} sends`} the refund through Paystack, to the card or account you paid with. After we send it, your bank can take up to 10 working days to show it.` },
  ];
}
export function termsOfUse(name: string, app: string, contact: string): LegalSection[] {
  return [
    { title: "The agreement", body: `These terms are between you and ${name === app ? `the owner of ${app}` : `${name}, who runs ${app}`}. By creating an account you agree to them.` },
    { title: "Not medical advice", body: "The app gives general fitness and food information. Calorie targets, meal plans and workouts are estimates. Speak to a doctor before you start if you are pregnant, injured, have a medical condition, or have a history of difficulty with eating. Stop and get help if you feel pain, dizziness or shortness of breath." },
    { title: "Allergies", body: "Recipe and food details come from other companies and can be wrong. Always check the ingredients yourself." },
    { title: "Your account", points: ["You must be 16 or older.", "Keep your password private, and give correct details.", "One person per account."] },
    { title: "Fair use", points: ["Don't harass others or post anything unlawful, sexual or harmful. We can hide posts that break this rule.", "Only share photos you took or may use, and ask people before you post them.", "Don't try to break into the app, copy it or overload it.", "We may suspend an account that breaks these terms. You can ask us to look at it again."] },
    { title: "Free trial and plans", body: "New members may get a free trial of the paid features. When it ends you move to the Free plan. We never charge you without your clear agreement. The price is shown before you pay. You choose whether a plan renews by itself or you pay once. A plan that renews is charged every month or year, whichever you chose, until you stop it. You can move the day it renews, and we show what the extra days cost before you agree. You can stop it at any time on the Membership page and keep the plan until the time you paid for ends. A plan you pay for once ends by itself. The refund policy says when you get money back. If we change a price, it doesn't change what you already pay." },
    { title: "What you add", body: "Your photos, logs and messages stay yours. You allow us to store and show them so the app can work." },
    { title: "Availability", body: "We work to keep the app running and your logs safe, but we can't promise it will never be down or lose something. Nothing in these terms takes away rights you have under South African consumer law." },
    { title: "Leaving", body: "You can delete your account at any time in Settings." },
    { title: "Law and questions", body: `South African law applies. ${contact}` },
  ];
}
