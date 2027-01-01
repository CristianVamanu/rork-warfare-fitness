export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Instant self-serve checkout for a membership plan — as opposed to
 * coaching-checkout, which is triggered manually after a 1:1 coaching
 * application is reviewed and approved. Structurally identical to
 * coaching-checkout (subscription mode, same metadata shape, same discount
 * logic) so the existing Stripe webhook handles both without any changes:
 * it already reads planId/planName generically off whichever checkout
 * session or subscription created it.
 */

import { NextRequest, NextResponse } from 'next/server';
import { getStripe } from '@/lib/stripe';
import { getOrCreateStripeCustomer } from '@/lib/stripeCustomer';
import { getAdminApp, getAdminDb as getDb } from '@/lib/firebase-admin';
import { verifyAuthed } from '@/lib/verifyAdmin';
import { getOrCreatePlanProduct, getOrCreateTrialFeeProduct } from '@/lib/stripeProducts';
import type { MembershipPlan } from '@/types';
import { checkoutReturnParams } from '@/lib/checkoutMode';
import { describeCheckoutOffer } from '@/lib/checkoutRecovery';
import { pendingPartnerFor } from '@/lib/partnersServer';
import { subscriptionGrantsAccess } from '@/lib/membership';
import { setSubscriptionStatus, subscriptionPeriodEnd } from '@/lib/stripeMembership';

function getAdminDb() {
  const app = getAdminApp();
  if (!app) return null;
  return getDb(app);
}

export async function POST(req: NextRequest) {
  // Verifies the caller's own login token so a checkout session can only
  // ever be started for the person actually making the request — previously
  // userId came straight from the request body with no check that it
  // matched who was logged in.
  const authCheck = await verifyAuthed(req);
  if ('error' in authCheck) return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  const userId = authCheck.uid;

  try {
    // `embedded`: the session renders inside /checkout on our own domain
    // (Stripe Embedded Checkout) and returns to /checkout/complete. Without
    // it the session is Stripe-hosted, exactly as before — the fallback the
    // page itself uses when Stripe.js cannot load.
    const { userEmail, planId, periodMonths, embedded } = await req.json() as { userEmail: string; planId: string; periodMonths?: 1 | 3 | 6 | 12; embedded?: boolean };
    if (!planId) return NextResponse.json({ error: 'planId required' }, { status: 400 });

    const db = getAdminDb();
    if (!db) return NextResponse.json({ error: 'Firebase Admin not configured' }, { status: 500 });

    const snap = await db.collection('config').doc('membershipPlans').get();
    const plans = (snap.data()?.plans as MembershipPlan[]) ?? [];
    const plan = plans.find((p) => p.id === planId && p.active);
    if (!plan) return NextResponse.json({ error: 'Plan not found or inactive' }, { status: 404 });

    // Reject a second checkout attempt while one is already active — with
    // nothing checking for an existing subscription, a double-click or a
    // retry on a slow connection could each create their own Stripe
    // Checkout Session, and if the user completed both, two separate
    // subscriptions would get created for the same plan.
    const userSnap = await db.collection('users').doc(userId).get();
    const currentMembership = userSnap.data()?.membership as { status?: string; expiresAt?: unknown; stripeSubscriptionId?: string } | undefined;
    if (subscriptionGrantsAccess(currentMembership)) {
      return NextResponse.json({ error: 'You already have an active membership.' }, { status: 400 });
    }
    // The record says 'active' but its date ran out days ago, so every gate
    // already treats this person as a non-member. Refusing here as well left
    // them locked out with no way to pay. Before selling a new subscription,
    // ask Stripe whether the old one is in fact still alive (a renewal whose
    // events never arrived): if so the record is put right instead, so
    // nobody is ever charged twice.
    if (currentMembership?.status === 'active' && currentMembership.stripeSubscriptionId) {
      try {
        const stripeCheck = await getStripe();
        const old = await stripeCheck.subscriptions.retrieve(currentMembership.stripeSubscriptionId);
        if (old.status === 'active' || old.status === 'trialing' || old.status === 'past_due') {
          await setSubscriptionStatus(db, userId, 'membership', 'active', subscriptionPeriodEnd(old), old.metadata?.planId, old.metadata?.planName, old.id, old.cancel_at_period_end, undefined, undefined, 'plan-checkout');
          return NextResponse.json({ error: 'You already have an active membership.' }, { status: 400 });
        }
      } catch (err) {
        const gone = (err as { code?: string })?.code === 'resource_missing';
        if (!gone) {
          // Could not tell: do not risk a second subscription.
          console.error('[plan-checkout] could not check the existing subscription:', err instanceof Error ? err.message : err);
          return NextResponse.json({ error: 'Could not start checkout right now. Try again in a moment.' }, { status: 503 });
        }
      }
    }

    // Price and Stripe billing cadence are both derived server-side from the
    // requested term, never trusted from the client — a client could
    // otherwise request periodMonths: 12 while still being charged the
    // 1-month price, or vice versa.
    const months = periodMonths ?? 1;
    const PERIOD_PRICE_FIELD: Record<number, keyof MembershipPlan | null> = {
      1: null, 3: 'price3mo', 6: 'price6mo', 12: 'price12mo',
    };
    const priceField = PERIOD_PRICE_FIELD[months];
    const totalPrice = priceField ? (plan[priceField] as number | undefined) : plan.priceMonthly;
    if (!totalPrice || totalPrice <= 0) return NextResponse.json({ error: 'That billing term is not available for this plan' }, { status: 400 });
    const interval: 'month' | 'year' = months === 12 ? 'year' : 'month';
    const intervalCount = months === 12 ? 1 : months;

    const stripe = await getStripe();
    // One durable Customer per account, instead of customer_email making
    // Stripe mint a fresh one on every checkout — which split a single
    // member's cards and invoices across several customers and left
    // anyone without a live subscription unable to reach their billing.
    const customerId = await getOrCreateStripeCustomer({
      db, stripe, uid: userId, email: userEmail,
    });
    const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? 'https://localhost:3000';

    // A permanent product for this plan, so every purchase of it points at the
    // same thing in Stripe instead of minting a fresh one per session. That is
    // what lets a coupon be limited to one plan, and what stops the product
    // catalogue growing by one row per checkout.
    //
    // Falls back to an inline product rather than failing. A member trying to
    // pay must never be stopped by a tidiness feature, and the inline path is
    // exactly what this route did before.
    let planProduct: string | null = null;
    try {
      planProduct = await getOrCreatePlanProduct(stripe, plan);
    } catch (err) {
      console.warn('[plan-checkout] could not resolve a permanent product, using an inline one:', err instanceof Error ? err.message : err);
    }

    // Reuse the same site-wide time-limited discount as the rest of checkout
    let discounts: { coupon: string }[] | undefined;
    let trialFeeDiscountMultiplier: number | undefined;
    const membershipCfgSnap = await db.collection('config').doc('membership').get();
    const membershipCfg = membershipCfgSnap.data() ?? {};
    const discountPercent = Number(membershipCfg.discountPercent ?? 0);
    const discountExpiresAt = membershipCfg.discountExpiresAt ? new Date(membershipCfg.discountExpiresAt as string) : null;
    if (discountPercent > 0 && discountExpiresAt && discountExpiresAt.getTime() > Date.now()) {
      const willChargeTrialFeeFirst = membershipCfg.paidTrialEnabled === true
        && Number(membershipCfg.trialDays ?? 0) > 0
        && !userSnap.data()?.trialUsedAt;
      if (willChargeTrialFeeFirst) {
        // Checkout Sessions can only apply a coupon session-wide, never to
        // one specific line item, and a subscription-level coupon can only
        // target the FIRST invoice ('once') or a fixed number of calendar
        // MONTHS from attachment ('repeating'/duration_in_months) — neither
        // lines up with "discount the plan's real first charge" here. The
        // trial fee's one-time invoice fires immediately at checkout, so a
        // 'once' coupon lands entirely there instead of on the plan price.
        // A previous fix tried `duration_in_months: 2` to still be attached
        // when the real charge lands — but that counts from attachment
        // (checkout time), not from the real invoice, so for monthly plans
        // it also silently discounted the SECOND real payment too (an extra
        // cycle of over-discounting nobody asked for). There's no coupon
        // shape that reaches exactly the second invoice and no other, so
        // instead the discount is applied directly to the trial fee itself
        // — the one charge Stripe guarantees fires exactly once, right now.
        // The plan's ongoing price is left at full rate under a paid trial.
        trialFeeDiscountMultiplier = 1 - discountPercent / 100;
      } else {
        const coupon = await stripe.coupons.create({ percent_off: discountPercent, duration: 'once' });
        discounts = [{ coupon: coupon.id }];
      }
    }

    const trialDays = Number(membershipCfg.trialDays ?? 0);
    const paidTrialEnabled = membershipCfg.paidTrialEnabled === true;
    // paidTrialEnabled wins if both are somehow set — it charges at checkout,
    // which is the stricter of the two and must not be silently downgraded
    // into a free trial by a stale config flag.
    const cardUpFrontTrial = !paidTrialEnabled && membershipCfg.cardUpFrontTrial === true;
    // Cancel-then-resubscribe would otherwise get the discounted trial fee
    // (or another free ride) every single time — set once, by the webhook,
    // the first time either kind of trial is actually used (see
    // checkout.session.completed below).
    const alreadyUsedTrial = !!userSnap.data()?.trialUsedAt;

    // A FREE trial is what a throwaway address farms, so a verified address
    // is required to start one. A paid trial is not: the card is charged at
    // checkout, which is a stronger identity check than an email link, and
    // trialUsedAt (keyed off the Stripe customer) already stops the only
    // real farming vector. Requiring verification there was pure friction on
    // the highest-intent click in the funnel — "verify your email to give us
    // a dollar". A returning member paying full price (alreadyUsedTrial) is
    // never blocked either; nobody farms full price. A card-up-front trial
    // is the same story as the paid one: Stripe verifies a real card before
    // the trial starts, which a throwaway inbox can't fake, so only the
    // no-card free trial keeps the verified-email gate. Without this the
    // "You're one step away" page died on "verify your email" for every new
    // sign-up the moment card-up-front was switched on.
    if (trialDays > 0 && !paidTrialEnabled && !cardUpFrontTrial && !alreadyUsedTrial && !authCheck.emailVerified) {
      return NextResponse.json(
        { error: 'Verify your email address to start your trial — check your inbox for the link, then try again.', code: 'EMAIL_NOT_VERIFIED' },
        { status: 403 },
      );
    }

    let trialPeriodDays: number | undefined;
    // A one-time charge alongside the recurring price — Stripe Checkout
    // supports mixing a one-time price_data item with a recurring one in
    // 'subscription' mode; the one-time item invoices immediately at
    // checkout regardless of the recurring item's own trial_period_days.
    // This is the actual MadMuscles mechanic: pay the small trial fee now,
    // the real plan price only starts billing after trialDays.
    let trialFeeLineItem: {
      quantity: number;
      price_data: {
        currency: string;
        unit_amount: number;
        product?: string;
        product_data?: { name: string };
      };
    } | undefined;

    if (paidTrialEnabled && trialDays > 0 && !alreadyUsedTrial) {
      trialPeriodDays = trialDays;
      const baseTrialPriceCents = Math.max(0, Math.round(Number(membershipCfg.trialPriceCents ?? 100)));
      const trialPriceCents = trialFeeDiscountMultiplier !== undefined
        ? Math.round(baseTrialPriceCents * trialFeeDiscountMultiplier)
        : baseTrialPriceCents;
      // Its own product, separate from the plan's. That separation is the
      // whole point: a coupon scoped to the plan product then discounts the
      // real subscription price and leaves the one-off access fee alone,
      // rather than landing on the trial fee and taking a quarter off a
      // dollar. Same inline fallback as the plan line above.
      let trialFeeProduct: string | null = null;
      try {
        trialFeeProduct = await getOrCreateTrialFeeProduct(stripe, plan);
      } catch (err) {
        console.warn('[plan-checkout] could not resolve a trial fee product, using an inline one:', err instanceof Error ? err.message : err);
      }

      trialFeeLineItem = {
        quantity: 1,
        price_data: {
          currency: (plan.currency ?? 'USD').toLowerCase(),
          unit_amount: trialPriceCents,
          // Deliberately does NOT call this "N-day trial" — Stripe's own
          // Checkout UI already puts an auto-generated "N days free" badge
          // under the RECURRING line item below (driven by
          // subscription_data.trial_period_days, not any text we control),
          // since that item's own charge genuinely doesn't start for N
          // days. Naming this one-time item "{plan} — N-day trial" too put
          // two lines on the same receipt both claiming to BE the trial —
          // one for free, one for $1 — reading as a direct contradiction
          // even though both statements are true (a one-time access fee is
          // due today; the plan itself is free for N days). Calling this
          // one what it actually is removes the collision.
          ...(trialFeeProduct
            ? { product: trialFeeProduct }
            : { product_data: { name: `${plan.name} — Trial Access Fee (one-time)` } }),
        },
      };
    } else if (cardUpFrontTrial && trialDays > 0 && !alreadyUsedTrial) {
      // Card-up-front trial: the full trialDays start HERE, at checkout, not
      // at account creation. There is no app-level window ticking down
      // beforehand (isInFreeTrial returns false in this mode), so anchoring
      // to createdAt like the branch below would quietly shorten the trial —
      // and for anyone who signed up more than trialDays ago it would remove
      // the trial altogether and bill them immediately, which is the last
      // thing that should happen at the moment they hand over a card.
      trialPeriodDays = trialDays;
    } else if (!paidTrialEnabled && trialDays > 0 && !alreadyUsedTrial) {
      // Free, no-card trial: tell Stripe to defer the first charge until
      // the app-level free-trial window (anchored to account creation, not
      // checkout time) actually ends — otherwise "subscribing" during the
      // free trial would charge the card immediately.
      //
      // Uses trial_period_days (relative, computed here) rather than an
      // absolute trial_end timestamp. The trial's real anchor is still
      // account creation — trialEndMs below is computed exactly the same
      // way either way — but handing Stripe an absolute timestamp that's a
      // few minutes (or hours) short of a full N*24h from now made its own
      // checkout-page day count round DOWN, e.g. a user who finished
      // onboarding and landed on checkout 10 minutes after signup saw "6
      // days free trial" advertised for what both the promo copy and the
      // backend intended to be a full 7. Ceiling the remaining time into
      // whole days ourselves before calling Stripe means the number we ask
      // for is exactly the number Stripe displays and honors.
      const createdAtRaw = userSnap.data()?.createdAt as { toDate?: () => Date } | string | undefined;
      const createdAt = typeof createdAtRaw === 'object' && createdAtRaw?.toDate ? createdAtRaw.toDate() : (createdAtRaw ? new Date(createdAtRaw as string) : null);
      if (createdAt) {
        const trialEndMs = createdAt.getTime() + trialDays * 24 * 60 * 60 * 1000;
        const remainingMs = trialEndMs - Date.now();
        if (remainingMs > 60 * 1000) {
          trialPeriodDays = Math.ceil(remainingMs / (24 * 60 * 60 * 1000));
        }
      }
    }

    // Partner attribution rides on the subscription so every later invoice
    // (invoice.paid in the webhook) knows whose commission it is without a
    // lookup — and so it is locked at the moment of payment, never after.
    // Resolved fresh here: a partner suspended since the cookie was set
    // must not be attached.
    const partner = await pendingPartnerFor(db, userSnap.data()).catch(() => null);
    const partnerMeta: Record<string, string> = partner ? { partnerId: partner.uid, partnerCode: partner.code } : {};

    const session = await stripe.checkout.sessions.create({
      mode: 'subscription',
      // No payment_method_types. Pinning ['card'] switched off Stripe's
      // dynamic payment methods, so a buyer on Android never saw Google
      // Pay and one on an iPhone never saw Apple Pay as a first choice.
      // Left to the Dashboard (Settings → Payment methods), Checkout shows
      // each device its wallet — Apple Pay, Google Pay, Link — and filters
      // out anything unfit for a subscription on its own. The webhook
      // already refuses to grant on an unpaid session, so a delayed-
      // confirmation method can never unlock access before money moves.
      customer: customerId,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: (plan.currency ?? 'USD').toLowerCase(),
            unit_amount: Math.round(totalPrice * 100),
            recurring: { interval, interval_count: intervalCount },
            // One product per plan across every term. The term used to be
            // appended to the name here, which would have meant a separate
            // product per term and a coupon that had to name all four to
            // cover one plan. Stripe prints the cadence beside the line
            // anyway ("every 3 months"), and plan switching has always shown
            // the plain name, so this also makes the two agree.
            ...(planProduct
              ? { product: planProduct }
              : { product_data: { name: months === 1 ? plan.name : `${plan.name} (${months}-month term)` } }),
          },
        },
        ...(trialFeeLineItem ? [trialFeeLineItem] : []),
      ],
      ...(discounts ? { discounts } : { allow_promotion_codes: true }),
      // Stated explicitly rather than left to Stripe's default, because on a
      // free trial the amount due today is $0 and a card-less signup is the
      // difference between a trial that converts on day 8 and one that
      // silently expires into an unpayable invoice. Requiring the card up
      // front is also what makes the trial self-converting: nothing for the
      // member to come back and do.
      payment_method_collection: 'always',
      subscription_data: {
        ...(trialPeriodDays ? { trial_period_days: trialPeriodDays } : {}),
        metadata: { userId, planId, planName: plan.name, periodMonths: String(months), kind: 'membership', ...partnerMeta },
      },
      metadata: {
        userId, planId, planName: plan.name, periodMonths: String(months), kind: 'membership', ...partnerMeta,
        ...(trialPeriodDays ? { trialUsed: 'true' } : {}),
      },
      ...checkoutReturnParams({ embedded: !!embedded, appUrl }),
    });

    // Remember that this person reached checkout for this plan. The hourly
    // notifications job turns an intent that never became a membership into
    // one recovery email (lib/checkoutRecovery). Best effort: a failed write
    // here must never cost the sale that is one click away.
    try {
      const offer = describeCheckoutOffer({
        planName: plan.name,
        totalPrice,
        currency: plan.currency ?? 'USD',
        months,
        trialDays: trialPeriodDays ?? 0,
        trialPriceCents: trialFeeLineItem ? trialFeeLineItem.price_data.unit_amount : null,
      });
      await db.collection('users').doc(userId).set({
        checkoutIntent: {
          planId, planName: plan.name, months,
          amountLabel: offer.amountLabel, trialLabel: offer.trialLabel,
          startedAt: new Date(),
        },
      }, { merge: true });
    } catch (err) {
      console.warn('[plan-checkout] could not record checkout intent:', err instanceof Error ? err.message : err);
    }

    // An embedded session has a client_secret and no url; a hosted one the
    // reverse. The page keys off which one comes back.
    return embedded
      ? NextResponse.json({ clientSecret: session.client_secret })
      // The hosted page returns without a session id, so say now whether this
      // is a trial (ad reporting only, see lib/sale).
      : NextResponse.json({ url: session.url, trial: !!trialPeriodDays });
  } catch (err) {
    console.error('[plan-checkout] Stripe error:', err instanceof Error ? err.message : err);
    const msg = 'Could not start checkout right now. Try again in a moment.';
    console.error('[Stripe] plan-checkout error:', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
