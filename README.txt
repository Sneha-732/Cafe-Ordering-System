THE DAILY GRIND — FIREBASE CAFE ORDERING STARTER

FILES
- index.html: customer cafe website
- manager.html: manager sign-in and live order dashboard
- customer.js / manager.js: Firebase app logic
- firebase-config.js: your Firebase web config and cafe UPI settings
- styles.css: design
- firestore.rules: database access rules

IMPORTANT LIMITATIONS
1. The current payment flow is MANUAL verification. The customer tapping "I have paid" only sends an order request. It does not prove payment.
2. The manager must check the actual payment in the merchant UPI/bank app before clicking "Verify payment & accept".
3. This is a starter implementation. Before real commercial use, add server-side price validation, stronger customer order access tokens, rate limiting, cancellation policy enforcement, backups, monitoring and payment-provider webhooks.
4. The customer page currently contains a sample menu and prices. Edit the products array in customer.js.
5. Replace the sample cafe name, UPI ID and UPI display name in firebase-config.js.

SETUP
A. Firebase Console > Project settings > General > Your apps:
   copy the Web App config into firebase-config.js, replacing placeholders.
B. Firebase Console > Authentication > Get started > Sign-in method:
   enable Email/Password.
C. Authentication > Users > Add user:
   create the manager email/password. Do not share the password.
D. Open the created manager user and copy its UID.
E. Firestore Database > Data:
   create collection "managerUids"; add a document whose document ID is exactly the manager UID.
   This allowlist document must be created by you in the Firebase Console, not by the website.
F. Firestore Database > Rules:
   replace the rules with firestore.rules and click Publish.
G. Edit firebase-config.js:
   set cafeSettings.upiId to the cafe's real UPI ID, and set cafeName/upiName.
H. Run using a local static server or deploy to Firebase Hosting / another HTTPS host.
   ES module imports generally do not work by opening index.html as file:// directly.
I. Open index.html for customers and manager.html for the manager.

TABLE QR CODES
Create a QR code per table pointing to the customer page with a table parameter after we add table-locking/session support. Do not assume a printed QR alone prevents remote or prank orders.

SECURITY NOTE
Firebase web config is not a server secret. Firestore rules are essential. Never place service-account private keys in this folder or browser code.
