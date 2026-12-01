import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
    getFirestore,
    collection,
    query,
    orderBy,
    onSnapshot,
    doc,
    getDoc,
    getDocs,
    addDoc,
    setDoc,
    updateDoc,
    deleteDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
    getAuth,
    signInWithEmailAndPassword,
    onAuthStateChanged,
    signOut
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import { firebaseConfig } from "./firebase-config.js";

// ==========================================
// FIREBASE SETUP
// ==========================================

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

const $ = id => document.getElementById(id);

let allOrders = [];
let allProducts = [];

let filter = "All";
let currentPopupType = null;

let ordersUnsubscribe = null;
let menuUnsubscribe = null;
let reviewsUnsubscribe = null;
let allReviews = [];
let reviewFilter = "all";

// ==========================================
// HELPER FUNCTIONS
// ==========================================

const money = n =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0
    }).format(Number(n) || 0);

const escapeHtml = value =>
    String(value ?? "").replace(/[&<>"']/g, char => ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    }[char]));

const statusLabel = status => ({
    awaiting_payment_verification: "Payment Pending",
    accepted: "Accepted",
    preparing: "Preparing",
    ready: "Ready",
    served: "Served",
    rejected: "Rejected"
}[status] || "Unknown");

function getOrderTime(order) {

    if (Number(order.createdAtClient) > 0) {
        return Number(order.createdAtClient);
    }

    if (order.createdAt?.toMillis) {
        return order.createdAt.toMillis();
    }

    return 0;
}

function localDateKey(date) {

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");

    return `${year}-${month}-${day}`;
}

function isToday(order) {

    const timestamp = getOrderTime(order);

    if (!timestamp) return false;

    return localDateKey(new Date(timestamp)) === localDateKey(new Date());
}

function formatDate(timestamp) {

    if (!timestamp) return "Date unavailable";

    return new Date(timestamp).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short"
    });
}

function showMessage(element, message, type = "success") {

    element.textContent = message;

    element.className = type === "success"
        ? "small mt-3 text-success"
        : "small mt-3 text-danger";
}

// ==========================================
// DEFAULT MENU PRODUCTS
// ==========================================

const defaultProducts = [
    {
        id: "c1",
        name: "Classic Cappuccino",
        category: "Coffee",
        price: 300,
        desc: "Rich espresso with silky steamed milk.",
        img: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=80",
        available: true
    },
    {
        id: "c2",
        name: "Iced Caramel Latte",
        category: "Coffee",
        price: 190,
        desc: "Chilled espresso, milk and caramel.",
        img: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=80",
        available: true
    },
    {
        id: "f1",
        name: "Grilled Club Sandwich",
        category: "Food",
        price: 220,
        desc: "Toasted bread, crisp vegetables and house sauce.",
        img: "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=80",
        available: true
    },
    {
        id: "f2",
        name: "Classic Veg Burger",
        category: "Food",
        price: 180,
        desc: "Crispy patty, fresh lettuce and signature dressing.",
        img: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80",
        available: true
    },
    {
        id: "f3",
        name: "Margherita Pizza",
        category: "Food",
        price: 280,
        desc: "Tomato, mozzarella, basil and a crisp base.",
        img: "https://images.unsplash.com/photo-1579751626657-72bc17010498?auto=format&fit=crop&w=900&q=80",
        available: true
    },
    {
        id: "d1",
        name: "Chocolate Brownie",
        category: "Desserts",
        price: 130,
        desc: "Warm chocolate brownie, baked in-house.",
        img: "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=900&q=80",
        available: true
    },
    {
        id: "d2",
        name: "New York Cheesecake",
        category: "Desserts",
        price: 210,
        desc: "Creamy cheesecake with a buttery crumb.",
        img: "https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=900&q=80",
        available: true
    },
    {
        id: "b1",
        name: "Fresh Lime Soda",
        category: "Drinks",
        price: 100,
        desc: "Fresh lime, soda and a little sparkle.",
        img: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=80",
        available: true
    }
];

// ==========================================
// SEED DEFAULT MENU ONLY IF EMPTY
// ==========================================

async function seedDefaultMenu() {

    const menuSnapshot = await getDocs(collection(db, "menu"));

    if (!menuSnapshot.empty) {
        console.log("Menu already exists. Default products skipped.");
        return;
    }

    for (const product of defaultProducts) {

        await setDoc(doc(db, "menu", product.id), {
            name: product.name,
            category: product.category,
            price: product.price,
            desc: product.desc,
            img: product.img,
            available: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp()
        });
    }

    console.log("Default menu products added successfully.");
}

// ==========================================
// MANAGER LOGIN
// ==========================================

$("loginForm").addEventListener("submit", async event => {

    event.preventDefault();

    $("loginError").textContent = "";

    try {

        await signInWithEmailAndPassword(
            auth,
            $("loginEmail").value.trim(),
            $("loginPassword").value
        );

    } catch (error) {

        console.error("Manager login error:", error);

        $("loginError").textContent =
            "Login failed: " + error.code;
    }
});

// ==========================================
// LOGOUT
// ==========================================

$("logoutBtn").addEventListener("click", async () => {

    try {
        await signOut(auth);
    } catch (error) {
        console.error("Logout error:", error);
        alert("Could not sign out. Please try again.");
    }

});

// ==========================================
// AUTHENTICATION AND AUTHORIZATION
// ==========================================

onAuthStateChanged(auth, async user => {

    if (ordersUnsubscribe) {
        ordersUnsubscribe();
        ordersUnsubscribe = null;
    }

    if (menuUnsubscribe) {
        menuUnsubscribe();
        menuUnsubscribe = null;
    }
if (reviewsUnsubscribe) {
    reviewsUnsubscribe();
    reviewsUnsubscribe = null;
}

allReviews = [];
    allOrders = [];
    allProducts = [];

    filter = "All";

    $("loginPanel").hidden = false;
    $("managerDashboard").hidden = true;

    if (!user) {
        return;
    }

    $("loginError").textContent = "";

    try {

        const managerRef = doc(db, "managerUids", user.uid);
        const managerSnap = await getDoc(managerRef);

        if (
            !managerSnap.exists() ||
            managerSnap.data().active !== true
        ) {

            await signOut(auth);

            $("loginError").textContent =
                "You are not authorized to access this dashboard.";

            return;
        }

        $("loginPanel").hidden = true;
        $("managerDashboard").hidden = false;

        populateReportYears();

        const today = new Date();
        $("customStartDate").value = localDateKey(today);
        $("customEndDate").value = localDateKey(today);
        $("reportPeriod").value = "today";
        updateReportControls();

        await seedDefaultMenu();

       listenOrders();
listenMenu();
listenReviews();
    } catch (error) {

        console.error("Manager authorization/loading error:", error);

        $("loginPanel").hidden = false;
        $("managerDashboard").hidden = true;

        $("loginError").textContent =
            "Could not load dashboard: " + error.message;

        if (auth.currentUser) {
            await signOut(auth);
        }
    }

});
// ==========================================
// SALES REPORT FILTERS
// ==========================================

function getReportRange() {

    const period = $("reportPeriod").value;
    const now = new Date();

    let start;
    let end;

    if (period === "today") {

        start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

    } else if (period === "month") {

        start = new Date(now.getFullYear(), now.getMonth(), 1);
        end = new Date(now.getFullYear(), now.getMonth() + 1, 1);

    } else if (period === "year") {

        start = new Date(now.getFullYear(), 0, 1);
        end = new Date(now.getFullYear() + 1, 0, 1);

    } else if (period === "selectYear") {

        const year = Number($("reportYear").value) || now.getFullYear();
        start = new Date(year, 0, 1);
        end = new Date(year + 1, 0, 1);

    } else {

        const startValue = $("customStartDate").value;
        const endValue = $("customEndDate").value;

        if (!startValue || !endValue) {
            return null;
        }

        const [startYear, startMonth, startDay] = startValue.split("-").map(Number);
        const [endYear, endMonth, endDay] = endValue.split("-").map(Number);

        start = new Date(startYear, startMonth - 1, startDay);
        // Add one day so the selected end date is included.
        end = new Date(endYear, endMonth - 1, endDay + 1);

        if (start >= end) {
            return null;
        }
    }

    return { start, end };
}

function getReportOrders() {

    const range = getReportRange();

    if (!range) return [];

    return allOrders.filter(order => {
        const timestamp = getOrderTime(order);

        if (!timestamp) return false;

        const orderDate = new Date(timestamp);
        return orderDate >= range.start && orderDate < range.end;
    });
}

function getReportLabel() {

    const period = $("reportPeriod").value;
    const now = new Date();

    if (period === "today") return "Today";
    if (period === "month") {
        return now.toLocaleDateString("en-IN", {
            month: "long",
            year: "numeric"
        });
    }
    if (period === "year") return `Year ${now.getFullYear()}`;

    if (period === "selectYear") {
        return `Year ${$("reportYear").value}`;
    }

    const start = $("customStartDate").value;
    const end = $("customEndDate").value;

    if (!start || !end) return "Custom Date Range";

    return `${start} to ${end}`;
}

function updateReportControls() {

    const period = $("reportPeriod").value;

    $("reportYearWrap").hidden = period !== "selectYear";
    $("customDateWrap").hidden = period !== "custom";

    renderSalesReport();
}

function populateReportYears() {

    const yearSelect = $("reportYear");
    const currentYear = new Date().getFullYear();

    yearSelect.innerHTML = "";

    // Include previous years and a few future years.
    for (let year = currentYear + 5; year >= 2000; year--) {
        const option = document.createElement("option");
        option.value = year;
        option.textContent = year;
        yearSelect.appendChild(option);
    }

    yearSelect.value = currentYear;
}

function renderSalesReport() {

    const selectedOrders = getReportOrders();

    const completedOrders = selectedOrders.filter(order =>
        order.orderStatus === "served" &&
        order.paymentStatus === "verified"
    );

    const pendingOrders = selectedOrders.filter(order =>
        order.orderStatus === "awaiting_payment_verification"
    );

    const revenue = completedOrders.reduce(
        (total, order) => total + (Number(order.total) || 0),
        0
    );

    const label = getReportLabel();

    $("totalOrdersLabel").textContent = `Total Orders · ${label}`;
    $("completedOrdersLabel").textContent = `Completed Orders · ${label}`;
    $("revenueLabel").textContent = `Revenue · ${label}`;
    $("pendingOrdersLabel").textContent = `Pending Orders · ${label}`;

    $("todayOrders").textContent = selectedOrders.length;
    $("todayCompleted").textContent = completedOrders.length;
    $("todayRevenue").textContent = money(revenue);
    $("pendingCount").textContent = pendingOrders.length;
}

$("reportPeriod").addEventListener("change", updateReportControls);
$("reportYear").addEventListener("change", renderSalesReport);
$("customStartDate").addEventListener("change", renderSalesReport);
$("customEndDate").addEventListener("change", renderSalesReport);

// ==========================================
// REAL-TIME ORDER LISTENER
// ==========================================

function listenOrders() {

    if (ordersUnsubscribe) {
        ordersUnsubscribe();
    }

    const ordersQuery = query(
        collection(db, "orders"),
        orderBy("createdAt", "desc")
    );

    ordersUnsubscribe = onSnapshot(

        ordersQuery,

        snapshot => {

            allOrders = snapshot.docs.map(orderDoc => ({
                id: orderDoc.id,
                ...orderDoc.data()
            }));

            console.log("Orders loaded:", allOrders.length);

            renderSalesReport();
            renderOrders();
            renderOrderStatistics();

            if (currentPopupType && !$("statsPopup").hidden) {
                openStatsPopup(currentPopupType);
            }

        },

        error => {

            console.error("Order loading error:", error);

            $("ordersList").innerHTML = `
                <div class="empty-state">
                    Could not load orders: ${escapeHtml(error.message)}
                </div>
            `;
        }
    );
}

// ==========================================
// ORDER STATISTICS
// ==========================================

function renderOrderStatistics() {

    const count = status =>
        allOrders.filter(order =>
            order.orderStatus === status
        ).length;

    const reportOrders = getReportOrders();

    $("pendingCount").textContent =
        reportOrders.filter(order =>
            order.orderStatus === "awaiting_payment_verification"
        ).length;

    $("activeCount").textContent =
        count("accepted") + count("preparing");

    $("readyCount").textContent =
        count("ready");
}

// ==========================================
// DISPLAY ORDERS
// ==========================================

function renderOrders() {

    const shown = allOrders.filter(order =>
        filter === "All" ||
        filter === "all" ||
        order.orderStatus === filter
    );

    if (!shown.length) {

        $("ordersList").innerHTML = `
            <div class="empty-state">
                No orders in this view yet.
            </div>
        `;

        return;
    }

    $("ordersList").innerHTML = shown.map(order => `

        <article class="order-card">

            <div class="d-flex justify-content-between gap-2">

                <div>

                    <span class="status-pill">
                        ${escapeHtml(statusLabel(order.orderStatus))}
                    </span>

                    <h5 class="mt-2 mb-1">
                        Table ${escapeHtml(
                            String(order.tableNumber ?? "—").padStart(2, "0")
                        )}
                    </h5>

                    <div class="order-meta">
                        Order ${escapeHtml(order.id.slice(0, 8))}
                        · ${escapeHtml(order.customerName || "Guest")}
                    </div>

                    <div class="small muted mt-1">
                        ${escapeHtml(formatDate(getOrderTime(order)))}
                    </div>

                </div>

                <strong>${money(order.total)}</strong>

            </div>

            <hr>

            <div>
                ${(Array.isArray(order.items) ? order.items : []).map(item => `

                    <div class="d-flex justify-content-between small mb-1">
                        <span>
                            ${escapeHtml(item.quantity)}
                            × ${escapeHtml(item.name)}
                        </span>

                        <strong>
                            ${money(item.lineTotal ?? (
                                Number(item.price || 0) *
                                Number(item.quantity || 0)
                            ))}
                        </strong>
                    </div>

                `).join("")}
            </div>

            <div class="small mt-3">
                <strong>Payment:</strong>
                ${escapeHtml(
                    order.paymentStatus === "verified"
                        ? "Verified"
                        : "Needs manual verification"
                )}
            </div>

            <div class="order-actions mt-3">
                ${actionButtons(order)}
            </div>

        </article>

    `).join("");
}
// ==========================================
// REPORT CARD POPUP
// ==========================================

function openStatsPopup(type) {

    currentPopupType = type;

    const reportOrders = getReportOrders();
    const reportLabel = getReportLabel();

    const completedOrders = reportOrders.filter(order =>
        order.orderStatus === "served" &&
        order.paymentStatus === "verified"
    );

    let selectedOrders = [];
    let heading = "";
    let revenue = 0;

    if (type === "total") {
        heading = `Total Orders · ${reportLabel}`;
        selectedOrders = reportOrders;

    } else if (type === "completed") {
        heading = `Completed Orders · ${reportLabel}`;
        selectedOrders = completedOrders;

    } else if (type === "revenue") {
        heading = `Revenue Details · ${reportLabel}`;
        selectedOrders = completedOrders;

        revenue = completedOrders.reduce(
            (sum, order) => sum + (Number(order.total) || 0),
            0
        );

    } else if (type === "pending") {
        heading = `Pending Orders · ${reportLabel}`;
        selectedOrders = reportOrders.filter(order =>
            order.orderStatus === "awaiting_payment_verification"
        );
    }

    $("statsPopupTitle").textContent = heading;
    $("statsPopupSubtitle").textContent =
        `Showing orders for ${reportLabel}`;

    $("statsPopupSummary").innerHTML = `
        <div class="stat-card">
            <div class="stat-label">Matching Orders</div>
            <div class="stat-value">${selectedOrders.length}</div>
            ${type === "revenue"
                ? `<div class="stat-note">Total verified revenue: ${money(revenue)}</div>`
                : ""}
        </div>
    `;

    if (!selectedOrders.length) {

        $("statsPopupOrders").innerHTML = `
            <div class="panel">
                <h3>No matching orders found</h3>
                <p>There are no orders in this report period.</p>
            </div>
        `;

    } else {

        $("statsPopupOrders").innerHTML = selectedOrders.map(order => `

            <article class="panel order-card">

                <div class="d-flex justify-content-between gap-2">
                    <div>
                        <span class="status-pill">
                            ${escapeHtml(statusLabel(order.orderStatus))}
                        </span>

                        <h3>Order #${escapeHtml(String(order.id).slice(-6))}</h3>

                        <p>
                            <strong>Customer:</strong>
                            ${escapeHtml(order.customerName || "Guest")}
                        </p>

                        <p>
                            <strong>Table:</strong>
                            ${escapeHtml(order.tableNumber ?? "—")}
                        </p>

                        <p>
                            <strong>Date:</strong>
                            ${escapeHtml(formatDate(getOrderTime(order)))}
                        </p>
                    </div>

                    <strong>${money(order.total)}</strong>
                </div>

                <hr>

                <strong>Items</strong>

                ${(Array.isArray(order.items) ? order.items : []).map(item => `
                    <div class="d-flex justify-content-between small mb-1">
                        <span>
                            ${escapeHtml(item.quantity)}
                            × ${escapeHtml(item.name)}
                        </span>

                        <strong>
                            ${money(item.lineTotal ?? (
                                Number(item.price || 0) *
                                Number(item.quantity || 0)
                            ))}
                        </strong>
                    </div>
                `).join("")}

                <p class="small mt-3">
                    <strong>Payment:</strong>
                    ${escapeHtml(
                        order.paymentStatus === "verified"
                            ? "Verified"
                            : "Needs manual verification"
                    )}
                </p>

            </article>

        `).join("");
    }

    $("statsPopup").hidden = false;
    document.body.style.overflow = "hidden";
}

document.querySelectorAll(".clickable-stat").forEach(card => {

    const openCard = () => openStatsPopup(card.dataset.stat);

    card.addEventListener("click", openCard);

    card.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openCard();
        }
    });
});

function closeStatsPopup() {
    $("statsPopup").hidden = true;
    document.body.style.overflow = "";
    currentPopupType = null;
}

$("closeStatsPopup").addEventListener("click", closeStatsPopup);

document.addEventListener("keydown", event => {
    if (event.key === "Escape" && !$("statsPopup").hidden) {
        closeStatsPopup();
    }
});

// ==========================================
// ORDER ACTION BUTTONS
// ==========================================

function actionButtons(order) {

    const id = escapeHtml(order.id);

    if (order.orderStatus === "awaiting_payment_verification") {

        return `
            <button
                class="btn btn-sm btn-success"
                data-action="verify"
                data-id="${id}"
            >
                Verify payment & accept
            </button>

            <button
                class="btn btn-sm btn-outline-danger"
                data-action="reject"
                data-id="${id}"
            >
                Reject
            </button>
        `;
    }

    if (order.orderStatus === "accepted") {

        return `
            <button
                class="btn btn-sm btn-primary"
                data-action="preparing"
                data-id="${id}"
            >
                Start preparing
            </button>
        `;
    }

    if (order.orderStatus === "preparing") {

        return `
            <button
                class="btn btn-sm btn-success"
                data-action="ready"
                data-id="${id}"
            >
                Mark ready
            </button>
        `;
    }

    if (order.orderStatus === "ready") {

        return `
            <button
                class="btn btn-sm btn-dark"
                data-action="served"
                data-id="${id}"
            >
                Mark served
            </button>
        `;
    }

    return "";
}

// ==========================================
// UPDATE ORDER STATUS
// ==========================================

$("ordersList").addEventListener("click", async event => {

    const button = event.target.closest("[data-action]");

    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.action;

    const changes = {
        updatedAt: serverTimestamp()
    };

    if (action === "verify") {

        if (!confirm(
            "Confirm that you checked the actual payment in the cafe's UPI/bank app?"
        )) return;

        changes.paymentStatus = "verified";
        changes.orderStatus = "accepted";

    } else if (action === "reject") {

        if (!confirm("Reject this order?")) return;

        changes.orderStatus = "rejected";

    } else {

        changes.orderStatus = action;

    }

    button.disabled = true;

    try {

        await updateDoc(
            doc(db, "orders", id),
            changes
        );

    } catch (error) {

        console.error("Order update error:", error);

        alert("Could not update order: " + error.message);

        button.disabled = false;
    }
});


document.querySelectorAll(".filter-bar button").forEach(button => {

    button.addEventListener("click", () => {

        // Get selected status
        filter = button.dataset.filter;

        // Remove active class from all buttons
        document.querySelectorAll(".filter-bar button").forEach(btn => {
            btn.classList.remove("active");
        });

        // Highlight clicked button
        button.classList.add("active");

        // Display filtered orders
        renderOrders();

    });

});

// SIDEBAR ACTIVE MENU
// ==========================================
// RESPONSIVE MOBILE SIDEBAR
// ==========================================

const sidebar = document.querySelector(".sidebar");
const mobileMenuBtn = $("mobileMenuBtn");
const sidebarOverlay = $("sidebarOverlay");

function openMobileSidebar() {
    sidebar.classList.add("open");
    sidebarOverlay.classList.add("show");
    document.body.classList.add("sidebar-open");

    mobileMenuBtn.setAttribute("aria-expanded", "true");
    mobileMenuBtn.setAttribute("aria-label", "Close navigation menu");
    mobileMenuBtn.textContent = "✕";
}

function closeMobileSidebar() {
    sidebar.classList.remove("open");
    sidebarOverlay.classList.remove("show");
    document.body.classList.remove("sidebar-open");

    mobileMenuBtn.setAttribute("aria-expanded", "false");
    mobileMenuBtn.setAttribute("aria-label", "Open navigation menu");
    mobileMenuBtn.textContent = "☰";
}
const sidebarCloseBtn = $("sidebarCloseBtn");

sidebarCloseBtn.addEventListener("click", closeMobileSidebar);

// Hamburger button
mobileMenuBtn.addEventListener("click", () => {

    if (sidebar.classList.contains("open")) {
        closeMobileSidebar();
    } else {
        openMobileSidebar();
    }

});

// Close when clicking outside
sidebarOverlay.addEventListener("click", closeMobileSidebar);

// Sidebar navigation
document.querySelectorAll(".nav-item").forEach(item => {

    item.addEventListener("click", function () {

        document.querySelectorAll(".nav-item").forEach(link => {
            link.classList.remove("active");
        });

        this.classList.add("active");

        // Close sidebar after selecting a section
        if (window.innerWidth <= 700) {
            closeMobileSidebar();
        }

    });

});

// Close using Escape key
document.addEventListener("keydown", event => {

    if (event.key === "Escape") {
        closeMobileSidebar();
    }

});

// Close sidebar if screen becomes desktop-sized
window.addEventListener("resize", () => {

    if (window.innerWidth > 700) {
        closeMobileSidebar();
    }

});

// ==========================================
// REVIEW MANAGEMENT SYSTEM
// ==========================================

// Listen to all customer reviews in real time
function listenReviews() {

    if (reviewsUnsubscribe) {
        reviewsUnsubscribe();
    }

    reviewsUnsubscribe = onSnapshot(
        collection(db, "reviews"),

        snapshot => {

            allReviews = snapshot.docs.map(reviewDoc => ({
                id: reviewDoc.id,
                ...reviewDoc.data()
            }));

            allReviews.sort((a, b) => {
                const dateA = a.createdAt?.toMillis?.() || 0;
                const dateB = b.createdAt?.toMillis?.() || 0;

                return dateB - dateA;
            });

            renderReviewStatistics();
            renderManagerReviews();

        },

        error => {

            console.error("Reviews loading error:", error);

            $("managerReviewsList").innerHTML = `
                <div class="empty-state">
                    Could not load reviews:
                    ${escapeHtml(error.message)}
                </div>
            `;
        }
    );
}


// Display review counts
function renderReviewStatistics() {

    $("pendingReviewsCount").textContent =
        allReviews.filter(review =>
            review.status === "pending"
        ).length;

    $("approvedReviewsCount").textContent =
        allReviews.filter(review =>
            review.status === "approved"
        ).length;

    $("rejectedReviewsCount").textContent =
        allReviews.filter(review =>
            review.status === "rejected"
        ).length;
}


// Display reviews
function renderManagerReviews() {

    const container = $("managerReviewsList");

    let shownReviews = allReviews;

    if (reviewFilter !== "all") {
        shownReviews = allReviews.filter(review =>
            review.status === reviewFilter
        );
    }

    if (!shownReviews.length) {

        container.innerHTML = `
            <div class="empty-state">
                No ${reviewFilter === "all" ? "" : reviewFilter}
                reviews found.
            </div>
        `;

        return;
    }

    container.innerHTML = shownReviews.map(review => {

        const date = review.createdAt?.toDate
            ? review.createdAt.toDate().toLocaleString("en-IN")
            : "Date unavailable";

        const rating = Math.max(
            0,
            Math.min(5, Number(review.rating) || 0)
        );

        return `
            <article class="manager-review-card">

                <div class="manager-review-top">

                    <div>
                        <strong>
                            ${escapeHtml(review.customerName || "Customer")}
                        </strong>

                        <div class="small muted mt-1">
                            Order: ${escapeHtml(review.orderId || review.id)}
                        </div>

                        <div class="small muted">
                            ${escapeHtml(date)}
                        </div>
                    </div>

                    <span class="review-status ${escapeHtml(review.status)}">
                        ${escapeHtml(review.status)}
                    </span>

                </div>

                <div class="manager-review-stars">
                    ${"★".repeat(rating)}${"☆".repeat(5 - rating)}
                </div>

                <p class="manager-review-text">
                    ${escapeHtml(review.reviewText || "")}
                </p>

                <div class="review-actions">

                    ${review.status !== "approved" ? `
                        <button
                            class="approve-review-btn"
                            data-review-action="approve"
                            data-review-id="${escapeHtml(review.id)}">
                            Approve
                        </button>
                    ` : ""}

                    ${review.status !== "rejected" ? `
                        <button
                            class="reject-review-btn"
                            data-review-action="reject"
                            data-review-id="${escapeHtml(review.id)}">
                            Reject
                        </button>
                    ` : ""}

                    <button
                        class="delete-review-btn"
                        data-review-action="delete"
                        data-review-id="${escapeHtml(review.id)}">
                        Delete
                    </button>

                </div>

            </article>
        `;

    }).join("");
}


// Review filter buttons
$("reviewFilterBar").addEventListener("click", event => {

    const button = event.target.closest("[data-review-filter]");

    if (!button) return;

    reviewFilter = button.dataset.reviewFilter;

    document.querySelectorAll(
        "#reviewFilterBar button"
    ).forEach(btn => {
        btn.classList.remove("active");
    });

    button.classList.add("active");

    renderManagerReviews();
});


// Approve, reject and delete reviews
$("managerReviewsList").addEventListener("click", async event => {

    const button = event.target.closest("[data-review-action]");

    if (!button) return;

    const reviewId = button.dataset.reviewId;
    const action = button.dataset.reviewAction;

    if (action === "delete") {

        if (!confirm("Are you sure you want to delete this review?")) {
            return;
        }

    }

    button.disabled = true;

    try {

        if (action === "approve") {

            await updateDoc(
                doc(db, "reviews", reviewId),
                {
                    status: "approved",
                    moderatedAt: serverTimestamp()
                }
            );

        } else if (action === "reject") {

            await updateDoc(
                doc(db, "reviews", reviewId),
                {
                    status: "rejected",
                    moderatedAt: serverTimestamp()
                }
            );

        } else if (action === "delete") {

            await deleteDoc(
                doc(db, "reviews", reviewId)
            );

        }

    } catch (error) {

        console.error("Review update error:", error);

        alert(
            "Could not update review: " + error.message
        );

        button.disabled = false;
    }
});

function listenMenu() {

    if (menuUnsubscribe) {
        menuUnsubscribe();
    }

    menuUnsubscribe = onSnapshot(

        collection(db, "menu"),

        snapshot => {

            allProducts = snapshot.docs.map(productDoc => ({
                id: productDoc.id,
                ...productDoc.data()
            }));

            console.log("Menu products loaded:", allProducts.length);

            renderMenuAdmin();

        },

        error => {

            console.error("Menu listener error:", error);

            $("menuAdminList").innerHTML = `
                <div class="empty-state">
                    Could not load menu products: ${escapeHtml(error.message)}
                </div>
            `;
        }
    );
}

// ==========================================
// DISPLAY MENU PRODUCTS
// ==========================================

function renderMenuAdmin() {

    const container = $("menuAdminList");

    if (!allProducts.length) {

        container.innerHTML = `
            <div class="menu-empty">
                <h3>No menu items yet</h3>
                <p>Add your first product using the form above.</p>
            </div>
        `;

        return;
    }

    container.innerHTML = allProducts.map(product => `
        <article class="premium-menu-card">

            <div class="premium-menu-image">

                <img
                    src="${escapeHtml(product.img || "")}"
                    alt="${escapeHtml(product.name)}"
                    onerror="this.style.display='none'"
                >

                <span class="menu-status ${
                    product.available ? "is-available" : "is-soldout"
                }">
                    ${product.available ? "Available" : "Sold Out"}
                </span>

            </div>

            <div class="premium-menu-content">

                <div class="menu-category">
                    ${escapeHtml(product.category || "Other")}
                </div>

                <h3>${escapeHtml(product.name)}</h3>

                <p class="menu-description">
                    ${escapeHtml(product.desc || "No description available.")}
                </p>

                <div class="menu-card-bottom">
                    <strong class="menu-price">
                        ${money(product.price)}
                    </strong>
                </div>

                <div class="premium-menu-actions">

                    <button
                        class="menu-edit-btn"
                        data-menu-action="edit"
                        data-id="${escapeHtml(product.id)}">
                        Edit
                    </button>

                    <button
                        class="menu-toggle-btn"
                        data-menu-action="toggle"
                        data-id="${escapeHtml(product.id)}">
                        ${product.available ? "Mark Sold Out" : "Make Available"}
                    </button>

                    <button
                        class="menu-delete-btn"
                        data-menu-action="delete"
                        data-id="${escapeHtml(product.id)}">
                        Delete
                    </button>

                </div>

            </div>

        </article>
    `).join("");
}
// ==========================================
// RESET MENU FORM
// ==========================================

function resetMenuForm() {

    $("menuForm").reset();

    $("productId").value = "";

    $("productAvailable").value = "true";

    $("saveProductBtn").textContent = "Add Product";

    $("cancelEditBtn").hidden = true;
}

// ==========================================
// ADD OR EDIT MENU PRODUCT
// ==========================================

$("menuForm").addEventListener("submit", async event => {

    event.preventDefault();

    const id = $("productId").value;

    const name = $("productName").value.trim();
    const category = $("productCategory").value;
    const price = Number($("productPrice").value);
    const img = $("productImage").value.trim();
    const desc = $("productDescription").value.trim();

    const available = $("productAvailable").value === "true";

    const message = $("menuMessage");
    const saveButton = $("saveProductBtn");

    message.textContent = "";

    if (
        !name ||
        !category ||
        !Number.isFinite(price) ||
        price <= 0 ||
        !img ||
        !desc
    ) {

        showMessage(
            message,
            "Please enter all product details correctly.",
            "error"
        );

        return;
    }

    const productData = {
        name,
        category,
        price,
        img,
        desc,
        available,
        updatedAt: serverTimestamp()
    };

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {

        if (id) {

            await updateDoc(
                doc(db, "menu", id),
                productData
            );

            showMessage(message, "Product updated successfully.");

        } else {

            await addDoc(
                collection(db, "menu"),
                {
                    ...productData,
                    createdAt: serverTimestamp()
                }
            );

            showMessage(message, "Product added successfully.");

        }

        resetMenuForm();

    } catch (error) {

        console.error("Menu save error:", error);

        showMessage(
            message,
            "Could not save product: " + error.message,
            "error"
        );

    } finally {

        saveButton.disabled = false;
        saveButton.textContent = "Add Product";

    }

});

// ==========================================
// MENU PRODUCT ACTIONS
// ==========================================

$("menuAdminList").addEventListener("click", async event => {

    const button = event.target.closest("[data-menu-action]");

    if (!button) return;

    const id = button.dataset.id;
    const action = button.dataset.menuAction;

    const product = allProducts.find(item => item.id === id);

    if (!product) return;

    try {

        if (action === "edit") {

            $("productId").value = product.id;
            $("productName").value = product.name || "";
            $("productCategory").value = product.category || "";
            $("productPrice").value = product.price ?? "";
            $("productImage").value = product.img || "";
            $("productDescription").value = product.desc || "";

            $("productAvailable").value =
                product.available === true ? "true" : "false";

            $("saveProductBtn").textContent = "Update Product";
            $("cancelEditBtn").hidden = false;

            $("menuForm").scrollIntoView({
                behavior: "smooth",
                block: "center"
            });

            return;
        }

        if (action === "toggle") {

            await updateDoc(
                doc(db, "menu", id),
                {
                    available: product.available !== true,
                    updatedAt: serverTimestamp()
                }
            );

            return;
        }

        if (action === "delete") {

            if (!confirm(
                `Are you sure you want to delete "${product.name}"?`
            )) return;

            await deleteDoc(doc(db, "menu", id));

            if ($("productId").value === id) {
                resetMenuForm();
            }
        }

    } catch (error) {

        console.error("Menu action error:", error);

        alert("Could not complete this action: " + error.message);
    }

});

// ==========================================
// CANCEL EDIT
// ==========================================

$("cancelEditBtn").addEventListener("click", () => {

    resetMenuForm();

    $("menuMessage").textContent = "";

});
