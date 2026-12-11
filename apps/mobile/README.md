# AI Study — mobile app (Expo)

Student app for iOS and Android built with Expo SDK 58 and expo-router. It talks to the REST API in `apps/api` through the shared client in `packages/shared`.

## Run

```bash
# from the repository root, with the API running (npm run dev:api)
npm run dev:mobile          # = npx expo start in apps/mobile
```

Scan the QR code with **Expo Go** or with a development build (`npx expo run:android` / `run:ios`).

### API URL

The app reads the API origin from `EXPO_PUBLIC_API_URL`, or else from `expo.extra.apiUrl` in `app.json` (default `http://localhost:4000`).

- **Android emulator:** use `http://10.0.2.2:4000`.
- **iOS simulator:** `http://localhost:4000` works.
- **Physical device:** `localhost` points at the phone itself. Use your computer's LAN IP. The phone and computer must be on the same network and port 4000 must be allowed through the firewall:

  ```bash
  EXPO_PUBLIC_API_URL=http://192.168.1.20:4000 npx expo start
  ```

Mobile requests send no `Origin` header, so the API's CORS allow-list doesn't need to change.

## Auth and sessions

- The client logs in with `X-Client-Type: mobile`. The API then returns the refresh token in the body instead of a cookie.
- The refresh token is stored in the OS keychain/keystore (`expo-secure-store`); the access token lives only in memory.
- On launch, the app restores the session with `POST /auth/refresh`, then `GET /auth/me`.
- Concurrent 401 responses trigger a single shared refresh, because refresh tokens rotate.
- Changing the password signs out other devices and stores the new token pair returned by the API.

## Push notifications

- Push uses `expo-notifications`. After sign-in the app asks for permission, gets an Expo push token, and registers it with `POST /notifications/devices`. The token is removed again on sign-out.
- Push needs a **physical device** and an **EAS project id**. Run `eas init`, or set `expo.extra.eas.projectId` in `app.json`. Without one, registration is skipped quietly; the Profile tab's "Enable push notifications" shows the reason.
- Remote push is limited in Expo Go on Android; use a development build to test it.
- Tapping a notification opens `data.route`. The allowed routes are `/documents/:id`, `/quizzes/:id`, `/exams/attempts/:id`, `/planner`, `/flashcards/review` and `/subscription`.

## Features

| Area | Screens |
| --- | --- |
| Auth | Login, register, forgot password; session restore with a splash gate |
| Home | Streak, daily goal, flashcards due, today's sessions, weak topics, continue learning, upcoming exams |
| Study | Course search → curriculum (chapter completion) → material viewer (complete, bookmark, study-time logging) |
| Tutor | Conversations (English/Hindi/Punjabi), chat with citations, feedback, regenerate; "Ask the tutor" from a document |
| Practice | Quizzes: create from a topic, document, question bank or past papers; take with timer and autosave; review with explanations. Mock exams: overview, timed runner with sections, palette and mark-for-review; results with rank, section/topic breakdown and AI suggestions |
| Documents | Upload (PDF/DOCX/TXT/images), status polling, AI summary, generate quiz or flashcards |
| Flashcards | Decks, add card, spaced-repetition review (flip, then Hard / Good / Easy) |
| Planner | 7- or 30-day agenda; done/skip/undo, move to another day, rebalance missed sessions |
| Notifications | List, mark read / all read, deep links |
| Subscription | Plan, usage meters, plan list (upgrades happen on the web) |
| Profile | Edit profile (name, phone, language, daily goal), change password, sign out |

## Notes

- **No streaming in the tutor.** React Native's `fetch` can't read a streaming response body, so the tutor requests a JSON answer (`stream: false`). Answers appear when complete.
- **No extra dependencies.** The UI uses only core React Native: emoji icons, View-based progress bars, and a small Markdown renderer in `src/markdown.tsx`.
- **Checks:** `npm run typecheck -w @asp/mobile`. `npx expo export --platform android` bundles the app without a device.
