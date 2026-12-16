import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import Razorpay from 'razorpay';
import { getServiceSupabase } from '@/lib/supabase';
import { normalizeIndianPhone } from '@/lib/security';

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { action } = body;
        const supabase = getServiceSupabase();

        // 1. Register / Login Customer
        if (action === 'register_customer') {
            const name = String(body.name || '').trim().slice(0, 60);
            const phone = normalizeIndianPhone(body.phone);
            const whatsapp_opt_in = body.whatsapp_opt_in !== false;

            if (!name || !phone) {
                return NextResponse.json(
                    { error: 'Please enter a valid name and 10-digit Indian mobile number.' },
                    { status: 400 }
                );
            }

            const { data: existing } = await supabase
                .from('customers')
                .select('*')
                .eq('phone', phone)
                .maybeSingle();

            let customer = existing;
            if (!existing) {
                const { data: inserted, error } = await supabase
                    .from('customers')
                    .insert({ name, phone, whatsapp_opt_in })
                    .select('*')
                    .single();
                if (error) throw error;
                customer = inserted;
            } else if (existing.name !== name || existing.whatsapp_opt_in !== whatsapp_opt_in) {
                const { data: updated, error } = await supabase
                    .from('customers')
                    .update({ name, whatsapp_opt_in })
                    .eq('id', existing.id)
                    .select('*')
                    .single();
                if (error) throw error;
                customer = updated;
            }

            const { data: unratedOrder } = await supabase
                .from('orders')
                .select('id, items, final_amount, created_at')
                .eq('customer_phone', phone)
                .eq('status', 'DELIVERED')
                .is('rating', null)
                .order('created_at', { ascending: false })
                .limit(1)
                .maybeSingle();

            return NextResponse.json({ customer, unratedOrder: unratedOrder || null });
        }

        // 2. Server-Verified Pricing & Razorpay Order Creation
        if (action === 'create_order') {
            const phone = normalizeIndianPhone(body.customer_phone);
            const name = String(body.customer_name || '').trim().slice(0, 60);
            const drop_slot = String(body.drop_slot || '5:45 PM - Girls Hostel Gate').slice(0, 80);
            const drop_location = String(body.drop_location || '').trim().slice(0, 120);
            const couponCode = String(body.coupon_code || '').trim().toUpperCase();
            const useWallet = Boolean(body.use_wallet);
            const clientItems: Array<{ id: string; qty: number }> = Array.isArray(body.items) ? body.items : [];

            if (!phone || !name || !drop_location || clientItems.length === 0) {
                return NextResponse.json({ error: 'Missing order details or empty cart.' }, { status: 400 });
            }

            const itemIds = clientItems.map((i) => i.id);
            const { data: menuRows, error: menuErr } = await supabase
                .from('menu_items')
                .select('*')
                .in('id', itemIds)
                .eq('is_available', true);

            if (menuErr || !menuRows || menuRows.length === 0) {
                return NextResponse.json({ error: 'Selected items are unavailable.' }, { status: 400 });
            }

            let subtotal = 0;
            let totalWeightGrams = 0;
            const verifiedItems: Array<{
                id: string;
                name: string;
                price: number;
                qty: number;
                weight_grams: number;
            }> = [];

            for (const reqItem of clientItems) {
                const qty = Math.max(1, Math.min(25, Math.floor(Number(reqItem.qty) || 0)));
                const dbItem = menuRows.find((m) => m.id === reqItem.id);
                if (!dbItem) continue;
                const unitWeight = Number(dbItem.weight_grams || 33) + Number(dbItem.packaging_grams || 22);
                subtotal += Number(dbItem.price) * qty;
                totalWeightGrams += unitWeight * qty;
                verifiedItems.push({
                    id: dbItem.id,
                    name: dbItem.name,
                    price: Number(dbItem.price),
                    qty,
                    weight_grams: unitWeight,
                });
            }

            if (verifiedItems.length === 0 || subtotal <= 0) {
                return NextResponse.json({ error: 'Invalid cart items.' }, { status: 400 });
            }

            // Delivery fee: ₹20 base, free on orders >= ₹199
            let deliveryFee = subtotal >= 199 ? 0 : 20;
            let discountAmount = 0;

            if (couponCode) {
                const { data: coupon } = await supabase
                    .from('coupons')
                    .select('*')
                    .eq('code', couponCode)
                    .eq('is_active', true)
                    .maybeSingle();

                if (!coupon) {
                    return NextResponse.json({ error: 'Invalid or expired coupon code.' }, { status: 400 });
                }
                if (subtotal < Number(coupon.min_order)) {
                    return NextResponse.json(
                        { error: `Minimum order of ₹${coupon.min_order} required for ${coupon.code}.` },
                        { status: 400 }
                    );
                }

                if (coupon.discount_type === 'PERCENT') {
                    discountAmount = Math.round((subtotal * Number(coupon.discount_value)) / 100);
                } else if (coupon.discount_type === 'FLAT') {
                    discountAmount = Math.min(subtotal, Number(coupon.discount_value));
                } else if (coupon.discount_type === 'FREE_DELIVERY') {
                    deliveryFee = 0;
                }
            }

            const { data: customer } = await supabase
                .from('customers')
                .select('*')
                .eq('phone', phone)
                .maybeSingle();

            let walletUsed = 0;
            const preWalletTotal = Math.max(0, subtotal - discountAmount + deliveryFee);
            if (useWallet && customer && Number(customer.wallet_balance) > 0) {
                walletUsed = Math.min(Number(customer.wallet_balance), preWalletTotal);
            }

            const finalAmount = Math.max(1, Math.round(preWalletTotal - walletUsed));

            const keyId = process.env.RAZORPAY_KEY_ID;
            const keySecret = process.env.RAZORPAY_KEY_SECRET;
            if (!keyId || !keySecret) {
                return NextResponse.json({ error: 'Razorpay keys not configured on server.' }, { status: 500 });
            }

            const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
            const rzpOrder = await razorpay.orders.create({
                amount: finalAmount * 100,
                currency: 'INR',
                receipt: `nk_${Date.now()}`,
                notes: { customer_phone: phone, drop_slot },
            });

            return NextResponse.json({
                razorpay_order_id: rzpOrder.id,
                amount: finalAmount,
                currency: 'INR',
                key_id: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || keyId,
                summary: {
                    verifiedItems,
                    totalWeightGrams,
                    subtotal,
                    discountAmount,
                    deliveryFee,
                    walletUsed,
                    finalAmount,
                },
            });
        }

        // 3. Verify Razorpay Signature, Save Order & Deduct BOM Inventory
        if (action === 'verify_payment') {
            const {
                razorpay_order_id,
                razorpay_payment_id,
                razorpay_signature,
                customer_phone,
                customer_name,
                drop_slot,
                drop_location,
                summary,
            } = body;

            const phone = normalizeIndianPhone(customer_phone);
            const secret = process.env.RAZORPAY_KEY_SECRET || '';
            const expectedSignature = crypto
                .createHmac('sha256', secret)
                .update(`${razorpay_order_id}|${razorpay_payment_id}`)
                .digest('hex');

            if (!razorpay_signature || expectedSignature !== razorpay_signature) {
                return NextResponse.json({ error: 'Payment signature verification failed.' }, { status: 400 });
            }

            const { data: customer } = await supabase
                .from('customers')
                .select('*')
                .eq('phone', phone)
                .maybeSingle();

            const { data: createdOrder, error: orderErr } = await supabase
                .from('orders')
                .insert({
                    customer_id: customer?.id || null,
                    customer_phone: phone,
                    customer_name,
                    items: summary.verifiedItems,
                    total_weight_grams: summary.totalWeightGrams,
                    subtotal: summary.subtotal,
                    discount_amount: summary.discountAmount,
                    delivery_fee: summary.deliveryFee,
                    final_amount: summary.finalAmount,
                    drop_slot,
                    drop_location,
                    razorpay_order_id,
                    razorpay_payment_id,
                    status: 'CONFIRMED',
                })
                .select('*')
                .single();

            if (orderErr) throw orderErr;

            // Update customer stats & wallet
            if (customer) {
                const nextWallet = Math.max(0, Number(customer.wallet_balance || 0) - Number(summary.walletUsed || 0));
                await supabase
                    .from('customers')
                    .update({
                        total_orders: Number(customer.total_orders || 0) + 1,
                        wallet_balance: nextWallet,
                    })
                    .eq('id', customer.id);
            }

            // Deduct Bill of Materials (BOM) inventory automatically
            for (const item of summary.verifiedItems) {
                const { data: bomRows } = await supabase
                    .from('menu_bom')
                    .select('inventory_item_id, quantity_required')
                    .eq('menu_item_id', item.id);

                if (bomRows && bomRows.length > 0) {
                    for (const bom of bomRows) {
                        const { data: inv } = await supabase
                            .from('inventory_items')
                            .select('id, current_stock')
                            .eq('id', bom.inventory_item_id)
                            .single();

                        if (inv) {
                            const deduct = Number(bom.quantity_required) * Number(item.qty);
                            const nextStock = Math.max(0, Number(inv.current_stock) - deduct);
                            await supabase
                                .from('inventory_items')
                                .update({ current_stock: nextStock, updated_at: new Date().toISOString() })
                                .eq('id', inv.id);
                        }
                    }
                }
            }

            return NextResponse.json({ success: true, order: createdOrder });
        }

        // 4. Submit Mandatory 1-5 Star Review
        if (action === 'submit_review') {
            const phone = normalizeIndianPhone(body.customer_phone);
            const orderId = String(body.order_id || '');
            const rating = Math.max(1, Math.min(5, Math.floor(Number(body.rating) || 0)));
            const reviewText = String(body.review_text || '').trim().slice(0, 300);

            if (!phone || !orderId || !rating) {
                return NextResponse.json({ error: 'Valid rating required.' }, { status: 400 });
            }

            const { error: revErr } = await supabase
                .from('orders')
                .update({ rating, review_text: reviewText })
                .eq('id', orderId)
                .eq('customer_phone', phone);

            if (revErr) throw revErr;

            const { data: customer } = await supabase
                .from('customers')
                .select('id, valid_reviews')
                .eq('phone', phone)
                .maybeSingle();

            if (customer) {
                await supabase
                    .from('customers')
                    .update({ valid_reviews: Number(customer.valid_reviews || 0) + 1 })
                    .eq('id', customer.id);
            }

            return NextResponse.json({ success: true });
        }

        return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Server checkout error';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}