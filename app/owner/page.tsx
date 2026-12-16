"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Lock,
  Package,
  ImagePlus,
  Users,
  Boxes,
  TrendingUp,
  Truck,
  ExternalLink,
  AlertTriangle,
  Plus,
} from "lucide-react";

interface OrderRecord {
  id: string;
  customer_name: string;
  customer_phone: string;
  items: Array<{ id: string; name: string; price: number; qty: number; weight_grams?: number }>;
  total_weight_grams: number;
  subtotal: number;
  discount_amount: number;
  delivery_fee: number;
  final_amount: number;
  drop_slot: string;
  drop_location: string;
  tracking_url: string | null;
  courier_paid: boolean;
  courier_payout: number;
  batch_group_id: string | null;
  batch_savings_refunded: number;
  status: string;
  rating: number | null;
  review_text: string | null;
  created_at: string;
}

interface CustomerRow {
  id: string;
  name: string;
  phone: string;
  whatsapp_opt_in: boolean;
  wallet_balance: number;
  total_orders: number;
  valid_reviews: number;
}

interface MenuRow {
  id: string;
  name: string;
  category: string;
  description: string;
  price: number;
  weight_grams: number;
  packaging_grams: number;
  is_veg: boolean;
  is_available: boolean;
  image_url: string | null;
}

interface InventoryRow {
  id: string;
  category: "INGREDIENT" | "PACKAGING" | "EXTERNAL";
  name: string;
  unit: string;
  current_stock: number;
  max_capacity: number;
  reorder_threshold: number;
  cost_per_unit: number;
  seller_name: string | null;
  seller_phone: string | null;
  last_ordered_at: string | null;
  expected_arrival_at: string | null;
}

interface WastageRow {
  id: string;
  item_name: string;
  quantity_lost: number;
  loss_amount: number;
  reason: string | null;
  created_at: string;
}

export default function OwnerDashboard() {
  const [authed, setAuthed] = useState(false);
  const [pin, setPin] = useState("");
  const [pinError, setPinError] = useState("");
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<"orders" | "menu" | "customers" | "inventory" | "stats">("orders");

  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [menu, setMenu] = useState<MenuRow[]>([]);
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [wastage, setWastage] = useState<WastageRow[]>([]);

  const [selectedOrderIds, setSelectedOrderIds] = useState<string[]>([]);
  const [riderCost, setRiderCost] = useState("45");
  const [trackingLink, setTrackingLink] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");

  const [editingItem, setEditingItem] = useState<Partial<MenuRow>>({
    name: "",
    description: "",
    price: 55,
    weight_grams: 33,
    packaging_grams: 22,
    is_available: true,
    image_url: "/images/milk-chocolate.jpg",
  });

  const [invForm, setInvForm] = useState({
    id: "",
    category: "INGREDIENT" as "INGREDIENT" | "PACKAGING" | "EXTERNAL",
    name: "",
    unit: "g",
    current_stock: "1000",
    max_capacity: "3000",
    reorder_threshold: "300",
    cost_per_unit: "0.25",
    seller_name: "",
    seller_phone: "",
    expected_arrival_at: "",
  });
  const [wasteItemId, setWasteItemId] = useState("");
  const [wasteQty, setWasteQty] = useState("");
  const [wasteLoss, setWasteLoss] = useState("");
  const [wasteReason, setWasteReason] = useState("");

  const refreshData = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/owner", { cache: "no-store" });
      if (res.status === 401) {
        setAuthed(false);
      } else if (res.ok) {
        const data = await res.json();
        setAuthed(true);
        setOrders(data.orders || []);
        setCustomers(data.customers || []);
        setMenu(data.menu || []);
        setInventory(data.inventory || []);
        setWastage(data.wastage || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setPinError("");
    const res = await fetch("/api/owner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "login", pin }),
    });
    if (res.ok) {
      setPin("");
      refreshData();
    } else {
      const d = await res.json();
      setPinError(d.error || "Incorrect PIN");
    }
  };

  const toggleOrderSelect = (id: string) => {
    setSelectedOrderIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBatchSplit = async () => {
    const res = await fetch("/api/owner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "batch_split_delivery",
        order_ids: selectedOrderIds,
        rider_cost: Number(riderCost),
        tracking_url: trackingLink,
      }),
    });
    if (res.ok) {
      setSelectedOrderIds([]);
      setTrackingLink("");
      refreshData();
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: string) => {
    await fetch("/api/owner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "update_order", order_id: orderId, status }),
    });
    refreshData();
  };

  const handleManualImageUpload = (file?: File) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const maxDim = 640;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL("image/jpeg", 0.78);
        setEditingItem((prev) => ({ ...prev, image_url: compressed }));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };

  const handleSaveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/owner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_menu_item",
        ...editingItem,
      }),
    });
    if (res.ok) {
      setEditingItem({
        name: "",
        description: "",
        price: 55,
        weight_grams: 33,
        packaging_grams: 22,
        is_available: true,
        image_url: "/images/milk-chocolate.jpg",
      });
      refreshData();
    }
  };

  const handleSaveInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch("/api/owner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save_inventory",
        ...invForm,
        last_ordered_at: new Date().toISOString(),
      }),
    });
    if (res.ok) {
      setInvForm({
        id: "",
        category: "INGREDIENT",
        name: "",
        unit: "g",
        current_stock: "1000",
        max_capacity: "3000",
        reorder_threshold: "300",
        cost_per_unit: "0.25",
        seller_name: "",
        seller_phone: "",
        expected_arrival_at: "",
      });
      refreshData();
    }
  };

  const handleLogWastage = async (e: React.FormEvent) => {
    e.preventDefault();
    const invObj = inventory.find((i) => i.id === wasteItemId);
    const res = await fetch("/api/owner", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "log_wastage",
        inventory_item_id: wasteItemId || null,
        item_name: invObj ? invObj.name : "Waffle Pop Batch",
        quantity_lost: Number(wasteQty || 0),
        loss_amount: Number(wasteLoss || 0),
        reason: wasteReason,
      }),
    });
    if (res.ok) {
      setWasteQty("");
      setWasteLoss("");
      setWasteReason("");
      refreshData();
    }
  };

  const analytics = useMemo(() => {
    const grossRevenue = orders.reduce((s, o) => s + Number(o.final_amount || 0), 0);
    const totalCourierPaid = orders.reduce((s, o) => s + Number(o.courier_payout || 0), 0);
    const totalWastageLoss = wastage.reduce((s, w) => s + Number(w.loss_amount || 0), 0);
    const estimatedMakingCost = orders.reduce((s, o) => {
      const popCount = Array.isArray(o.items)
        ? o.items.reduce((q, it) => q + Number(it.qty || 0), 0)
        : 1;
      return s + popCount * 24.5;
    }, 0);
    const netProfit = grossRevenue - estimatedMakingCost - totalCourierPaid - totalWastageLoss;

    const counts: Record<string, { name: string; qty: number }> = {};
    for (const o of orders) {
      if (Array.isArray(o.items)) {
        for (const it of o.items) {
          if (!counts[it.name]) counts[it.name] = { name: it.name, qty: 0 };
          counts[it.name].qty += Number(it.qty || 0);
        }
      }
    }
    const sortedItems = Object.values(counts).sort((a, b) => b.qty - a.qty);
    const topItem = sortedItems[0] || null;
    const lowestItem = sortedItems.length > 1 ? sortedItems[sortedItems.length - 1] : null;

    const totalPopsSold = Object.values(counts).reduce((a, b) => a + b.qty, 0);
    const avgPops =
      totalPopsSold > 0 ? Math.max(8, Math.round(totalPopsSold / Math.max(1, orders.length))) : 15;
    const forecastedNextPops = Math.round(avgPops * 1.15);
    const forecastedPremixGrams = forecastedNextPops * 17.5;

    const lowRatingsOrIssues = orders.filter(
      (o) =>
        (o.rating !== null && o.rating < 4) ||
        (o.review_text && /soggy|cold|late|melt|hard|bad/i.test(o.review_text))
    );

    const loyalCustomers = [...customers]
      .sort((a, b) => b.total_orders + b.valid_reviews - (a.total_orders + a.valid_reviews))
      .slice(0, 5);

    return {
      grossRevenue,
      estimatedMakingCost,
      totalCourierPaid,
      totalWastageLoss,
      netProfit,
      topItem,
      lowestItem,
      forecastedNextPops,
      forecastedPremixGrams,
      lowRatingsOrIssues,
      loyalCustomers,
    };
  }, [orders, wastage, customers]);

  if (!authed) {
    return (
      <div className="min-h-screen bg-[#2A150E] flex items-center justify-center p-4">
        <form
          onSubmit={handleLogin}
          className="bg-white rounded-3xl max-w-sm w-full p-6 space-y-4 shadow-2xl"
        >
          <div className="flex items-center gap-2.5 text-[#2A150E]">
            <Lock className="w-5 h-5 text-amber-600" />
            <h1 className="font-extrabold text-lg">NK Waffles Owner Login</h1>
          </div>
          <p className="text-xs text-stone-500">
            Enter your private Owner PIN to manage orders, batch deliveries, photos &amp; BOM stock.
          </p>
          <input
            type="password"
            required
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Enter Owner PIN"
            className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm"
          />
          {pinError && <p className="text-xs text-red-600 font-semibold">{pinError}</p>}
          <button
            type="submit"
            className="w-full bg-[#2A150E] hover:bg-[#3B1F14] text-amber-300 font-extrabold py-2.5 rounded-xl text-sm cursor-pointer"
          >
            Unlock Dashboard
          </button>
          <div className="text-center">
            <Link href="/" className="text-xs text-stone-500 underline">
              ← Back to Storefront
            </Link>
          </div>
        </form>
      </div>
    );
  }

  const upiId = process.env.NEXT_PUBLIC_OWNER_UPI_ID || "yourupi@okaxis";
  const filteredCustomers = customers.filter(
    (c) =>
      c.name.toLowerCase().includes(customerSearch.toLowerCase()) ||
      c.phone.includes(customerSearch)
  );

  return (
    <div className="min-h-screen bg-[#FAF5F0] text-[#2A150E]">
      <header className="bg-[#2A150E] text-white px-4 py-3.5 sticky top-0 z-30 border-b border-amber-400/30">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-extrabold text-lg text-amber-300">NK Waffles • Owner Command</h1>
            <p className="text-xs text-stone-300">
              {loading ? "Syncing Supabase..." : `${orders.length} Orders • ${customers.length} Customers`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={refreshData}
              className="bg-amber-400 text-[#2A150E] font-bold text-xs px-3 py-1.5 rounded-xl cursor-pointer"
            >
              Refresh
            </button>
            <Link
              href="/"
              className="text-xs text-amber-200 border border-amber-400/40 px-3 py-1.5 rounded-xl"
            >
              View Storefront
            </Link>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-5 space-y-5">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {[
            { id: "orders", label: "Orders & Batch Split", icon: Package },
            { id: "menu", label: "Waffle Pops & Photos", icon: ImagePlus },
            { id: "customers", label: "Customers & WhatsApp", icon: Users },
            { id: "inventory", label: "BOM Stock & Profit", icon: Boxes },
            { id: "stats", label: "Stats & Forecasts", icon: TrendingUp },
          ].map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id as typeof tab)}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-2xl text-xs font-extrabold shrink-0 cursor-pointer transition ${
                  active
                    ? "bg-[#2A150E] text-amber-300 shadow"
                    : "bg-white text-stone-700 border border-stone-200 hover:border-amber-400"
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
              </button>
            );
          })}
        </div>

        {tab === "orders" && (
          <div className="space-y-4">
            <div className="bg-white rounded-3xl border border-stone-200 p-4 flex flex-col md:flex-row md:items-end justify-between gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1">
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Total Rider Cost for Selected Batch (₹)
                  </label>
                  <input
                    type="number"
                    value={riderCost}
                    onChange={(e) => setRiderCost(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-stone-700 mb-1">
                    Porter / Uber Parcel Tracking Link
                  </label>
                  <input
                    type="url"
                    value={trackingLink}
                    onChange={(e) => setTrackingLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <a
                  href={`upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(
                    "NK Waffles Rider Payout"
                  )}&am=${encodeURIComponent(riderCost || "0")}&cu=INR`}
                  className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs px-4 py-2.5 rounded-xl"
                >
                  <Truck className="w-4 h-4" />
                  Pay Rider via UPI (₹{riderCost || 0})
                </a>
                <button
                  onClick={handleBatchSplit}
                  disabled={selectedOrderIds.length === 0}
                  className="bg-amber-500 hover:bg-amber-400 text-[#2A150E] font-black text-xs px-4 py-2.5 rounded-xl cursor-pointer disabled:opacity-50"
                >
                  Batch &amp; Split by Weight ({selectedOrderIds.length})
                </button>
              </div>
            </div>

            <div className="space-y-3">
              {orders.map((o) => (
                <div
                  key={o.id}
                  className="bg-white rounded-2xl border border-stone-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      checked={selectedOrderIds.includes(o.id)}
                      onChange={() => toggleOrderSelect(o.id)}
                      className="mt-1 w-4 h-4 cursor-pointer"
                    />
                    <div className="space-y-1 text-xs">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-sm text-[#2A150E]">
                          {o.customer_name} ({o.customer_phone})
                        </span>
                        <span className="bg-amber-100 text-amber-900 font-bold px-2 py-0.5 rounded-full">
                          {o.status}
                        </span>
                        {o.batch_group_id && (
                          <span className="bg-emerald-100 text-emerald-900 font-bold px-2 py-0.5 rounded-full">
                            {o.batch_group_id} • Refunded ₹{Number(o.batch_savings_refunded || 0).toFixed(2)}
                          </span>
                        )}
                      </div>
                      <p className="text-stone-600">
                        {Array.isArray(o.items)
                          ? o.items.map((i) => `${i.name} ×${i.qty}`).join(", ")
                          : ""}{" "}
                        • <strong>{o.total_weight_grams}g</strong>
                      </p>
                      <p className="text-stone-500">
                        {o.drop_slot} • {o.drop_location} • Paid <strong>₹{o.final_amount}</strong>
                      </p>
                      {o.rating && (
                        <p className="text-amber-700 font-semibold">
                          Rated {o.rating}★ {o.review_text ? `— "${o.review_text}"` : ""}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {["CONFIRMED", "BAKING", "OUT_FOR_DELIVERY", "DELIVERED"].map((st) => (
                      <button
                        key={st}
                        onClick={() => handleUpdateOrderStatus(o.id, st)}
                        className={`text-[11px] font-bold px-2.5 py-1.5 rounded-xl border cursor-pointer ${
                          o.status === st
                            ? "bg-[#2A150E] text-amber-300 border-[#2A150E]"
                            : "bg-stone-50 text-stone-700 border-stone-200 hover:border-amber-400"
                        }`}
                      >
                        {st.replaceAll("_", " ")}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "menu" && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <form
              onSubmit={handleSaveMenuItem}
              className="bg-white rounded-3xl border border-stone-200 p-5 space-y-3 h-fit"
            >
              <h2 className="font-extrabold text-base text-[#2A150E] flex items-center gap-1.5">
                <Plus className="w-4 h-4 text-amber-600" />
                {editingItem.id ? "Edit Waffle Pop" : "Add / Update Waffle Pop"}
              </h2>

              <div>
                <label className="block text-xs font-bold mb-1">Flavor Name</label>
                <input
                  type="text"
                  required
                  value={editingItem.name || ""}
                  onChange={(e) => setEditingItem({ ...editingItem, name: e.target.value })}
                  placeholder="e.g., KitKat Crunch Pop"
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-xs font-bold mb-1">Price (₹)</label>
                  <input
                    type="number"
                    required
                    value={editingItem.price ?? 55}
                    onChange={(e) => setEditingItem({ ...editingItem, price: Number(e.target.value) })}
                    className="w-full rounded-xl border border-stone-300 px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Pop (g)</label>
                  <input
                    type="number"
                    required
                    value={editingItem.weight_grams ?? 33}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, weight_grams: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-stone-300 px-2.5 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold mb-1">Pack (g)</label>
                  <input
                    type="number"
                    required
                    value={editingItem.packaging_grams ?? 22}
                    onChange={(e) =>
                      setEditingItem({ ...editingItem, packaging_grams: Number(e.target.value) })
                    }
                    className="w-full rounded-xl border border-stone-300 px-2.5 py-2 text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold mb-1">Description</label>
                <textarea
                  rows={2}
                  value={editingItem.description || ""}
                  onChange={(e) => setEditingItem({ ...editingItem, description: e.target.value })}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="space-y-2 bg-[#FAF5F0] p-3 rounded-2xl border border-stone-200">
                <label className="block text-xs font-bold text-[#2A150E]">
                  Insert Photo Manually (Device Gallery or Path)
                </label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => handleManualImageUpload(e.target.files?.[0])}
                  className="block w-full text-xs text-stone-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-amber-400 file:text-[#2A150E] cursor-pointer"
                />
                <input
                  type="text"
                  value={editingItem.image_url || ""}
                  onChange={(e) => setEditingItem({ ...editingItem, image_url: e.target.value })}
                  placeholder="/images/kitkat-crunch.jpg"
                  className="w-full rounded-xl border border-stone-300 px-3 py-1.5 text-xs bg-white"
                />
                {editingItem.image_url && (
                  <img
                    src={editingItem.image_url}
                    alt="Preview"
                    className="w-20 h-20 object-cover rounded-xl border border-stone-200"
                  />
                )}
              </div>

              <label className="flex items-center gap-2 text-xs font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={editingItem.is_available !== false}
                  onChange={(e) => setEditingItem({ ...editingItem, is_available: e.target.checked })}
                />
                Available for ordering right now
              </label>

              <button
                type="submit"
                className="w-full bg-[#2A150E] text-amber-300 font-extrabold py-2.5 rounded-xl text-xs cursor-pointer"
              >
                Save Waffle Pop
              </button>
            </form>

            <div className="lg:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-3 h-fit">
              {menu.map((m) => (
                <div
                  key={m.id}
                  className="bg-white rounded-2xl border border-stone-200 p-3.5 flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={m.image_url || "/images/milk-chocolate.jpg"}
                      alt={m.name}
                      className="w-16 h-16 rounded-xl object-cover shrink-0 bg-stone-100"
                    />
                    <div className="min-w-0">
                      <p className="font-bold text-sm text-[#2A150E] truncate">{m.name}</p>
                      <p className="text-xs font-extrabold text-amber-800">₹{m.price}</p>
                      <p className="text-[11px] text-stone-500">
                        {m.is_available ? "Active" : "Paused"} • {m.weight_grams}g
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setEditingItem(m)}
                    className="text-xs font-bold bg-amber-100 hover:bg-amber-200 text-[#2A150E] px-3 py-1.5 rounded-xl shrink-0 cursor-pointer"
                  >
                    Edit / Photo
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "customers" && (
          <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <h2 className="font-extrabold text-base text-[#2A150E]">
                Customer Directory ({filteredCustomers.length})
              </h2>
              <input
                type="text"
                value={customerSearch}
                onChange={(e) => setCustomerSearch(e.target.value)}
                placeholder="Search name or phone..."
                className="rounded-xl border border-stone-300 px-3.5 py-2 text-xs sm:w-64"
              />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-stone-200 text-stone-500">
                    <th className="py-2 pr-3">Name</th>
                    <th className="py-2 pr-3">Phone</th>
                    <th className="py-2 pr-3">Orders</th>
                    <th className="py-2 pr-3">Reviews</th>
                    <th className="py-2 pr-3">Wallet</th>
                    <th className="py-2">WhatsApp</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCustomers.map((c) => {
                    const msg = encodeURIComponent(
                      `Hi ${c.name}! Fresh NK Waffles pops are baking today in Bhubaneswar. Use code NKFIRST on our website & save up to ₹70!`
                    );
                    return (
                      <tr key={c.id} className="border-b border-stone-100">
                        <td className="py-2.5 pr-3 font-bold text-[#2A150E]">{c.name}</td>
                        <td className="py-2.5 pr-3">{c.phone}</td>
                        <td className="py-2.5 pr-3">{c.total_orders}</td>
                        <td className="py-2.5 pr-3">{c.valid_reviews}</td>
                        <td className="py-2.5 pr-3 font-bold text-emerald-700">
                          ₹{Number(c.wallet_balance || 0).toFixed(2)}
                        </td>
                        <td className="py-2.5">
                          <a
                            href={`https://wa.me/91${c.phone}?text=${msg}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 bg-emerald-600 text-white font-bold px-2.5 py-1 rounded-lg"
                          >
                            Offer <ExternalLink className="w-3 h-3" />
                          </a>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {tab === "inventory" && (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl border border-stone-200 p-4">
                <p className="text-[11px] text-stone-500 font-bold">Gross Sales</p>
                <p className="text-xl font-black text-[#2A150E]">₹{analytics.grossRevenue.toFixed(0)}</p>
              </div>
              <div className="bg-white rounded-2xl border border-stone-200 p-4">
                <p className="text-[11px] text-stone-500 font-bold">Est. Making Cost</p>
                <p className="text-xl font-black text-stone-700">
                  ₹{analytics.estimatedMakingCost.toFixed(0)}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-stone-200 p-4">
                <p className="text-[11px] text-stone-500 font-bold">Riders + Wastage</p>
                <p className="text-xl font-black text-amber-700">
                  ₹{(analytics.totalCourierPaid + analytics.totalWastageLoss).toFixed(0)}
                </p>
              </div>
              <div className="bg-white rounded-2xl border border-stone-200 p-4">
                <p className="text-[11px] text-stone-500 font-bold">Net Profit</p>
                <p
                  className={`text-xl font-black ${
                    analytics.netProfit >= 0 ? "text-emerald-700" : "text-red-600"
                  }`}
                >
                  ₹{analytics.netProfit.toFixed(0)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 bg-white rounded-3xl border border-stone-200 p-5 space-y-3">
                <h2 className="font-extrabold text-base text-[#2A150E]">
                  BOM Stock Levels (Premix, Fillings &amp; Packaging)
                </h2>
                <div className="space-y-3">
                  {inventory.map((inv) => {
                    const pct = Math.min(
                      100,
                      Math.max(0, (Number(inv.current_stock) / Math.max(1, Number(inv.max_capacity))) * 100)
                    );
                    const low = Number(inv.current_stock) <= Number(inv.reorder_threshold);
                    return (
                      <div key={inv.id} className="border border-stone-100 rounded-2xl p-3 space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-bold text-[#2A150E] flex items-center gap-1.5">
                            {low && <AlertTriangle className="w-4 h-4 text-red-600" />}
                            {inv.name}
                          </span>
                          <span className={`font-extrabold ${low ? "text-red-600" : "text-stone-700"}`}>
                            {inv.current_stock} / {inv.max_capacity} {inv.unit}
                          </span>
                        </div>
                        <div className="w-full h-2.5 bg-stone-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full ${low ? "bg-red-500" : "bg-emerald-600"}`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p className="text-[11px] text-stone-500">
                          {inv.category} • Rate ₹{inv.cost_per_unit}/{inv.unit} • Reorder at{" "}
                          {inv.reorder_threshold} {inv.unit}
                          {inv.seller_name ? ` • Seller: ${inv.seller_name} (${inv.seller_phone || ""})` : ""}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4">
                <form
                  onSubmit={handleSaveInventory}
                  className="bg-white rounded-3xl border border-stone-200 p-4 space-y-2.5 text-xs"
                >
                  <h3 className="font-extrabold text-sm text-[#2A150E]">Add / Restock Inventory</h3>
                  <select
                    value={invForm.category}
                    onChange={(e) =>
                      setInvForm({
                        ...invForm,
                        category: e.target.value as "INGREDIENT" | "PACKAGING" | "EXTERNAL",
                      })
                    }
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-white"
                  >
                    <option value="INGREDIENT">INGREDIENT</option>
                    <option value="PACKAGING">PACKAGING</option>
                    <option value="EXTERNAL">EXTERNAL</option>
                  </select>
                  <input
                    type="text"
                    required
                    value={invForm.name}
                    onChange={(e) => setInvForm({ ...invForm, name: e.target.value })}
                    placeholder="Item name"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={invForm.unit}
                      onChange={(e) => setInvForm({ ...invForm, unit: e.target.value })}
                      placeholder="Unit (g / pcs)"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2"
                    />
                    <input
                      type="number"
                      step="any"
                      value={invForm.current_stock}
                      onChange={(e) => setInvForm({ ...invForm, current_stock: e.target.value })}
                      placeholder="Current stock"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="any"
                      value={invForm.reorder_threshold}
                      onChange={(e) => setInvForm({ ...invForm, reorder_threshold: e.target.value })}
                      placeholder="Alert limit"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2"
                    />
                    <input
                      type="number"
                      step="any"
                      value={invForm.cost_per_unit}
                      onChange={(e) => setInvForm({ ...invForm, cost_per_unit: e.target.value })}
                      placeholder="Cost / unit (₹)"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2"
                    />
                  </div>
                  <input
                    type="text"
                    value={invForm.seller_name}
                    onChange={(e) => setInvForm({ ...invForm, seller_name: e.target.value })}
                    placeholder="Supplier / Seller name"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2"
                  />
                  <button
                    type="submit"
                    className="w-full bg-[#2A150E] text-amber-300 font-extrabold py-2 rounded-xl cursor-pointer"
                  >
                    Save Stock
                  </button>
                </form>

                <form
                  onSubmit={handleLogWastage}
                  className="bg-white rounded-3xl border border-stone-200 p-4 space-y-2.5 text-xs"
                >
                  <h3 className="font-extrabold text-sm text-[#2A150E]">Log Wastage</h3>
                  <select
                    value={wasteItemId}
                    onChange={(e) => setWasteItemId(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-white"
                  >
                    <option value="">Select inventory item...</option>
                    {inventory.map((i) => (
                      <option key={i.id} value={i.id}>
                        {i.name}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      step="any"
                      required
                      value={wasteQty}
                      onChange={(e) => setWasteQty(e.target.value)}
                      placeholder="Qty lost"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2"
                    />
                    <input
                      type="number"
                      step="any"
                      required
                      value={wasteLoss}
                      onChange={(e) => setWasteLoss(e.target.value)}
                      placeholder="Loss (₹)"
                      className="w-full rounded-xl border border-stone-300 px-3 py-2"
                    />
                  </div>
                  <input
                    type="text"
                    value={wasteReason}
                    onChange={(e) => setWasteReason(e.target.value)}
                    placeholder="Reason (e.g., over-piped spread)"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2"
                  />
                  <button
                    type="submit"
                    className="w-full bg-red-600 text-white font-extrabold py-2 rounded-xl cursor-pointer"
                  >
                    Record Wastage
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}

        {tab === "stats" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-2">
              <h2 className="font-extrabold text-base text-[#2A150E]">
                Next Batch Demand Forecast
              </h2>
              <p className="text-stone-600">
                Estimated Waffle Pops for next active batch:{" "}
                <strong className="text-[#2A150E]">{analytics.forecastedNextPops} pops</strong>
              </p>
              <p className="text-stone-600">
                Recommended premix prep (at 17.5g/pop):{" "}
                <strong className="text-amber-800">{analytics.forecastedPremixGrams} g</strong>
              </p>
              <p className="text-stone-600">
                Top Seller:{" "}
                <strong>
                  {analytics.topItem ? `${analytics.topItem.name} (${analytics.topItem.qty})` : "No orders yet"}
                </strong>
              </p>
              <p className="text-stone-600">
                Lowest Mover:{" "}
                <strong>
                  {analytics.lowestItem
                    ? `${analytics.lowestItem.name} (${analytics.lowestItem.qty})`
                    : "Need more order history"}
                </strong>
              </p>
            </div>

            <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-2">
              <h2 className="font-extrabold text-base text-[#2A150E]">
                Loyal Customers &amp; Review Alerts
              </h2>
              {analytics.loyalCustomers.map((c) => (
                <div key={c.id} className="flex justify-between border-b border-stone-100 py-1.5">
                  <span className="font-bold">{c.name}</span>
                  <span>
                    {c.total_orders} orders • {c.valid_reviews} reviews
                  </span>
                </div>
              ))}
              <div className="pt-2">
                <p className="font-bold text-red-700">
                  Reviews &lt; 4★ / Issue Flags: {analytics.lowRatingsOrIssues.length}
                </p>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
