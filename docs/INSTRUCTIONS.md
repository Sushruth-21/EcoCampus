# Setup and Usage Instructions

## 1. Firebase Configuration

The application requires a Firebase project. The configuration is stored in `firebase-applet-config.json`.

### Step 0: Activating Firebase Services
If you are using a new project (like `copper-index-492004-t7`), you must manually "Get Started" with services in the Firebase Console:
1. Go to [Firebase Console](https://console.firebase.google.com/project/copper-index-492004-t7/authentication).
2. Click the **Build** menu in the sidebar.
3. Click **Authentication** and then click the **Get Started** button.
4. Go to the **Sign-in method** tab, click **Add new provider**, select **Google**, enable it, and save.
5. Repeat this for **Firestore Database** (click "Create database").

### Required Environment Variables:
For local development using Vite, you must prefix your environment variables with `VITE_`.

1. **Create a `.env.local` file** in the root of the project.
2. **Add your Gemini API Key:**
   ```env
   VITE_GEMINI_API_KEY=your_gemini_api_key_here
   ```
   *Note: If you use `GEMINI_API_KEY` without the `VITE_` prefix, it will not be accessible in the client-side code.*

## 2. Running the Application

### Installation:
To install all required modules at a single go, you can use the standard npm command:
```bash
npm install
```
Alternatively, you can refer to `requirements.txt` for a list of all dependencies.

### Development Mode:
The application runs on port 3000.
```bash
npm run dev
```

### Building for Production:
```bash
npm run build
```

## 3. User Onboarding

1. **Login:** Use Google Authentication to sign in.
2. **Profile Setup:** Navigate to the **Workspace** tab to enter your USN and verify your academic status.
3. **Marketplace:** Browse items or list your own. Merit scores automatically apply discounts to buyers.
4. **Meetups:** Once a deal is made, use the **Meetups** tab to schedule a safe handover at a campus hotspot.

## 4. Security Rules Deployment

To deploy the latest security rules:
1. Ensure `firestore.rules` is updated.
2. Use the `deploy_firebase` tool or the Firebase CLI.

## 5. Troubleshooting Google Authentication

If the Google Login popup appears for a short interval and then disappears (flashes) on `localhost`, it's usually due to one of the following reasons:

### A. Missing Authorized Domain
1. Go to the [Firebase Console](https://console.firebase.google.com/).
2. Select your project.
3. Navigate to **Authentication** > **Settings** > **Authorized domains**.
4. Ensure `localhost` is listed. If not, add it.

### B. Google Cloud Console Restrictions
1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Select your project.
3. Navigate to **APIs & Services** > **Credentials**.
4. Under **OAuth 2.0 Client IDs**, find the "Web client" used by Firebase.
5. In **Authorized JavaScript origins**, add:
   - `http://localhost:3000`
   - `https://copper-index-492004-t7.firebaseapp.com`
6. In **Authorized redirect URIs**, add:
   - `http://localhost:3000/__/auth/handler`
   - `https://copper-index-492004-t7.firebaseapp.com/__/auth/handler`

### C. Third-Party Cookies
Firebase Authentication popups require third-party cookies to be enabled in your browser. If they are blocked, the popup will fail to communicate back to your app and will close immediately.

### E. Error 400: invalid_request
If you see this error on the Google login screen, it means the `redirect_uri` is not authorized.

**Checklist to fix:**
1. **Match Config:** Ensure `authDomain` in `firebase-applet-config.json` is `copper-index-492004-t7.firebaseapp.com`.
2. **No Trailing Slashes:** In Google Cloud Console, ensure URLs do NOT end with a `/` (e.g., use `http://localhost:3000`, not `http://localhost:3000/`).
3. **Authorized Domains:** In Firebase Console > Authentication > Settings, ensure `localhost` is added to the "Authorized domains" list.
4. **Support Email:** In Firebase Console > Authentication > Sign-in method > Google, ensure a "Project support email" is selected.
