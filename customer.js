
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
    getFirestore,
    collection,
    addDoc,
    setDoc,
    serverTimestamp,
    doc,
    onSnapshot,
    query,
    where
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import {
    getAuth,
    onAuthStateChanged,
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    updateProfile
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";

import { firebaseConfig, cafeSettings } from "./firebase-config.js";

// ==========================================
// FIREBASE SETUP
// ==========================================

const app = initializeApp(firebaseConfig);
const db = getFirestore(app);
const auth = getAuth(app);

let currentCustomer = null;
let customerOrdersUnsubscribe = null;
let customerOrders = [];
let previousOrderStatuses = null;
let isRegisterMode = false;

// ==========================================
// HELPER FUNCTIONS
// ==========================================

const $ = id => document.getElementById(id);

const money = n =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0
    }).format(n);

const escapeHtml = value => String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
}[char]));

const statusLabel = status => ({
    awaiting_payment_verification: "Payment pending",
    accepted: "Accepted",
    preparing: "Preparing",
    ready: "Ready",
    served: "Served",
    rejected: "Rejected"
}[status] || String(status || "Status unavailable").replaceAll("_", " "));

const getReviewStars = rating => {
    const value = Math.max(0, Math.min(5, Number(rating) || 0));
    return "★".repeat(value) + "☆".repeat(5 - value);
};

// ==========================================
// CART VARIABLES
// ==========================================

let cart = {};
let activeCategory = "All";
let pendingOrder = null;

// ==========================================
// CUSTOMER ORDER HISTORY
// ==========================================

function stopCustomerOrdersListener() {
    if (customerOrdersUnsubscribe) {
        customerOrdersUnsubscribe();
        customerOrdersUnsubscribe = null;
    }

    customerOrders = [];
    previousOrderStatuses = null;
}

function subscribeToCustomerOrders(user) {
    stopCustomerOrdersListener();

    if (!user) {
        renderCustomerOrders();
        return;
    }

    const customerQuery = query(
        collection(db, "orders"),
        where("customerId", "==", user.uid)
    );

    customerOrdersUnsubscribe = onSnapshot(
        customerQuery,
        snapshot => {

            if (previousOrderStatuses !== null) {
                snapshot.docChanges().forEach(change => {
                    const order = change.doc.data();
                    const oldStatus = previousOrderStatuses.get(change.doc.id);

                    if (
                        change.type === "modified" &&
                        oldStatus !== "rejected" &&
                        order.orderStatus === "rejected"
                    ) {
                        showOrderRejectedPopup(order);
                    }
                });
            }

            previousOrderStatuses = new Map(
                snapshot.docs.map(orderDoc => [
                    orderDoc.id,
                    orderDoc.data().orderStatus
                ])
            );

            customerOrders = snapshot.docs
                .map(orderDoc => ({
                    id: orderDoc.id,
                    ...orderDoc.data()
                }))
                .filter(order => order.orderStatus !== "rejected");

            customerOrders.sort((a, b) => {
                const dateA = a.createdAt?.toMillis
                    ? a.createdAt.toMillis()
                    : Number(a.createdAtClient || 0);

                const dateB = b.createdAt?.toMillis
                    ? b.createdAt.toMillis()
                    : Number(b.createdAtClient || 0);

                return dateB - dateA;
            });

            renderCustomerOrders();
        },
        error => {
            console.error("Could not load customer orders:", error);

            const container = $("customerOrdersList");

            if (container) {
                container.innerHTML = `
                    <div class="alert alert-danger">
                        Could not load your orders. Please refresh and try again.
                    </div>
                `;
            }
        }
    );
}

function renderCustomerOrders() {
    const container = $("customerOrdersList");

    if (!container) return;

    if (!currentCustomer) {
        container.innerHTML = `
            <div class="empty-state text-center py-4">
                Please sign in to view your order history.
            </div>
        `;
        return;
    }

    if (!customerOrders.length) {
        container.innerHTML = `
            <div class="empty-state text-center py-4">
                No orders are linked to this account yet.
                Orders placed before customer account linking may not appear here.
            </div>
        `;
        return;
    }

    container.innerHTML = customerOrders.map(order => {
        const items = Array.isArray(order.items) ? order.items : [];

        return `
            <article class="customer-order-card">

                <div class="d-flex justify-content-between align-items-start gap-2 flex-wrap">
                    <div>
                        <strong>Order ${escapeHtml(order.id.slice(0, 8))}</strong>

                        <div class="small muted">
                            Reference: ${escapeHtml(order.id)}
                        </div>

                        <div class="small muted">
                            Table ${escapeHtml(order.tableNumber ?? "—")}
                        </div>
                    </div>

                    <span class="order-status-chip">
                        ${escapeHtml(statusLabel(order.orderStatus))}
                    </span>
                </div>

                <hr>

                <div class="small fw-semibold mb-2">Items ordered</div>

                ${items.map(item => `
                    <div class="d-flex justify-content-between gap-3 small mb-2">
                        <span>
                            ${escapeHtml(item.quantity)} × ${escapeHtml(item.name)}
                        </span>

                        <strong>${money(Number(item.lineTotal) || 0)}</strong>
                    </div>
                `).join("") || '<p class="small muted">No item details available.</p>'}

                <div class="d-flex justify-content-between border-top pt-3 mt-3">
                    <span class="fw-semibold">Total</span>
                    <strong>${money(Number(order.total) || 0)}</strong>
                </div>

                <div class="small muted mt-2">
                    Payment:
                    ${escapeHtml(order.paymentStatus === "verified"
                        ? "Verified"
                        : "Awaiting verification")}
                </div>

                ${order.orderStatus === "served" &&
                  order.paymentStatus === "verified" ? `
                    <button
                        type="button"
                        class="btn btn-outline-dark btn-sm mt-3"
                        data-review-order="${escapeHtml(order.id)}">
                        ★ Write a Review
                    </button>
                ` : ""}

            </article>
        `;
    }).join("");
}

// ==========================================
// CUSTOMER AUTHENTICATION
// ==========================================

function renderCustomerAuth() {
    const authPanel = $("customerAuthPanel");
    const ordersPanel = $("customerOrdersPanel");
    const signedInPanel = $("customerSignedInPanel");

    if (!authPanel || !ordersPanel || !signedInPanel) return;

    if (currentCustomer) {
        authPanel.hidden = true;
        signedInPanel.hidden = false;
        ordersPanel.hidden = false;

        $("customerSignedInEmail").textContent =
            currentCustomer.email || "Signed in";

        renderCustomerOrders();

    } else {
        authPanel.hidden = false;
        signedInPanel.hidden = true;
        ordersPanel.hidden = true;

        renderCustomerOrders();
    }
}

function setCustomerAuthMode(registerMode) {
    isRegisterMode = registerMode;

    $("customerAuthTitle").textContent = registerMode
        ? "Create your account"
        : "Sign in to your account";

    $("customerAuthSubmit").textContent = registerMode
        ? "Create account"
        : "Sign in";

    $("customerNameField").hidden = !registerMode;

    $("customerAuthSwitch").textContent = registerMode
        ? "Already have an account? Sign in"
        : "New here? Create an account";

    $("customerAuthError").textContent = "";
}

async function handleCustomerAuthSubmit(event) {
    event.preventDefault();

    const email = $("customerEmail").value.trim();
    const password = $("customerPassword").value;
    const name = $("customerRegisterName").value.trim();

    const submit = $("customerAuthSubmit");
    const errorBox = $("customerAuthError");

    errorBox.textContent = "";

    if (isRegisterMode && !name) {
        errorBox.textContent = "Please enter your name.";
        return;
    }

    submit.disabled = true;
    submit.textContent = "Please wait…";

    try {
        if (isRegisterMode) {
            const credential = await createUserWithEmailAndPassword(
                auth,
                email,
                password
            );

            await updateProfile(credential.user, {
                displayName: name.slice(0, 60)
            });

        } else {
            await signInWithEmailAndPassword(auth, email, password);
        }

    } catch (error) {
        console.error("Customer authentication error:", error);

        const messages = {
            "auth/email-already-in-use": "This email already has an account. Please sign in.",
            "auth/invalid-email": "Please enter a valid email address.",
            "auth/weak-password": "Please use a password with at least 6 characters.",
            "auth/invalid-credential": "Email or password is incorrect.",
            "auth/user-not-found": "No account found. Please create an account first.",
            "auth/wrong-password": "Email or password is incorrect."
        };

        errorBox.textContent =
            messages[error.code] || "Could not sign in. Please try again.";

    } finally {
        submit.disabled = false;
        submit.textContent = isRegisterMode
            ? "Create account"
            : "Sign in";
    }
}

// ==========================================
// CAFE INFORMATION
// ==========================================

$("navCafeName").textContent = cafeSettings.cafeName.toUpperCase();
document.title = cafeSettings.cafeName + " | Cafe";
$("year").textContent = new Date().getFullYear();

// ==========================================
// TOAST NOTIFICATION
// ==========================================

const toast = msg => {
    $("toastText").textContent = msg;
    bootstrap.Toast.getOrCreateInstance($("siteToast")).show();
};

// ==========================================
// ORDER REJECTION POPUP
// ==========================================

function showOrderRejectedPopup(order) {
    const items = Array.isArray(order.items) ? order.items : [];

    const itemNames = items.map(item =>
        `${item.quantity} × ${item.name}`
    );

    $("rejectedOrderItems").textContent =
        itemNames.length ? itemNames.join(", ") : "Order items";

    bootstrap.Modal.getOrCreateInstance(
        $("orderRejectedModal")
    ).show();
}

// ==========================================
// FIRESTORE MENU
// ==========================================

let products = [];
let menuUnsubscribe = null;

function subscribeToMenu() {
    if (menuUnsubscribe) {
        menuUnsubscribe();
    }

    $("menuGrid").innerHTML = `
        <div class="col-12 text-center py-4">
            Loading menu...
        </div>
    `;

    menuUnsubscribe = onSnapshot(
        collection(db, "menu"),

        snapshot => {
            products = snapshot.docs.map(productDoc => ({
                id: productDoc.id,
                ...productDoc.data()
            }));

            products = products.filter(
                product => product.available === true
            );

            Object.keys(cart).forEach(id => {
                if (!products.some(product => product.id === id)) {
                    delete cart[id];
                }
            });

            renderMenu();
            renderTopRatedProducts();
            renderCart();
        },

        error => {
            console.error("Menu loading error:", error);

            $("menuGrid").innerHTML = `
                <div class="col-12 text-center text-danger py-4">
                    Could not load menu. Please refresh the page.
                </div>
            `;

            $("topRatedGrid").innerHTML = `
                <div class="col-12">
                    <div class="top-rated-empty">
                        Could not load top rated products.
                    </div>
                </div>
            `;
        }
    );
}

// ==========================================
// DISPLAY MENU PRODUCTS
// ==========================================

function renderMenu() {
    const list = products.filter(product =>
        activeCategory === "All" ||
        product.category === activeCategory
    );

    if (!list.length) {
        $("menuGrid").innerHTML = `
            <div class="col-12 text-center py-4">
                No products available in this category.
            </div>
        `;
        return;
    }

    $("menuGrid").innerHTML = list.map(product => `
        <div class="col-sm-6 col-lg-3">
            <article class="food-card">

                <img
                    class="food-image"
                    src="${escapeHtml(product.img || "")}"
                    alt="${escapeHtml(product.name)}"
                    loading="lazy"
                >

                <div class="food-info">
                    <span class="food-category">
                        ${escapeHtml(product.category)}
                    </span>

                    <h3 class="food-title">
                        ${escapeHtml(product.name)}
                    </h3>

                    <p class="food-desc">
                        ${escapeHtml(product.desc || "")}
                    </p>

                    <div class="d-flex justify-content-between align-items-center">
                        <span class="food-price">
                            ${money(Number(product.price) || 0)}
                        </span>

                        <button
                            class="add-btn"
                            data-add="${escapeHtml(product.id)}">
                            ${cart[product.id] ? "Added ✓" : "Add +"}
                        </button>
                    </div>
                </div>
            </article>
        </div>
    `).join("");
}

// ==========================================
// TOP RATED PRODUCTS
// ==========================================

let approvedProductReviews = [];
let publicReviewsUnsubscribe = null;

function renderTopRatedProducts() {
    const container = $("topRatedGrid");

    if (!container) return;

    if (!products.length) {
        container.innerHTML = `
            <div class="col-12">
                <div class="top-rated-empty">
                    No products are currently available.
                </div>
            </div>
        `;
        return;
    }

    const productRatings = products.map(product => {
        const reviews = approvedProductReviews.filter(review =>
            review.productId === product.id
        );

        const average = reviews.length
            ? reviews.reduce(
                (sum, review) => sum + Number(review.rating || 0),
                0
            ) / reviews.length
            : 0;

        return {
            product,
            reviews,
            average
        };
    });

    const topRated = productRatings
        .filter(item =>
            item.reviews.length > 0 &&
            item.average >= 4
        )
        .sort((a, b) =>
            b.average - a.average ||
            b.reviews.length - a.reviews.length
        );

    if (!topRated.length) {
        container.innerHTML = `
            <div class="col-12">
                <div class="top-rated-empty">
                    Top rated products will appear here once customers submit reviews
                    and the manager approves them.
                </div>
            </div>
        `;
        return;
    }

    container.innerHTML = topRated.map(({ product, reviews, average }) => {
        const comments = [...reviews]
            .sort((a, b) => {
                const dateA = a.createdAt?.toMillis?.() || 0;
                const dateB = b.createdAt?.toMillis?.() || 0;
                return dateB - dateA;
            })
            .filter(review => String(review.reviewText || "").trim())
            .slice(0, 2);

        return `
            <div class="col-sm-6 col-lg-4">
                <article class="top-rated-card">

                    <img
                        class="top-rated-image"
                        src="${escapeHtml(product.img || "")}"
                        alt="${escapeHtml(product.name)}"
                        loading="lazy"
                    >

                    <div class="top-rated-content">

                        <span class="top-rated-category">
                            ${escapeHtml(product.category || "")}
                        </span>

                        <h4 class="top-rated-name">
                            ${escapeHtml(product.name)}
                        </h4>

                        <div class="top-rated-rating">
                            ${getReviewStars(Math.round(average))}
                            <strong>${average.toFixed(1)} / 5</strong>
                        </div>

                        <div class="top-rated-count">
                            Based on ${reviews.length}
                            ${reviews.length === 1 ? "review" : "reviews"}
                        </div>

                        ${comments.length ? `
                            <div class="top-rated-comments">
                                ${comments.map(review => `
                                    <p class="top-rated-comment">
                                        “${escapeHtml(review.reviewText)}”
                                        <br>
                                        <strong>— ${escapeHtml(review.customerName || "Customer")}</strong>
                                    </p>
                                `).join("")}
                            </div>
                        ` : ""}

                    </div>
                </article>
            </div>
        `;
    }).join("");
}

// ==========================================
// DISPLAY CART
// ==========================================

function renderCart() {
    const entries = Object.entries(cart).filter(
        ([, quantity]) => quantity > 0
    );

    $("cartCount").textContent = entries.reduce(
        (sum, [, quantity]) => sum + quantity,
        0
    );

    let total = 0;

    $("cartItems").innerHTML = entries.length
        ? entries.map(([id, quantity]) => {

            const product = products.find(p => p.id === id);

            if (!product) {
                return `
                    <div class="cart-line">
                        <div>
                            <strong>Product unavailable</strong>
                            <div class="small text-danger">
                                This item is no longer available.
                            </div>
                        </div>

                        <button data-minus="${escapeHtml(id)}">
                            Remove
                        </button>
                    </div>
                `;
            }

            const itemTotal = Number(product.price) * quantity;
            total += itemTotal;

            return `
                <div class="cart-line">
                    <div>
                        <strong>${escapeHtml(product.name)}</strong>

                        <div class="small muted">
                            ${money(product.price)} each
                        </div>

                        <div class="qty-control mt-2">
                            <button data-minus="${escapeHtml(id)}">−</button>
                            <span class="mx-2">${quantity}</span>
                            <button data-plus="${escapeHtml(id)}">+</button>
                        </div>
                    </div>

                    <strong>${money(itemTotal)}</strong>
                </div>
            `;
        }).join("")

        : `
            <div class="empty-state">
                Your cart is empty. Add something delicious from the menu.
            </div>
        `;

    $("cartTotal").textContent = money(total);

    return total;
}

// ==========================================
// ADD PRODUCTS TO CART
// ==========================================

$("menuGrid").addEventListener("click", event => {
    const button = event.target.closest("[data-add]");

    if (!button) return;

    const id = button.dataset.add;
    const product = products.find(p => p.id === id);

    if (!product || product.available !== true) {
        return toast("This product is currently unavailable.");
    }

    cart[id] = (cart[id] || 0) + 1;

    renderCart();
    renderMenu();

    toast("Added to your order");
});

// ==========================================
// CATEGORY FILTERS
// ==========================================

$("categoryTabs").addEventListener("click", event => {
    const button = event.target.closest("[data-category]");

    if (!button) return;

    activeCategory = button.dataset.category;

    document.querySelectorAll(".menu-tab").forEach(tab => {
        tab.classList.toggle("active", tab === button);
    });

    renderMenu();
});

// ==========================================
// CUSTOMER ORDER HISTORY MODAL
// ==========================================

$("customerOrdersOpen").onclick = () => {
    renderCustomerAuth();

    bootstrap.Modal.getOrCreateInstance(
        $("customerOrdersModal")
    ).show();
};

$("customerAuthForm").addEventListener(
    "submit",
    handleCustomerAuthSubmit
);

$("customerAuthSwitch").onclick = () => {
    setCustomerAuthMode(!isRegisterMode);
};

$("customerSignOut").onclick = async () => {
    await signOut(auth);
    toast("You have been signed out.");
};

setCustomerAuthMode(false);

// ==========================================
// AUTH STATE
// ==========================================

onAuthStateChanged(auth, user => {
    currentCustomer = user;

    subscribeToCustomerOrders(user);

    renderCustomerAuth();
});

// ==========================================
// OPEN CART
// ==========================================

$("cartOpen").onclick = () => {
    bootstrap.Offcanvas.getOrCreateInstance(
        $("cartPanel")
    ).show();
};

// ==========================================
// INCREASE OR DECREASE CART QUANTITY
// ==========================================

$("cartItems").addEventListener("click", event => {
    const id = event.target.dataset.plus ||
        event.target.dataset.minus;

    if (!id) return;

    cart[id] = Math.max(
        0,
        (cart[id] || 0) +
        (event.target.dataset.plus ? 1 : -1)
    );

    if (!cart[id]) {
        delete cart[id];
    }

    renderCart();
    renderMenu();
});

// ==========================================
// CHECKOUT
// ==========================================

$("checkoutBtn").onclick = () => {

    if (!auth.currentUser) {
        renderCustomerAuth();

        bootstrap.Modal.getOrCreateInstance(
            $("customerOrdersModal")
        ).show();

        toast("Please sign in or create an account before placing an order.");
        return;
    }

    const cartEntries = Object.entries(cart).filter(
        ([, quantity]) => quantity > 0
    );

    if (!cartEntries.length) {
        return toast("Please add items first.");
    }

    const unavailableItem = cartEntries.some(([id]) =>
        !products.some(product =>
            product.id === id && product.available === true
        )
    );

    if (unavailableItem) {
        return toast(
            "Some cart items are no longer available. Please remove them."
        );
    }

    const table = Number($("tableNumber").value);

    if (!Number.isInteger(table) || table < 1 || table > 100) {
        return toast("Enter a valid table number.");
    }

    pendingOrder = {
        table,

        items: cartEntries.map(([id, quantity]) => {
            const product = products.find(p => p.id === id);

            return {
                id: product.id,
                name: product.name,
                quantity,
                unitPrice: Number(product.price),
                lineTotal: Number(product.price) * quantity
            };
        }),

        total: renderCart()
    };

    $("payAmount").textContent = money(pendingOrder.total);
    $("upiId").textContent = cafeSettings.upiId;

    bootstrap.Offcanvas.getOrCreateInstance(
        $("cartPanel")
    ).hide();

    bootstrap.Modal.getOrCreateInstance(
        $("paymentModal")
    ).show();
};

// ==========================================
// COPY UPI ID
// ==========================================

$("copyUpi").onclick = async () => {
    try {
        await navigator.clipboard.writeText(cafeSettings.upiId);
        toast("UPI ID copied");
    } catch {
        toast("Copy the UPI ID manually");
    }
};

// ==========================================
// PLACE ORDER
// ==========================================

$("placeOrderBtn").onclick = async () => {

    if (!pendingOrder) return;

    const customerName = $("customerName").value.trim();

    if (!customerName) {
        $("orderFeedback").innerHTML = `
            <div class="alert alert-warning">
                Please enter your name before placing your order.
            </div>
        `;

        $("customerName").focus();
        return;
    }

    const btn = $("placeOrderBtn");

    btn.disabled = true;
    btn.textContent = "Sending order…";

    $("orderFeedback").textContent = "";

    try {
        const user = auth.currentUser;

        if (!user) {
            throw new Error(
                "Please sign in again before placing your order."
            );
        }

        const unavailableItem = pendingOrder.items.some(item =>
            !products.some(product =>
                product.id === item.id &&
                product.available === true
            )
        );

        if (unavailableItem) {
            throw new Error(
                "Some products are no longer available. Please check your cart."
            );
        }

        const payload = {
            customerId: user.uid,
            tableNumber: pendingOrder.table,
            customerName: customerName.slice(0, 60),
            items: pendingOrder.items,
            total: pendingOrder.total,
            currency: "INR",
            paymentStatus: "verification_requested",
            orderStatus: "awaiting_payment_verification",
            createdAt: serverTimestamp(),
            createdAtClient: Date.now()
        };

        const ref = await addDoc(
            collection(db, "orders"),
            payload
        );

        $("orderFeedback").innerHTML = `
            <div class="alert alert-success mb-0">
                <strong>Order request sent.</strong><br>
                Your order reference:
                <code>${escapeHtml(ref.id)}</code><br>
                The cafe will verify payment and update your order.
                Keep this reference.
            </div>
        `;

        cart = {};
        renderCart();
        renderMenu();

        pendingOrder = null;

        btn.textContent = "Order request sent";

    } catch (error) {
        console.error(error);

        $("orderFeedback").innerHTML = `
            <div class="alert alert-danger">
                ${escapeHtml(error.message || "Could not send your order. Please try again.")}
            </div>
        `;

        btn.disabled = false;
        btn.textContent = "I have paid — place order";
    }
};

// ==========================================
// CUSTOMER REVIEW SYSTEM
// ==========================================

let selectedReviewOrderId = null;

const reviewModal = $("customerReviewModal");

// Open review form from eligible customer orders
$("customerOrdersList").addEventListener("click", event => {
    const button = event.target.closest("[data-review-order]");

    if (!button) return;

    selectedReviewOrderId = button.dataset.reviewOrder;

    const order = customerOrders.find(
        item => item.id === selectedReviewOrderId
    );

    if (!order) return;

    const productSelect = $("reviewProductSelect");
    const orderItems = Array.isArray(order.items) ? order.items : [];

    productSelect.innerHTML = `
        <option value="">Select a product</option>
        ${orderItems.map(item => `
            <option
                value="${escapeHtml(item.id)}"
                data-product-name="${escapeHtml(item.name)}">
                ${escapeHtml(item.name)}
            </option>
        `).join("")}
    `;

    $("customerReviewForm").reset();
    $("reviewFeedback").textContent = "";
    $("reviewFeedback").className = "small mt-3";

    bootstrap.Modal.getOrCreateInstance(reviewModal).show();
});

// Submit product-specific customer review
$("customerReviewForm").addEventListener("submit", async event => {
    event.preventDefault();

    const user = auth.currentUser;

    if (!user) {
        $("reviewFeedback").textContent =
            "Please sign in before submitting a review.";
        return;
    }

    const order = customerOrders.find(
        item => item.id === selectedReviewOrderId
    );

    if (
        !order ||
        order.orderStatus !== "served" ||
        order.paymentStatus !== "verified"
    ) {
        $("reviewFeedback").textContent =
            "Only served and verified orders can be reviewed.";
        return;
    }

    const productId = $("reviewProductSelect").value;

    const selectedOption =
        $("reviewProductSelect").selectedOptions[0];

    const productName =
        selectedOption?.dataset.productName || "";

    const orderedProduct = (order.items || []).find(item =>
        item.id === productId
    );

    if (!productId || !orderedProduct) {
        $("reviewFeedback").textContent =
            "Please select a product from your order.";
        return;
    }

    const rating = Number(
        document.querySelector(
            'input[name="reviewRating"]:checked'
        )?.value
    );

    const reviewText = $("reviewText").value.trim();

    if (!rating || rating < 1 || rating > 5) {
        $("reviewFeedback").textContent =
            "Please select a star rating.";
        return;
    }

    if (reviewText.length < 3 || reviewText.length > 1000) {
        $("reviewFeedback").textContent =
            "Your review must contain 3 to 1000 characters.";
        return;
    }

    const button = $("submitReviewBtn");

    button.disabled = true;
    button.textContent = "Submitting...";

    try {
        // One review per product per order.
        // The deterministic document ID prevents duplicate submissions.
        const reviewId = `${selectedReviewOrderId}_${productId}`;

        await setDoc(
            doc(db, "reviews", reviewId),
            {
                customerId: user.uid,
                customerName: order.customerName,
                productId: productId,
                productName: productName,
                rating: rating,
                reviewText: reviewText,
                orderId: selectedReviewOrderId,
                status: "pending",
                createdAt: serverTimestamp()
            }
        );

        $("reviewFeedback").textContent =
            "Thank you! Your review has been submitted for approval.";

        $("reviewFeedback").className =
            "small mt-3 text-success";

        $("customerReviewForm").reset();

        setTimeout(() => {
            bootstrap.Modal.getOrCreateInstance(reviewModal).hide();
            toast("Thank you! Your review is waiting for approval.");
        }, 1200);

    } catch (error) {
        console.error("Review submission error:", error);

        $("reviewFeedback").textContent =
            error.code === "permission-denied"
                ? "A review may already exist for this product in this order, or the order is not eligible."
                : "Could not submit your review. Please try again.";

        $("reviewFeedback").className =
            "small mt-3 text-danger";

    } finally {
        button.disabled = false;
        button.textContent = "Submit Review";
    }
});

// ==========================================
// DISPLAY APPROVED REVIEWS
// ==========================================

function subscribeToPublicReviews() {

    if (publicReviewsUnsubscribe) {
        publicReviewsUnsubscribe();
    }

    const approvedReviewsQuery = query(
        collection(db, "reviews"),
        where("status", "==", "approved")
    );

    publicReviewsUnsubscribe = onSnapshot(
        approvedReviewsQuery,

        snapshot => {
            const reviews = snapshot.docs.map(reviewDoc => ({
                id: reviewDoc.id,
                ...reviewDoc.data()
            }));

            reviews.sort((a, b) => {
                const dateA = a.createdAt?.toMillis?.() || 0;
                const dateB = b.createdAt?.toMillis?.() || 0;
                return dateB - dateA;
            });

            // Only product-linked approved reviews are used for product ratings.
            approvedProductReviews = reviews.filter(review =>
                typeof review.productId === "string" &&
                review.productId.trim() !== ""
            );

            renderTopRatedProducts();
            renderPublicReviews(reviews);
        },

        error => {
            console.error("Review loading error:", error);

            $("publicReviewsGrid").innerHTML = `
                <div class="col-12 text-center text-danger">
                    Could not load reviews.
                </div>
            `;

            $("topRatedGrid").innerHTML = `
                <div class="col-12">
                    <div class="top-rated-empty">
                        Could not load top rated products.
                    </div>
                </div>
            `;
        }
    );
}

function renderPublicReviews(reviews) {
    const container = $("publicReviewsGrid");

    if (!reviews.length) {
        $("averageRating").textContent = "— / 5";
        $("totalReviews").textContent = "No reviews yet";

        container.innerHTML = `
            <div class="col-12">
                <div class="empty-state">
                    No approved reviews yet. Be the first to share your experience!
                </div>
            </div>
        `;

        return;
    }

    const average = reviews.reduce(
        (sum, review) => sum + Number(review.rating || 0),
        0
    ) / reviews.length;

    $("averageRating").textContent =
        average.toFixed(1) + " / 5";

    $("totalReviews").textContent =
        reviews.length + (reviews.length === 1 ? " review" : " reviews");

    container.innerHTML = reviews.map(review => {
        const date = review.createdAt?.toDate
            ? review.createdAt.toDate().toLocaleDateString("en-IN")
            : "";

        return `
            <div class="col-md-6 col-lg-4">
                <article class="public-review-card">

                    ${review.productName ? `
                        <div class="small fw-semibold mb-2">
                            ${escapeHtml(review.productName)}
                        </div>
                    ` : ""}

                    <div class="public-review-stars">
                        ${getReviewStars(Number(review.rating) || 0)}
                    </div>

                    <p class="public-review-text">
                        "${escapeHtml(review.reviewText)}"
                    </p>

                    <div class="public-review-name">
                        ${escapeHtml(review.customerName)}
                    </div>

                    <div class="small muted">
                        ${escapeHtml(date)}
                    </div>

                </article>
            </div>
        `;
    }).join("");
}

// ==========================================
// INITIAL DISPLAY
// ==========================================

subscribeToMenu();
subscribeToPublicReviews();
renderCart();
renderCustomerAuth();
