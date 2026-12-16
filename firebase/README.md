# Firestore rules for online RSVPs

`invito.rules` is Invito's block for the shared `gopinath-apps` Firestore rules (between the
`// ── INVITO (begin)` and `// ── INVITO (end)` markers). It is **not deployed** from this repository.
To go live, paste the block into the live rules (inside `match /databases/{database}/documents { … }`),
keeping every other app's block exactly as it is, and publish. Anonymous sign-in must be enabled in
Firebase Authentication (it already is for other apps in the project).

Until the block is live, turning on "Collect replies online" fails with a permission error and the
app says so; pasted WhatsApp replies keep working.
