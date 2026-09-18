# 🧵 Thread ERP — Garment Warehouse Management System

A production-grade MERN stack ERP system for garment businesses with inventory management, order processing, and warehouse execution.

---

## 🏗️ Tech Stack
- **Backend**: Node.js + Express + MongoDB Atlas (Mongoose)
- **Frontend**: React 18 + Vite + Tailwind CSS
- **Auth**: JWT with role-based access control

---

## 👥 Roles & Credentials (Demo)
| Role     | Username   | Password    | Access |
|----------|------------|-------------|--------|
| Admin    | admin      | admin123    | Full system control |
| Manager  | manager1   | manager123  | Reports + monitoring |
| Salesman | salesman1  | sales123    | Order creation |
| Picker   | picker1    | pick123     | Warehouse picking |

---

## 📁 Project Structure
```
garment-erp/
├── backend/
│   ├── src/
│   │   ├── config/         # DB connection
│   │   ├── controllers/    # Route handlers
│   │   ├── middleware/     # Auth, error handler
│   │   ├── models/         # Mongoose schemas
│   │   ├── routes/         # Express routers
│   │   ├── scripts/        # DB seed
│   │   ├── services/       # Business logic
│   │   └── server.js       # Entry point
│   ├── .env.example
│   └── package.json
└── frontend/
    ├── src/
    │   ├── components/     # Reusable UI components
    │   ├── context/        # React context (Auth)
    │   ├── pages/          # Page components by role
    │   ├── services/       # Axios API calls
    │   └── utils/          # Helpers & formatters
    ├── index.html
    ├── tailwind.config.js
    └── package.json
```

---

## 🚀 Setup & Installation

### Prerequisites
- Node.js v18+
- MongoDB Atlas account (or local MongoDB)
- npm or yarn

### 1. Clone & Install
```bash
# Backend
cd backend
npm install

# Frontend
cd ../frontend
npm install
```

### 2. Configure Backend
```bash
cd backend
cp .env.example .env
# Edit .env with your MongoDB URI and JWT secret
```

**`.env` file:**
```env
PORT=5000
MONGODB_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/garment-erp
JWT_SECRET=your_32_char_secret_key_here
JWT_EXPIRES_IN=7d
NODE_ENV=development
FRONTEND_URL=http://localhost:5173
```

### 3. Seed Database
```bash
cd backend
npm run seed
```

### 4. Start Development Servers

**Terminal 1 — Backend:**
```bash
cd backend
npm run dev
# Runs on http://localhost:5000
```

**Terminal 2 — Frontend:**
```bash
cd frontend
npm run dev
# Runs on http://localhost:5173
```

### 5. Production Build
```bash
# Frontend
cd frontend && npm run build

# Backend
cd backend && npm start
```

---

## 📡 API Reference

| Method | Route | Description |
|--------|-------|-------------|
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/me` | Current user |
| GET | `/api/products` | List products |
| GET | `/api/products/search?q=` | Search products |
| POST | `/api/products` | Create product (admin) |
| GET | `/api/variants` | List variants/SKUs |
| PATCH | `/api/variants/:id/stock` | Adjust stock (admin) |
| GET | `/api/customers` | List customers |
| POST | `/api/orders` | Place order |
| GET | `/api/orders/picker-queue` | Picker order queue |
| POST | `/api/pick/:orderId` | Submit picks |
| GET | `/api/shortages/summary` | SKU shortage summary |
| GET | `/api/reports/dashboard` | Dashboard stats |
| GET | `/api/reports/day-end?date=` | Day-end report |
| GET | `/api/racks` | List racks |

---

## 🔑 Key Features

### Inventory
- ✅ SKU-level stock tracking (never product-level)
- ✅ Atomic stock reservation on order creation
- ✅ Available = Total − Reserved
- ✅ Low stock threshold alerts per SKU
- ✅ Unique barcode enforcement

### Orders
- ✅ Multi-SKU orders in one transaction
- ✅ Stock validated before reservation
- ✅ Order lifecycle: pending → picking → partial/completed
- ✅ Order cancellation with stock release

### Warehouse
- ✅ Picker queue sorted by oldest first
- ✅ Rack location shown on pick screen
- ✅ Partial pick support with automatic shortage creation
- ✅ Pick logs with timestamps per picker

### Reports
- ✅ Day-end report (orders, picks, shortages)
- ✅ Picker performance tracking
- ✅ Salesman performance tracking
- ✅ Inventory snapshot by product
- ✅ SKU-wise shortage summary

---

## 🗄️ Database Schema

9 Collections: `users`, `customers`, `products`, `variants`, `racks`, `orders`, `orderitems`, `picklogs`, `shortages`

All indexes defined for production performance:
- `variants.barcode` (unique)
- `products.style_code` (unique)
- `orders.status`, `orders.createdAt`
- `shortages.variant_id`, `shortages.resolved`
