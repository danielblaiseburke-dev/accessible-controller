# Google sign-in and cloud saving (one Google Cloud project)

Accessible Controller can sign each person in with their Gmail and save to the cloud:

- the household's game profiles (shared by the admin and the player), and
- each person's own preferences (start listening straight away, large text).

AI keys (Groq, Claude) are never uploaded. They stay in the settings folder on the computer.

Everything lives in **one Google Cloud project**:

- Firebase Authentication does the Google sign-in.
- Firestore (Native mode) stores the data.
- The free tier covers a household, so it costs $0 and needs no billing account.

## Roles

- The **first person to sign in becomes the admin** of a new household. That is the person who sets the app up.
- The admin invites the player by Gmail address (Admin page > Google sign-in and cloud saving > Invite).
- When the player signs in with that Gmail, they join the household as a **player**.
- When the admin is signed in with their Google account, Admin opens without the PIN.
- The app still always opens for the player.

## Set-up (about 15 minutes, done once by the admin)

Never paste any of these values into a chat, an issue or a commit.

1. **Create the project.**
   - Open <https://console.cloud.google.com>.
   - Use the project picker, then New project, and name it, for example "accessible-controller".
   - Note its **Project ID**.
2. **Add Firebase to the same project.**
   - Open <https://console.firebase.google.com>.
   - Choose Create a project, then pick the existing Google Cloud project from step 1.
   - Google Analytics isn't needed.
3. **Turn on Google sign-in.**
   - In Firebase, go to Build > Authentication > Get started.
   - Open Sign-in method > Google > Enable.
   - Pick your support email and Save.
4. **Create the database.**
   - In the Google Cloud console, go to Firestore > Create database.
   - Choose **Native mode**, a location near you (for example `nam5` or `eur3`), and production rules.
   - Then open the **Rules** tab, replace everything with the contents of `cloud/firestore.rules` from this repo, and click **Publish**.
5. **Consent screen.**
   - In the Google Cloud console, go to Google Auth Platform (APIs & Services > OAuth consent screen).
   - Branding: set App name "Accessible Controller" and your support email.
   - Audience: choose External, keep it in **Testing**, and add **both Gmail addresses** (yours and the player's) as test users.
6. **Desktop sign-in client.**
   - Go to Google Auth Platform > Clients > Create client.
   - Set Application type to **Desktop app** and name it "Accessible Controller".
   - Copy the **Client ID** and **Client secret**.
7. **Web API key.**
   - In Firebase, open the gear icon > Project settings > General and copy the **Web API key**.
   - If none shows yet, add a Web app there (`</>`) and it will appear.

## Give the app the four values

Pick one way.

- **In the app (recommended).**
  - On the Surface, open Settings > Admin, then the Admin page, then **Google sign-in and cloud saving** > Project values.
  - Type the Project ID, Web API key, Client ID and Client secret, then click Save values.
  - They are saved in `%APPDATA%\VoiceHelper\cloud.json` on that computer only.
- **Built into every download.**
  - In GitHub, go to the repo's Settings > Secrets and variables > Actions > New repository secret.
  - Add `GCP_PROJECT_ID`, `FIREBASE_API_KEY`, `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET`.
  - The next build puts them in the app, so no computer needs them typed.
  - Note: the releases are public, so anyone who downloads one can read these values.
  - Google treats a desktop client secret and a Firebase API key as not truly secret, and your data stays protected by the Firestore rules (only household members can read it).
  - Still, the in-app way keeps them out of the public download.

## Sign in

1. Open the app and go to Settings > Account, then click **Sign in with Google**.
2. Google's page opens in the browser. Choose the Gmail and allow access.
3. The app shows "Saved to the cloud just now".
4. Sign in as the admin first. Then invite the player, and the player signs in on Settings with their own Gmail.

Google's own page needs a keyboard or mouse once per computer, so someone can help with that step. After that, the app keeps the sign-in and saves by itself.

## How saving works

- Changes are sent shortly after they are made. The app also syncs when it opens, and from Settings > Account > Save now.
- For each profile, the newer copy wins. Deleting a profile deletes it everywhere.
- The first time a computer joins, the household's copies win, so a fresh install never overwrites them.

## If something goes wrong

- **"Sign-in isn't switched on yet"**: the four values aren't set (see above).
- **Google says the app is blocked or "access denied"**: add that Gmail as a test user (step 5).
- **"invalid audience" or "INVALID_IDP_RESPONSE"**: the Client ID must come from the same project. Otherwise, add it in Firebase under Authentication > Sign-in method > Google > Allowlist client IDs from external projects.
- **"PERMISSION_DENIED"**: publish `cloud/firestore.rules` (step 4). A player also needs an invite from the admin before their first sign-in.
