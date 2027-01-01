# Prompt: add Luca, the animated mascot, to Syncore

You are working on Syncore at `C:\Projects\syncore`. Read `docs/BLUEPRINT.md` first, especially Doc 2 sections 2.5 to 2.8, Doc 3 A1, A4, A5, B2, B5, B6, B7, B9, B10, and Doc 5 section 7. Then look at the actual code. If the code and the blueprint disagree, follow the code and tell me.

**Task:** add Luca, my dog, as an animated mascot: a reusable `Luca` component, a first-launch wake-up screen, a 4-step onboarding for new accounts, a short tour on Today, and Luca in the empty, loading, error and success states listed below.

## What is already in the repo

| Path | What it is |
|---|---|
| `assets/luca/*.webp` | 33 layers: tails, bodies, paws, and one shared head (ruff, ears, head, eyes, mouths) |
| `src/components/luca/lucaRig.ts` | Static `require` map, positions, pivots and the 15 poses. Use it as is. Do not retype these numbers. |
| `docs/luca/demo/index.html` | Working web demo of the onboarding. This is the reference for look, layout and timing. Open it in a browser and read its script, above all the `Luca` class and `scenes`. |
| `docs/luca/poses-preview.png` | How each finished pose must look |
| `docs/luca/brand/` | `dog-icon.png` and `dog-mark.png`. Use them only if `assets/source/dog-icon.png` or `assets/dog-mark.png` is missing. Never overwrite an existing one. |

The demo is web code. Port the behaviour to React Native; do not use a WebView or copy its CSS. Where its wording differs from this prompt, this prompt wins.

## Constraints

- $0 and Expo Go only: **no new dependency**. Use React Native `Animated`, `Image`, `AppState` and `AccessibilityInfo`, and the AsyncStorage already installed. No Reanimated, Lottie, react-native-svg or haptics.
- Animate only `transform` and `opacity`, with `useNativeDriver: true`.
- Dog Coat tokens through `useTheme()`, and existing components. Every visible string goes in `src/lib/copy.ts`.
- Copy voice from B9: sentence case, no exclamation marks, no "oops".
- No change to the Firestore schema, rules, Worker or auth logic. No unrelated refactoring.
- Luca is never recolored, stretched or cropped by text. Keep him square.

## Part 1: the `Luca` component

Create `src/components/luca/Luca.tsx` and export it from `src/components/index.ts`.

```ts
interface LucaProps {
  pose: LucaPose;
  size: number;               // width = height
  animated?: boolean;         // default true; false = a still picture
  onPress?: () => void;       // default: he reacts (bounce, nod, or ears plus wag, in turn)
  accessibilityLabel?: string; // omit = decorative, hidden from screen readers
  testID?: string;
}
interface LucaHandle {
  blink(): void; wag(times?: number): void; ears(): void; nod(degrees?: number): void;
  bounce(times?: number): void; shakePaw(): void; rubEye(): void;
}
```

**Drawing order.** `u = size / 1024`. Every layer is an `Image` at 0,0 with width and height `size`.

1. Ground shadow: `shadow` layer, left `(centerX - halfWidth) * u`, top `928 * u`, width `2 * halfWidth * u`, height `60 * u`, `resizeMode="stretch"`.
2. Tail, then body. If `tailInFront`, body, then tail.
3. `prop`, then the paw if `pawInFront` is not set.
4. Head group: `head-ruff`, `earL`, `earR`, `head-head`, `eyes-*`, `eyes-closed` at opacity 0 (for blinking), `mouth-*`.
5. The paw if `pawInFront` is set.

**Head placement** for `head = [x, y, deg, scale]`, on a box of the full size:

```ts
transformOrigin: [512 * u, 300 * u, 0],
transform: [
  { translateX: (x - 512) * u }, { translateY: (y - 300) * u },
  { rotate: `${deg}deg` }, { scale },
]
```

Inside it, put one more full-size box that turns around `neck` for nodding. Each ear turns around its own pivot, starting from the resting angle in `ears`. The tail and paw turn around `tailPivot` and `pawPivot`. All pivots use `transformOrigin` in pixels, which needs React Native 0.73 or newer. Check the version in `package.json`.

Read a pose as `const rig: LucaPoseRig = lucaPoses[pose]` so optional fields type-check.

**Motion**

| Motion | Values |
|---|---|
| Pose change | Old pose fades out in 140 ms. New pose fades in over 250 ms, scaling (0.97, 0.94), then (1.01, 1.02) at 60%, then 1 |
| Blink | `eyes-closed` shown and open eyes hidden for 130 ms. Only when the pose's eyes are `open` or `up` |
| Wag | Tail 0, -10, +7, 0 degrees; 210 ms per wag, ease-in-out |
| Ears | Left 0, 9, -2, 0 and right 0, -9, 2, 0 degrees; 380 ms |
| Nod | 0 to 7 degrees by 35%, hold to 70%, back to 0; 900 ms |
| Bounce | 400 ms each: squash (1.03, 0.95), rise 9% of size at 45% with (0.985, 1.03), squash at 90%, rest. Origin 50%, 94%. Adds ears and wag |
| Shake paw | 0, 12, -6, 8, 0 degrees; 620 ms |
| Rub eye | Paw moves (-1.5%, 2.5%) and turns -3 degrees, head turns -2.5 degrees, and back; 420 ms, 4 times |
| Breathing | `sleep` only: scale (1.012, 1.022) and back, 3400 ms, looping |
| Idle | Every 2.2 to 4.4 s (random): blink, and sometimes 3 wags (40%) or ears (20%). Not in `sleep` |

**Rules**

- Reduce Motion on (use the existing hook): no idle, breathing, bounce, wag or slides. Pose changes become a plain fade of 120 ms or less. The flow must still work.
- Stop idle and breathing when the screen loses focus, the app goes to the background, or the component unmounts. Clear every timer and animation.
- No animation blocks a tap or typing.
- The five lying and side poses (`sleep`, `wait`, `bow`, `sniff`, `toys`) are drawn at 82%. Show them about 20% larger when they swap with a sitting pose.
- A swap must never show a half-drawn dog. Mount the new pose hidden and start its fade once its images have loaded.

**Peeking over a card.** Also create `LucaPeekCard`, which wraps any card. Layers from back to front: `peek` pose without paws, the card, the `peek-paw` layer. Line up y 754 of the artwork with the card's top edge. Do not draw a card yourself; use the real one.

## Part 2: first launch and onboarding

**Wake-up screen**, signed-out users only, shown once per install before Sign in. Suggested route: `app/(auth)/welcome.tsx`. AsyncStorage key `syncore.welcomeSeen`.

1. Luca in `sleep`, breathing. Text: "Tap to wake Luca".
2. First tap: `rub` with the eye rub for 1750 ms, then back to `sleep`. Text: "He dozed off. Tap again".
3. Second tap: `rub` for 1750 ms, `happy` with 3 bounces, then he runs off to the left, peeks in from the left edge in `tilt`, blinks, and leaves. Go to Sign in.
4. Show "Skip" from the start. Ignore taps while a step is playing. Under Reduce Motion, one tap goes to Sign in.

The whole area is one button for screen readers, labelled "Wake Luca".

**Onboarding**, new accounts only, right after the first sign-in. Suggested route: `app/onboarding.tsx`.

- When `ensureUserProfile` actually creates a profile, set AsyncStorage `syncore.onboarding.<uid>` to `pending`. The auth gate opens onboarding when it is `pending` and Today otherwise. Finishing or skipping sets it to `done`. Existing users must never see it, and closing the app midway must bring it back.
- Never flash Sign in or Today first. N-1 still applies.
- If storage fails, go to Today. Onboarding must never lock anyone out.
- 4 progress segments in the style of CMP-23, and "Skip" on every step. Android back goes to the previous step.

| Step | Luca | Title | Body | Button |
|---|---|---|---|---|
| 1 | `paw`, shakes it and wags, then `sit` and a blink | Hi {name}, I'm Luca. | I'll help you get things out of your head and get started. | Nice to meet you |
| 2 | `pencil`, slides in from the right, nods | Get it out of your head | Drop in every task, big or small. Due date and project can wait. | Next |
| 3 | `sniff`, walks in while 3 sample steps appear one by one, then `happy` with 2 bounces | Big task? I'll break it into steps | Answer five quick questions and get a short checklist. | Next |
| 4 | `LucaPeekCard` around the task field. He flicks an ear or nods while you type | What's one thing on your mind? | Add your first task. You can change it later. | Save task |
| 4, saved | `paw`. Tapping him shakes it | First task saved | Nice one. Tap my paw. | Go to Today |

- `{name}` is the first name from the existing `displayName`. Do not ask for it again.
- Step 3's checklist is sample text. Do not call the AI.
- Step 4 saves a real task through the existing task service, with the existing validation, due today. Keep the typed text and show the normal inline error if it fails. Block double taps. Do not open the AI offer sheet.
- The keyboard must not cover the field or the button on a 360 pt wide phone.

**Today tour**, once, after onboarding is finished or skipped. A banner card at the top of Today: Luca in `sit` beside a speech bubble with "Next tip". AsyncStorage key `syncore.tour.<uid>`.

1. This is Today. Whatever is due shows up here.
2. Calendar puts a dot on every day that has a task.
3. Projects keep related tasks together.
4. You're all set. Try ticking off your first task.

He nods and wags on each tip. Ticking a task while the banner is open switches him to `bow`, with "Done. That deserves a play bow.". Add a close button. Do not change the tab bar.

## Part 3: the rest of the app

Keep the existing titles, bodies and buttons. Only the picture changes.

| Place | Pose | Size |
|---|---|---|
| Today empty | `sleep` | 160 |
| Projects empty | `toys` | 180 |
| Calendar, day with no tasks | `bow` | 120 |
| Other empty states | `sit` | 140 |
| Wizard, "Writing quick questions..." | `tilt` | 140 |
| Wizard, "Building your checklist..." | `sniff` | 160 |
| Calendar Connect, connected | `fetch`, 4 wags once | 140 |
| Full-screen load errors (CMP-16) | `wait` above the title. Keep the alert icon beside the title | 140 |

- If the space is too short, shrink him before pushing text or buttons off screen.
- Keep skeletons where they are; he sits above them in the wizard.
- Keep the round `DogMark` badge at 24 and 48 pt. Luca is unreadable that small.
- No Luca on Delete Account, confirm dialogs, form errors or toasts.

## Part 4: docs

Update `docs/BLUEPRINT.md` in the same change. Use the next free IDs; check the ID Index first.

- B5: allow Luca, full body, beside the dog mark.
- B7: add the motion table above. State the exception: Luca alone may loop (breathing, idle) and run longer than 250 ms, and never under Reduce Motion.
- B6: add `Luca` and `LucaPeekCard`. Update CMP-15 and CMP-16.
- B9: add the new strings.
- A1, A4, A5: add the two new screens, the gate states and the Today tour.
- Doc 1: add the user story and requirement. Update the traceability matrix, ID Index, Feature Log and Revision History.

## Order of work

1. Report what you found: Expo and React Native versions, whether the auth, Today, wizard, Projects and Calendar screens exist yet, and any conflict with this prompt. If a screen in Part 3 is not built, skip it and list it. Stop and ask only if the auth flow or task service is missing.
2. Part 1, then a temporary screen showing all 15 poses. Compare them with `poses-preview.png`. Remove the screen before you finish.
3. Part 2, then Part 3, then Part 4. Commit after each part with Conventional Commits, on `feat/luca-mascot`.

## Tests

- `Luca` renders every pose in `lucaPoses`, and is hidden from screen readers unless it has a label.
- With Reduce Motion on, no idle or looping animation starts.
- Timers are cleared on unmount.
- Gate: a new profile opens onboarding; an existing user never does; `pending` survives a restart; Skip and finish both set `done`; a storage error goes to Today.
- Step 4 saves one task on a double tap and keeps the text after a failed save.
- The wake-up screen shows once.

## Out of scope

New artwork, sound, haptics, notifications, a setting to turn Luca off, app icon changes, and anything in `worker/` or `firebase/`.

## Gate

Run `npm run lint`, `npm run typecheck`, `npm test` and `npx expo-doctor`, and show the full output. Then give me a short checklist to run in Expo Go: fresh install, new account, existing account, Skip, Reduce Motion, dark mode, a 360 pt phone, and Android back.

Do not claim it works on a phone: I will check that. State anything you skipped or could not verify, and the risk.
