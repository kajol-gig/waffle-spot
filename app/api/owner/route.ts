import { NextRequest, NextResponse } from 'next/server';
import { getServiceSupabase } from '@/lib/supabase';
import { createOwnerToken, getOwnerCookieName, verifyOwnerToken } from '@/lib/security';

function isAuthorized(req: NextRequest): boolean {
    const token = req.cookies.get(getOwnerCookieName())?.value;
    return verifyOwnerToken(token);
}

export async function GET(req: NextRequest) {
    if (!isAuthorized(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const supabase = getServiceSupabase();
        const [ordersRes, customersRes, menuRes, inventoryRes, wastageRes, couponsRes] = await Promise.all([
            supabase.from('orders').select('*').order('created_at', { ascending: false }).limit(200),
            supabase.from('customers').select('*').order('total_orders', { ascending: false }).limit(300),
            supabase.from('menu_items').select('*').order('price', { ascending: true }),
            supabase.from('inventory_items').select('*').order('category', { ascending: true }),
            supabase.from('wastage_logs').select('*').order('created_at', { ascending: false }).limit(50),
            supabase.from('coupons').select('*').order('created_at', { ascending: false }),
        ]);

        return NextResponse.json({
            orders: ordersRes.data || [],
            customers: customersRes.data || [],
            menu: menuRes.data || [],
            inventory: inventoryRes.data || [],
            wastage: wastageRes.data || [],
            coupons: couponsRes.data || [],
        });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Failed to load dashboard';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}

export async function POST(req: NextRequest) {
    try {
        const body = await req.json();
        const { action } = body;

        // Login with OWNER_PIN
        if (action === 'login') {
            const expectedPin = process.env.OWNER_PIN || '1234';
            if (String(body.pin || '').trim() !== expectedPin) {
                return NextResponse.json({ error: 'Invalid Owner PIN' }, { status: 401 });
            }
            const res = NextResponse.json({ success: true });
            res.cookies.set(getOwnerCookieName(), createOwnerToken(), {
                httpOnly: true,
                sameSite: 'lax',
                path: '/',
                maxAge: 60 * 60 * 12,
            });
            return res;
        }

        if (action === 'logout') {
            const res = NextResponse.json({ success: true });
            res.cookies.delete(getOwnerCookieName());
            return res;
        }

        if (!isAuthorized(req)) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const supabase = getServiceSupabase();

        // Update Order Status / Tracking Link / Courier Paid Flag
        if (action === 'update_order') {
            const { order_id, status, tracking_url, courier_paid, courier_payout } = body;
            const patch: Record<string, unknown> = {};
            if (status) patch.status = status;
            if (tracking_url !== undefined) patch.tracking_url = tracking_url;
            if (courier_paid !== undefined) patch.courier_paid = Boolean(courier_paid);
            if (courier_payout !== undefined) patch.courier_payout = Number(courier_payout) || 0;

            const { error } = await supabase.from('orders').update(patch).eq('id', order_id);
            if (error) throw error;
            return NextResponse.json({ success: true });
        }

        // Batch & Split Delivery Cost by Package Weight
        if (action === 'batch_split_delivery') {
            const orderIds: string[] = Array.isArray(body.order_ids) ? body.order_ids : [];
            const totalRiderCost = Number(body.rider_cost || 0);
            const trackingUrl = String(body.tracking_url || '').trim();

            if (orderIds.length === 0 || totalRiderCost <= 0) {
                return NextResponse.json({ error: 'Select orders and enter valid rider payout.' }, { status: 400 });
            }

            const { data: batchOrders } = await supabase.from('orders').select('*').in('id', orderIds);
            if (!batchOrders || batchOrders.length === 0) {
                return NextResponse.json({ error: 'Orders not found.' }, { status: 404 });
            }

            const totalBatchWeight = batchOrders.reduce(
                (sum, o) => sum + Math.max(1, Number(o.total_weight_grams || 55)),
                0
            );
            const batchGroupId = `BATCH-${Date.now().toString().slice(-6)}`;

            for (const order of batchOrders) {
                const orderWeight = Math.max(1, Number(order.total_weight_grams || 55));
                const share = Number(((totalRiderCost * orderWeight) / totalBatchWeight).toFixed(2));
                const feePaidByCustomer = Number(order.delivery_fee || 0);
                const refundSaved = Math.max(0, Number((feePaidByCustomer - share).toFixed(2)));

                await supabase
                    .from('orders')
                    .update({
                        batch_group_id: batchGroupId,
                        courier_payout: share,
                        courier_paid: true,
                        batch_savings_refunded: refundSaved,
                        tracking_url: trackingUrl || order.tracking_url,
                        status: 'OUT_FOR_DELIVERY',
                    })
                    .eq('id', order.id);

                if (refundSaved > 0 && order.customer_phone) {
                    const { data: cust } = await supabase
                        .from('customers')
                        .select('id, wallet_balance')
                        .eq('phone', order.customer_phone)
                        .maybeSingle();

                    if (cust) {
                        await supabase
                            .from('customers')
                            .update({ wallet_balance: Number(cust.wallet_balance || 0) + refundSaved })
                            .eq('id', cust.id);
                    }
                }
            }

            return NextResponse.json({ success: true, batchGroupId });
        }

        // Add or Update Waffle Pop Menu Item & Photo
        if (action === 'save_menu_item') {
            const { id, name, description, price, weight_grams, packaging_grams, is_available, image_url } = body;
            if (id) {
                const { error } = await supabase
                    .from('menu_items')
                    .update({
                        name,
                        description,
                        price: Number(price),
                        weight_grams: Number(weight_grams),
                        packaging_grams: Number(packaging_grams),
                        is_available: Boolean(is_available),
                        image_url: image_url || null,
                    })
                    .eq('id', id);
                if (error) throw error;
            } else {
                const { error } = await supabase.from('menu_items').insert({
                    name,
                    category: 'Waffle Pops',
                    description,
                    price: Number(price),
                    weight_grams: Number(weight_grams || 33),
                    packaging_grams: Number(packaging_grams || 22),
                    is_veg: true,
                    is_available: is_available !== false,
                    image_url: image_url || null,
                });
                if (error) throw error;
            }
            return NextResponse.json({ success: true });
        }

        // Add or Restock Inventory Item
        if (action === 'save_inventory') {
            const {
                id,
                category,
                name,
                unit,
                current_stock,
                max_capacity,
                reorder_threshold,
                cost_per_unit,
                seller_name,
                seller_phone,
                last_ordered_at,
                expected_arrival_at,
            } = body;

            const payload = {
                category,
                name,
                unit,
                current_stock: Number(current_stock),
                max_capacity: Number(max_capacity),
                reorder_threshold: Number(reorder_threshold),
                cost_per_unit: Number(cost_per_unit),
                seller_name: seller_name || null,
                seller_phone: seller_phone || null,
                last_ordered_at: last_ordered_at || null,
                expected_arrival_at: expected_arrival_at || null,
                updated_at: new Date().toISOString(),
            };

            if (id) {
                const { error } = await supabase.from('inventory_items').update(payload).eq('id', id);
                if (error) throw error;
            } else {
                const { error } = await supabase.from('inventory_items').insert(payload);
                if (error) throw error;
            }
            return NextResponse.json({ success: true });
        }

        // Log Wastage & Deduct from Stock
        if (action === 'log_wastage') {
            const { inventory_item_id, item_name, quantity_lost, loss_amount, reason } = body;
            const qtyLost = Number(quantity_lost);

            await supabase.from('wastage_logs').insert({
                inventory_item_id: inventory_item_id || null,
                item_name,
                quantity_lost: qtyLost,
                loss_amount: Number(loss_amount),
                reason: reason || 'Kitchen wastage',
            });

            if (inventory_item_id) {
                const { data: inv } = await supabase
                    .from('inventory_items')
                    .select('current_stock')
                    .eq('id', inventory_item_id)
                    .single();

                if (inv) {
                    await supabase
                        .from('inventory_items')
                        .update({
                            current_stock: Math.max(0, Number(inv.current_stock) - qtyLost),
                            updated_at: new Date().toISOString(),
                        })
                        .eq('id', inventory_item_id);
                }
            }

            return NextResponse.json({ success: true });
        }

        // Create / Toggle Coupon
        if (action === 'save_coupon') {
            const code = String(body.code || '').trim().toUpperCase();
            const { error } = await supabase.from('coupons').upsert({
                code,
                discount_type: body.discount_type || 'FLAT',
                discount_value: Number(body.discount_value || 0),
                min_order: Number(body.min_order || 0),
                is_active: body.is_active !== false,
            });
            if (error) throw error;
            return NextResponse.json({ success: true });
        }

        return NextResponse.json({ error: 'Unknown action' }, { status: 400 });
    } catch (err: unknown) {
        const message = err instanceof Error ? err.message : 'Owner operation failed';
        return NextResponse.json({ error: message }, { status: 500 });
    }
}