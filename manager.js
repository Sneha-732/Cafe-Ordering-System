
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
  getFirestore,
  collection,
  query,
  orderBy,
  onSnapshot,
  doc,
  getDoc,
  updateDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
  getAuth,
  signInWithEmailAndPassword,
  onAuthStateChanged,
  signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import { firebaseConfig } from "./firebase-config.js";

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);
const $ = id => document.getElementById(id);

let allOrders = [];
let filter = "All";
let unsubscribe = null;

const money = n =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0
  }).format(n);

// Manager login
$("loginForm").addEventListener("submit", async e => {
  e.preventDefault();
  $("loginError").textContent = "";

  try {
    await signInWithEmailAndPassword(
      auth,
      $("loginEmail").value.trim(),
      $("loginPassword").value
    );
  } catch (err) {
    console.error("Manager Login Error:", err);

    $("loginError").textContent =
      "Login failed: " + err.code;
}
});

// Logout
$("logoutBtn").onclick = () => signOut(auth);

// Authentication and manager authorization
onAuthStateChanged(auth, async user => {
  if (unsubscribe) {
    unsubscribe();
    unsubscribe = null;
  }

  $("loginPanel").hidden = true;
  $("dashboard").hidden = true;

  if (!user) {
    $("loginPanel").hidden = false;
    return;
  }

  try {
    const managerRef = doc(db, "managerUids", user.uid);
    const managerSnap = await getDoc(managerRef);

    if (
      !managerSnap.exists() ||
      managerSnap.data().active !== true
    ) {
      await signOut(auth);
      $("loginPanel").hidden = false;
      $("loginError").textContent =
        "You are not authorized to access this dashboard.";
      return;
    }

    $("dashboard").hidden = false;
    listenOrders();

  } catch (err) {
    console.error(err);
    $("loginPanel").hidden = false;
    $("loginError").textContent =
      "Could not verify manager access. Please try again.";
    await signOut(auth);
  }
});

// Real-time order listener
function listenOrders() {
  if (unsubscribe) unsubscribe();

  const q = query(
    collection(db, "orders"),
    orderBy("createdAt", "desc")
  );

  unsubscribe = onSnapshot(q, snap => {
    allOrders = snap.docs.map(d => ({
      id: d.id,
      ...d.data()
    }));

    render();

  }, err => {
    console.error(err);
    $("ordersList").innerHTML =
      '<div class="col-12"><div class="alert alert-danger">Cannot load orders. Check Firestore rules and manager permissions.</div></div>';
  });
}

// Dashboard rendering
function render() {
  const count = status =>
    allOrders.filter(o => o.orderStatus === status).length;

  $("pendingCount").textContent =
    count("awaiting_payment_verification");

  $("activeCount").textContent =
    count("accepted") + count("preparing");

  $("readyCount").textContent =
    count("ready") + count("served");

  const shown = allOrders.filter(o =>
    filter === "All" ||
    (filter === "Payment check" &&
      o.orderStatus === "awaiting_payment_verification") ||
    o.orderStatus === filter.toLowerCase()
  );

  $("ordersList").innerHTML = shown.length
    ? shown.map(o => `
      <div class="col-lg-6">
        <article class="order-card">
          <div class="d-flex justify-content-between gap-2">
            <div>
              <span class="status-pill">
                ${String(o.orderStatus || "").replaceAll("_", " ")}
              </span>
              <h5 class="mt-2 mb-1">
                Table ${String(o.tableNumber).padStart(2, "0")}
              </h5>
              <div class="order-meta">
                Order ${o.id.slice(0, 8)} · ${o.customerName || "Guest"}
              </div>
            </div>
            <strong>${money(o.total || 0)}</strong>
          </div>

          <hr>

          <div>
            ${(o.items || []).map(i => `
              <div class="d-flex justify-content-between small mb-1">
                <span>${i.quantity} × ${i.name}</span>
                <strong>${money(i.lineTotal)}</strong>
              </div>
            `).join("")}
          </div>

          <div class="small mt-3">
            <strong>Payment:</strong>
            ${o.paymentStatus === "verified"
              ? "Verified"
              : "Needs manual verification"}
          </div>

          <div class="order-actions mt-3">
            ${actionButtons(o)}
          </div>
        </article>
      </div>
    `).join("")
    : '<div class="col-12"><div class="empty-state">No orders in this view yet.</div></div>';
}

// Order action buttons
function actionButtons(o) {
  if (o.orderStatus === "awaiting_payment_verification") {
    return `
      <button class="btn btn-sm btn-success"
        data-action="verify" data-id="${o.id}">
        Verify payment & accept
      </button>

      <button class="btn btn-sm btn-outline-danger"
        data-action="reject" data-id="${o.id}">
        Reject
      </button>
    `;
  }

  if (o.orderStatus === "accepted")
    return `<button class="btn btn-sm btn-primary"
      data-action="preparing" data-id="${o.id}">
      Start preparing
    </button>`;

  if (o.orderStatus === "preparing")
    return `<button class="btn btn-sm btn-success"
      data-action="ready" data-id="${o.id}">
      Mark ready
    </button>`;

  if (o.orderStatus === "ready")
    return `<button class="btn btn-sm btn-dark"
      data-action="served" data-id="${o.id}">
      Mark served
    </button>`;

  return "";
}

// Update order status
$("ordersList").addEventListener("click", async e => {
  const b = e.target.closest("[data-action]");
  if (!b) return;

  const id = b.dataset.id;
  const action = b.dataset.action;

  let changes = {
    updatedAt: serverTimestamp()
  };

  if (action === "verify") {
    if (!confirm(
      "Confirm you checked the actual payment in the cafe's UPI/bank app?"
    )) return;

    changes.paymentStatus = "verified";
    changes.orderStatus = "accepted";

  } else if (action === "reject") {
    if (!confirm("Reject this order?")) return;
    changes.orderStatus = "rejected";

  } else {
    changes.orderStatus = action;
  }

  try {
    await updateDoc(doc(db, "orders", id), changes);
  } catch (err) {
    console.error(err);
    alert("Could not update order. Check manager permissions.");
  }
});

// Filters
document.querySelectorAll(".filter-btn").forEach(b => {
  b.onclick = () => {
    filter = b.dataset.filter;

    document.querySelectorAll(".filter-btn").forEach(x =>
      x.classList.toggle("active", x === b)
    );

    render();
  };
});
