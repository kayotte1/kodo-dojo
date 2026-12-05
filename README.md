# Kodo Dojo

A phone-first coding dojo built like Kotoba Dojo. Each language has its own track:

| Track | Lessons | Focus |
|---|---|---|
| **Luau** | 15 (Beginner → Advanced) | `--!strict`, types, closures, OOP, `task.*`, connection cleanup, zero-trust RemoteEvents |
| **Python** | 16 (Beginner → Advanced) | Fundamentals → returns math, moving averages, backtesting, drawdown, Kelly, Sharpe, overfitting, testing |
| C++ / OCaml | coming soon | Low-latency systems / Jane Street's language |

**Glossary:** 201 terms, each with its symbol, a plain definition, a mini example, a Luau-vs-Python comparison where they differ, and a link to the lesson that teaches it. It also has a Symbol quiz and flashcards in the spaced-review deck. Finishing a lesson adds that lesson's terms to your review automatically.

**Themes:** Ink (default), Matrix (green), Red pill and Blue pill, with live code rain. Pick one from ◐ on the home screen or in Settings.

Code really runs on the device. Luau runs on the Luau VM compiled to WebAssembly (vendored in `vendor/luau-web`, MIT). Python runs on CPython via Pyodide, which downloads about 12 MB from jsDelivr the first time and is then cached for offline use.

## Put it on GitHub Pages (same as Kotoba)

1. Create a new repo on GitHub, for example `kodo-dojo` under `kayotte1`.
2. Upload **everything in this folder**, keeping the folder structure. You can drag and drop it in the GitHub web UI ("Add file → Upload files").
3. In the repo, go to **Settings → Pages → Build and deployment**. Choose "Deploy from a branch", then `main` / `root`, then **Save**.
4. After a minute it's live at `https://kayotte1.github.io/kodo-dojo/`.
5. On iPhone: open that URL in **Safari → Share → Add to Home Screen**. On PC: open it in Chrome or Edge and click the install icon in the address bar.

## Cloud sync (optional, free Firebase)

You can reuse Kotoba's Firebase project. Kodo writes only to `users/{uid}/apps/kodo-dojo`, so it never touches Kotoba's data.

1. In the Firebase console, open **Authentication → Sign-in method** and enable **Email/Password**.
2. Under **Authentication → Settings → Authorized domains**, add `kayotte1.github.io` if it isn't already there.
3. Make sure your **Firestore rules** only let people read and write their own data:

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/{document=**} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

4. Paste your web config into `config.js` (best for friends, since nobody has to paste anything) **or** paste it once in the app under **Settings → Cloud sync**.
5. Sign in with the same email on your PC and iPhone. Progress merges automatically, so nothing done on either device gets lost.

The web config isn't a secret. The rules above are what keep each person's data private.

## How the lessons are built

Every lesson follows the same evidence-based sequence:

1. **Guess first** (pretesting)
2. **Worked example**, stepped through one line at a time, plus a "why" question (Sweller, Chi)
3. **Predict the output** (retrieval practice)
4. **Complete the code** (faded example)
5. **Put it in order** (Parsons problem)
6. **Find the bug**
7. **Write it yourself**, with real code checked by hidden tests
8. **Master's note** and **explain it in your own words**

You need 80% right on first try to unlock the next lesson (mastery learning). Every answered question becomes an SM-2 spaced-repetition card. Reviews interleave topics and languages. See **The science** in the app for the full list and sources.

## Verifying content

Every predict, fill, parsons, write and learn exercise is executed against the real runtimes:

```
npm i luau-web@1.5.1 pyodide@314.0.8   # in a folder, then point RT at it
RT=/path/to/that/folder node tools/verify.mjs
```

Add a lesson by appending to `content/luau.js` or `content/python.js` and run the verifier.
