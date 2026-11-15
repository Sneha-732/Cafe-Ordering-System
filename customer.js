
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";

import {
    getFirestore,
    collection,
    addDoc,
    serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

import { firebaseConfig, cafeSettings } from "./firebase-config.js";

// Firebase setup
const app = initializeApp(firebaseConfig);
const db = getFirestore(app);

// Helper functions
const $ = id => document.getElementById(id);

const money = n =>
    new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 0
    }).format(n);

// Cart variables
let cart = {};
let activeCategory = "All";
let pendingOrder = null;

// Cafe information
$("navCafeName").textContent = cafeSettings.cafeName.toUpperCase();
document.title = cafeSettings.cafeName + " | Cafe";
$("year").textContent = new Date().getFullYear();

// Toast notification
const toast = msg => {
    $("toastText").textContent = msg;
    bootstrap.Toast.getOrCreateInstance($("siteToast")).show();
};

// Menu products
const products = [
    {
        id: "c1",
        name: "Classic Cappuccino",
        category: "Coffee",
        price: 300,
        desc: "Rich espresso with silky steamed milk.",
        img: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=80"
    },
    {
        id: "c2",
        name: "Iced Caramel Latte",
        category: "Coffee",
        price: 190,
        desc: "Chilled espresso, milk and caramel.",
        img: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=80"
    },
    {
        id: "f1",
        name: "Grilled Club Sandwich",
        category: "Food",
        price: 220,
        desc: "Toasted bread, crisp vegetables and house sauce.",
        img: "https://images.unsplash.com/photo-1528735602780-2552fd46c7af?auto=format&fit=crop&w=900&q=80"
    },
    {
        id: "f2",
        name: "Classic Veg Burger",
        category: "Food",
        price: 180,
        desc: "Crispy patty, fresh lettuce and signature dressing.",
        img: "https://images.unsplash.com/photo-1568901346375-23c9450c58cd?auto=format&fit=crop&w=900&q=80"
    },
    {
        id: "f3",
        name: "Margherita Pizza",
        category: "Food",
        price: 280,
        desc: "Tomato, mozzarella, basil and a crisp base.",
        img: "https://images.unsplash.com/photo-1579751626657-72bc17010498?auto=format&fit=crop&w=900&q=80"
    },
    {
        id: "d1",
        name: "Chocolate Brownie",
        category: "Desserts",
        price: 130,
        desc: "Warm chocolate brownie, baked in-house.",
        img: "https://images.unsplash.com/photo-1606313564200-e75d5e30476c?auto=format&fit=crop&w=900&q=80"
    },
    {
        id: "d2",
        name: "New York Cheesecake",
        category: "Desserts",
        price: 210,
        desc: "Creamy cheesecake with a buttery crumb.",
        img: "https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=900&q=80"
    },
    {
        id: "b1",
        name: "Fresh Lime Soda",
        category: "Drinks",
        price: 100,
        desc: "Fresh lime, soda and a little sparkle.",
        img: "https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=900&q=80"
    }
];

// Display menu products
function renderMenu() {
    const list = products.filter(product =>
        activeCategory === "All" ||
        product.category === activeCategory
    );

    $("menuGrid").innerHTML = list.map(product => `
        <div class="col-sm-6 col-lg-3">
            <article class="food-card">
                <img
                    class="food-image"
                    src="${product.img}"
                    alt="${product.name}"
                    loading="lazy"
                >

                <div class="food-info">
                    <span class="food-category">${product.category}</span>

                    <h3 class="food-title">${product.name}</h3>

                    <p class="food-desc">${product.desc}</p>

                    <div class="d-flex justify-content-between align-items-center">
                        <span class="food-price">${money(product.price)}</span>

                      <button class="add-btn" data-add="${product.id}">
    ${cart[product.id] ? "Added ✓" : "Add +"}
</button>
                    </div>
                </div>
            </article>
        </div>
    `).join("");
}

// Display cart
function renderCart() {
    const entries = Object.entries(cart).filter(
        ([, quantity]) => quantity > 0
    );

    $("cartCount").textContent = entries.reduce(
        (sum, [, quantity]) => sum + quantity,
        0
    );

    $("cartItems").innerHTML = entries.length
        ? entries.map(([id, quantity]) => {
            const product = products.find(p => p.id === id);

            return `
                <div class="cart-line">
                    <div>
                        <strong>${product.name}</strong>

                        <div class="small muted">
                            ${money(product.price)} each
                        </div>

                        <div class="qty-control mt-2">
                            <button data-minus="${id}">−</button>
                            <span class="mx-2">${quantity}</span>
                            <button data-plus="${id}">+</button>
                        </div>
                    </div>

                    <strong>${money(product.price * quantity)}</strong>
                </div>
            `;
        }).join("")
        : `
            <div class="empty-state">
                Your cart is empty. Add something delicious from the menu.
            </div>
        `;

    const total = entries.reduce((sum, [id, quantity]) => {
        const product = products.find(p => p.id === id);
        return sum + product.price * quantity;
    }, 0);

    $("cartTotal").textContent = money(total);

    return total;
}

// Add products to cart
$("menuGrid").addEventListener("click", event => {
    const button = event.target.closest("[data-add]");

    if (!button) return;

    const id = button.dataset.add;

    cart[id] = (cart[id] || 0) + 1;

    renderCart();
    renderMenu();

    toast("Added to your order");
});
// Category filters
$("categoryTabs").addEventListener("click", event => {
    const button = event.target.closest("[data-category]");

    if (!button) return;

    activeCategory = button.dataset.category;

    document.querySelectorAll(".menu-tab").forEach(tab => {
        tab.classList.toggle("active", tab === button);
    });

    renderMenu();
});

// Open cart
$("cartOpen").onclick = () => {
    bootstrap.Offcanvas.getOrCreateInstance(
        $("cartPanel")
    ).show();
};

// Increase or decrease cart quantity
$("cartItems").addEventListener("click", event => {
    const id = event.target.dataset.plus ||
        event.target.dataset.minus;

    if (!id) return;

    cart[id] = Math.max(
        0,
        (cart[id] || 0) + (event.target.dataset.plus ? 1 : -1)
    );

    if (!cart[id]) {
        delete cart[id];
    }

    renderCart();
});

// Checkout
$("checkoutBtn").onclick = () => {
    if (!Object.keys(cart).length) {
        return toast("Please add items first.");
    }

    const table = Number($("tableNumber").value);

    if (!Number.isInteger(table) || table < 1 || table > 100) {
        return toast("Enter a valid table number.");
    }

    pendingOrder = {
        table,
        items: Object.entries(cart).map(([id, quantity]) => {
            const product = products.find(p => p.id === id);

            return {
                id: product.id,
                name: product.name,
                quantity,
                unitPrice: product.price,
                lineTotal: product.price * quantity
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

// Copy UPI ID
$("copyUpi").onclick = async () => {
    try {
        await navigator.clipboard.writeText(cafeSettings.upiId);
        toast("UPI ID copied");
    } catch {
        toast("Copy the UPI ID manually");
    }
};

// Place order with mandatory customer name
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
        const payload = {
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

        localStorage.setItem("cafeLastOrder", ref.id);

        $("orderFeedback").innerHTML = `
            <div class="alert alert-success mb-0">
                <strong>Order request sent.</strong><br>
                Your order reference: <code>${ref.id}</code><br>
                The cafe will verify payment and update your order.
                Keep this reference.
            </div>
        `;

        cart = {};
        renderCart();

        pendingOrder = null;

        btn.textContent = "Order request sent";

    } catch (error) {
        console.error(error);

        $("orderFeedback").innerHTML = `
            <div class="alert alert-danger">
                Could not send your order. Please try again.
            </div>
        `;

        btn.disabled = false;
        btn.textContent = "I have paid — place order";
    }
};

// Initial display
renderMenu();
renderCart();
