export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getStripe, getStripeWebhookSecret } from '@/lib/stripe';
import { grantReferralReward, applyPendingReferralCredit, revokeReferralReward, revenueCatDeferrer, monthlyCents } from '@/lib/referralReward';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminApp, getAdminDb as getDb } from '@/lib/firebase-admin';
import { resolveAccountEmail } from '@/lib/accountEmail';
import { sendEmail, paymentFailedEmailHtml, trialChargeReminderEmailHtml } from '@/lib/email';
import { describeUpcomingCharge, trialReminderSubject } from '@/lib/trialReminder';
import type Stripe from 'stripe';
import { subscriptionGrantsAccess } from '@/lib/membership';
import { mirrorStripeEvent } from '@/lib/finance/sync';
import { partnerFromMetadata, lockAttribution, recordInvoiceCommission, recordClawback, chargeDetails } from '@/lib/partnersServer';

function getAdminDb() {
  const app = getAdminApp();
  if (!app) return null;
  return getDb(app);
}

import { setSubscriptionStatus as writeSubscriptionStatus, subscriptionPeriodEnd, fieldFromMetadata, type SubscriptionField } from '@/lib/stripeMembership';

/** Same writer the checkout return route uses; see lib/stripeMembership. */
async function setSubscriptionStatus(
  userId: string,
  field: SubscriptionField,
  status: 'active' | 'none',
  expiresAt?: Date,
  planId?: string,
  planName?: string,
  subscriptionId?: string,
  cancelAtPeriodEnd?: boolean,
  markTrialUsed?: boolean,
  eventCreated?: number,
) {
  const db = getAdminDb();
  if (!db) { console.error('[Stripe webhook] Admin DB not available'); return; }
  await writeSubscriptionStatus(db, userId, field, status, expiresAt, planId, planName, subscriptionId, cancelAtPeriodEnd, markTrialUsed, eventCreated, 'Stripe webhook');
}

export async function POST(req: NextRequest) {
  let event: Stripe.Event;

  // A request with NO stripe-signature header did not come from Stripe —
  // Stripe always sends one. It is our own smoke test (which asserts this
  // endpoint rejects unsigned calls) or an internet scanner, and logging it
  // at error level filled the log with "[Stripe webhook] Verification
  // failed" lines that looked like a billing outage and were nothing of the
  // kind. Rejected the same way, logged as the noise it is.
  const sig = req.headers.get('stripe-signature');
  if (!sig) {
    return NextResponse.json({ error: 'No stripe-signature header value was provided.' }, { status: 400 });
  }

  try {
    const body = await req.text();
    const stripe = await getStripe();
    event = stripe.webhooks.constructEvent(body, sig, await getStripeWebhookSecret());
  } catch (err) {
    // A signature that IS present but does not verify is worth shouting
    // about: it means the endpoint secret is wrong, which silently breaks
    // every subscription update until someone notices.
    const msg = err instanceof Error ? err.message : 'Webhook signature verification failed';
    console.error('[Stripe webhook] Signature did not verify — check STRIPE_WEBHOOK_SECRET:', msg);
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  // Stripe delivers at least once, and retries anything that isn't a 2xx —
  // including our own deliberate 500s. The handlers below are individually
  // idempotent (status overwrites, arrayUnion/arrayRemove, a cancel guarded
  // on not-already-canceled), with one exception that was reaching real
  // customers: invoice.payment_failed sends an email every time it runs, so
  // a retry meant a second "your payment failed" message. This ledger makes
  // the whole switch exactly-once, and stops the next handler anyone adds
  // from having to rediscover the problem.
  //
  // The marker is written only AFTER the handler succeeds, so a failed
  // attempt still earns its retry.
  const eventLedger = getAdminDb()?.collection('stripeEvents').doc(event.id);
  if (eventLedger) {
    try {
      if ((await eventLedger.get()).exists) {
        console.log(`[Stripe webhook] Duplicate delivery of ${event.id} (${event.type}) — already processed`);
        return NextResponse.json({ received: true, duplicate: true });
      }
    } catch (err) {
      // Can't read the ledger — fall through and handle it. Re-running an
      // idempotent handler is strictly better than dropping a real event.
      console.error('[Stripe webhook] Ledger read failed, processing anyway:', err);
    }
  }

  try {
    switch (event.type) {
      // ── User subscribes successfully ────────────────────────────────────
      case 'checkout.session.completed': {
        const session = event.data.object as Stripe.Checkout.Session;


        const userId = session.metadata?.userId;
        if (!userId) { console.warn('[Stripe webhook] checkout.session.completed: no userId in metadata'); break; }

        // One-time individual program purchase (not a subscription)
        if (session.metadata?.kind === 'program_purchase' && session.payment_status === 'paid') {
          const programId = session.metadata?.programId;
          if (programId) {
            const db = getAdminDb();
            if (db) {
              // set(merge), not update(): update() throws NOT_FOUND when the
              // user doc is gone, which turned a dead-letter case into three
              // days of Stripe retries — the same fix setSubscriptionStatus
              // already carries. A top-level array merges correctly.
              await db.collection('users').doc(userId).set({
                purchasedProgramIds: FieldValue.arrayUnion(programId),
              }, { merge: true });
              console.log(`[Stripe webhook] User ${userId} purchased program ${programId}`);
            }
          }
          break;
        }

        // For subscription mode, activation is confirmed via subscription.updated below.
        // But also activate here in case the subscription event fires first —
        // only once the subscription itself is actually active/trialing,
        // never just because mode is 'subscription'. `session.mode ===
        // 'subscription'` alone doesn't mean payment succeeded: a delayed
        // or failed initial charge (e.g. 3DS/SCA still pending) can still
        // fire checkout.session.completed with an incomplete subscription,
        // which would otherwise grant membership ahead of actual payment.
        if (session.payment_status === 'paid' || session.mode === 'subscription') {
          const stripe = await getStripe();
          const subId = session.subscription as string | null;
          let expiresAt: Date | undefined;
          let subActive = session.payment_status === 'paid';
          if (subId) {
            const sub = await stripe.subscriptions.retrieve(subId);
            expiresAt = subscriptionPeriodEnd(sub);
            subActive = subActive || sub.status === 'active' || sub.status === 'trialing';
          }
          if (subActive) {
            const planId = session.metadata?.planId;
            const planName = session.metadata?.planName;
            await setSubscriptionStatus(
              userId, fieldFromMetadata(session.metadata), 'active', expiresAt, planId, planName,
              subId ?? undefined, false,
              session.metadata?.trialUsed === 'true',
              event.created,
            );
            // Partner attribution becomes final the moment the member has a
            // live subscription. Idempotent inside (transaction on the user
            // doc), so a replayed event cannot count the member twice. Kept
            // out of the main path's failure modes: a problem here is logged,
            // never a reason to make Stripe retry a grant that already landed.
            const partner = partnerFromMetadata(session.metadata);
            if (partner) {
              const db = getAdminDb();
              if (db) await lockAttribution(db, { uid: userId, ...partner }).catch((err) => console.error('[Stripe webhook] partner lock failed:', err));
            }
          }
        }
        break;
      }

      // ── Subscription activated or renewed ───────────────────────────────
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.userId;
        if (!userId) { console.warn('[Stripe webhook] subscription event: no userId in metadata'); break; }

        // 'past_due' is Stripe still auto-retrying a failed renewal charge —
        // treated as still-active so a single declined card (expired card,
        // bank hiccup) doesn't instantly revoke a paying member's access.
        // This event fires alongside invoice.payment_failed on the very
        // first missed payment; that handler's own comment says "warn but
        // don't deactivate immediately" — this used to silently contradict
        // it by deactivating right here regardless. Real lapses still end
        // access via customer.subscription.deleted once Stripe's retries
        // are exhausted (status becomes 'unpaid'/'canceled'), same as today.
        const active = sub.status === 'active' || sub.status === 'trialing' || sub.status === 'past_due';
        const expiresAt = subscriptionPeriodEnd(sub);
        const planId = sub.metadata?.planId;
        const planName = sub.metadata?.planName;
        // News that THIS subscription is dead (unpaid, incomplete_expired) must
        // not end a membership it is not paying for: one the App Store or
        // Google Play now pays, or one held by a different, live subscription.
        // The same care customer.subscription.deleted and refunds already take.
        if (!active && fieldFromMetadata(sub.metadata) === 'membership') {
          const cur = (await getAdminDb()?.collection('users').doc(userId).get())?.data()?.membership as { source?: string; status?: string; expiresAt?: unknown; stripeSubscriptionId?: string } | undefined;
          if (subscriptionGrantsAccess(cur) && (cur?.source === 'google_play' || (!!cur?.stripeSubscriptionId && cur.stripeSubscriptionId !== sub.id))) {
            console.log(`[Stripe webhook] ${event.type}: ${sub.id} is ${sub.status}, but the membership is paid ${cur?.source === 'google_play' ? 'through the stores' : 'by another subscription'}; kept`);
            break;
          }
        }
        await setSubscriptionStatus(userId, fieldFromMetadata(sub.metadata), active ? 'active' : 'none', expiresAt, planId, planName, sub.id, sub.cancel_at_period_end, undefined, event.created);
        break;
      }

      // ── Subscription cancelled or lapsed ────────────────────────────────
      case 'customer.subscription.deleted': {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.userId;
        if (!userId) { console.warn('[Stripe webhook] subscription.deleted: no userId in metadata'); break; }
        // A member who moved to an in-app (Google Play) subscription must not
        // lose it when their old website subscription ends.
        if (fieldFromMetadata(sub.metadata) === 'membership') {
          const cur = (await getAdminDb()?.collection('users').doc(userId).get())?.data()?.membership as { source?: string; status?: string } | undefined;
          if (cur?.source === 'google_play' && cur.status === 'active') { console.log('[Stripe webhook] subscription.deleted: membership is paid via Google Play, kept'); break; }
        }
        await setSubscriptionStatus(userId, fieldFromMetadata(sub.metadata), 'none', undefined, undefined, undefined, undefined, undefined, undefined, event.created);
        break;
      }

      // ── Payment failed — warn but don't deactivate immediately ──────────
      // ── Invoice actually paid — renewal or recovery ─────────────────────
      // Renewals normally land through customer.subscription.updated, which
      // refreshes expiresAt, so this is redundancy rather than a hole. The
      // case it genuinely covers is recovery: a member whose card failed sits
      // in past_due (treated as still-active on purpose), updates their card,
      // Stripe retries and succeeds — and if the accompanying subscription
      // event is ever missed, their stored expiresAt stays stale until
      // MEMBERSHIP_GRACE_MS runs out and locks out somebody who has paid.
      //
      // Re-reads the subscription rather than trusting the invoice's own
      // period fields, so status and period end come from one source.
      case 'invoice.paid': {
        const invoice = event.data.object as Stripe.Invoice;
        const subId = (invoice as { subscription?: string | Stripe.Subscription }).subscription;
        const subscriptionId = typeof subId === 'string' ? subId : subId?.id;
        // One-off invoices (a program purchase) have no subscription and are
        // handled by checkout.session.completed — nothing to do here.
        if (!subscriptionId) break;
        const stripe = await getStripe();
        const sub = await stripe.subscriptions.retrieve(subscriptionId);
        const userId = sub.metadata?.userId;
        if (!userId) { console.warn('[Stripe webhook] invoice.paid: no userId in metadata'); break; }
        const active = sub.status === 'active' || sub.status === 'trialing' || sub.status === 'past_due';
        await setSubscriptionStatus(
          userId,
          fieldFromMetadata(sub.metadata),
          active ? 'active' : 'none',
          subscriptionPeriodEnd(sub),
          sub.metadata?.planId,
          sub.metadata?.planName,
          sub.id,
          sub.cancel_at_period_end,
          undefined,
          event.created,
        );
        // Referral reward: a month free for both sides on a referred
        // member's first real payment, and any credit parked for this member
        // applied now that they have a Stripe customer. Never allowed to
        // fail the renewal it rides on.
        {
          const rdb = getAdminDb();
          const customerId = typeof invoice.customer === 'string' ? invoice.customer : invoice.customer?.id ?? null;
          if (rdb) {
            try {
              await grantReferralReward(rdb, stripe, {
                memberUid: userId, memberCustomerId: customerId, paymentId: `stripe-${invoice.id}`,
                cents: (invoice.amount_paid ?? 0) > 0 ? monthlyCents(sub.items?.data?.[0]?.price) : null,
                currency: invoice.currency ?? 'usd', play: revenueCatDeferrer(process.env.REVENUECAT_SECRET_KEY),
              });
              await applyPendingReferralCredit(rdb, stripe, userId, customerId);
            } catch (err) {
              console.error('[Stripe webhook] referral reward failed for invoice', invoice.id, err);
            }
          }
        }
        // Partner commission: one ledger row per paid invoice, keyed by the
        // invoice id so a redelivery cannot pay twice. Computed from what
        // Stripe says was paid, minus Stripe's fee — never from anything the
        // partner or the member sent. A $0 invoice (trial) writes nothing.
        const partner = partnerFromMetadata(sub.metadata);
        if (partner && invoice.id && (invoice.amount_paid ?? 0) > 0) {
          const db = getAdminDb();
          if (db) {
            try {
              // The lock normally happens at checkout.session.completed; if
              // that event was missed, the first paid invoice locks instead.
              await lockAttribution(db, { uid: userId, ...partner });
              const details = await chargeDetails(stripe, invoice);
              await recordInvoiceCommission(db, {
                invoiceId: invoice.id, memberUid: userId, partnerId: partner.partnerId, partnerCode: partner.partnerCode,
                amountPaidCents: invoice.amount_paid ?? 0, currency: invoice.currency ?? 'usd', feeCents: details.feeCents,
                chargeId: details.chargeId, subscriptionId: sub.id, cardFingerprint: details.fingerprint, planName: sub.metadata?.planName ?? null,
              });
            } catch (err) {
              // Logged, not thrown: a commission row can be rebuilt from the
              // invoice later; a member's renewal must not be retried over it.
              console.error('[Stripe webhook] partner commission failed for invoice', invoice.id, err);
            }
          }
        }
        break;
      }

      // ── Stripe trial about to convert (fires ~3 days out) ───────────────
      // Under a Stripe-managed trial the app's own createdAt-anchored
      // "your trial ends in 2 days" mail is deliberately suppressed (see
      // notifications/process), because there is no such window to warn
      // about. Without this handler that left the card-up-front flow giving
      // NO notice at all before the first real charge — the surest way to
      // turn a converting trial into a chargeback, and in several
      // jurisdictions a notice requirement rather than a courtesy.
      case 'customer.subscription.trial_will_end': {
        const sub = event.data.object as Stripe.Subscription;
        const userId = sub.metadata?.userId;
        if (!userId) { console.warn('[Stripe webhook] trial_will_end: no userId in metadata'); break; }
        const db = getAdminDb();
        if (!db) break;
        const [userSnap, cfgSnap] = await Promise.all([
          db.collection('users').doc(userId).get(),
          db.collection('system').doc('config').get(),
        ]);
        const userEmail = await resolveAccountEmail(userId, userSnap.data()?.email as string | undefined);
        if (!userEmail) break;
        // Amount, cadence, date and plan come off the subscription itself —
        // the one source that cannot disagree with the charge Stripe will
        // make. The old version of this sent the FREE-trial template, which
        // said "free" to someone who had paid for the trial and named no
        // amount or date at all, which is precisely the email that produces
        // an "unrecognised charge" dispute three days later.
        const charge = describeUpcomingCharge(sub);
        const cfg = cfgSnap.data() ?? {};
        const appName = (cfg.appName as string) || 'Warfare Fitness';
        // logoUrl lives in the same config document appName came from, so the
        // email header gets the real logo for no extra read.
        const brand = { name: appName, logoUrl: (cfg.logoUrl as string) || null };
        const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://warfarefitness.com';
        // What the charge reads as on a bank statement. Configurable because
        // it is set in the Stripe dashboard, not here, and the two must match.
        const statementDescriptor = (cfg.statementDescriptor as string) || 'WARFAREFITNESS.COM';
        await sendEmail({
          kind: 'trialCharge',
          to: userEmail,
          subject: trialReminderSubject(charge),
          html: trialChargeReminderEmailHtml({
            name: userSnap.data()?.displayName?.split(' ')[0] || 'there',
            planName: charge.planName,
            chargeDate: charge.chargeDate,
            amountLabel: charge.amountLabel,
            cadence: charge.cadence,
            statementDescriptor,
            brand,
            appUrl,
          }),
        });
        console.log(`[Stripe webhook] trial_will_end: reminded user ${userId} — ${charge.amountLabel ?? 'unknown amount'} on ${charge.chargeDate}`);
        break;
      }

      case 'invoice.payment_failed': {
        const invoice = event.data.object as Stripe.Invoice;
        const subId = (invoice as { subscription?: string }).subscription;
        if (subId) {
          const stripe = await getStripe();
          const sub = await stripe.subscriptions.retrieve(subId);
          const userId = sub.metadata?.userId;
          if (userId) {
            console.warn(`[Stripe webhook] Payment failed for user ${userId} — subscription status: ${sub.status}`);
            const db = getAdminDb();
            if (db) {
              const [userSnap, cfgSnap] = await Promise.all([
                db.collection('users').doc(userId).get(),
                db.collection('system').doc('config').get(),
              ]);
              const userEmail = await resolveAccountEmail(userId, userSnap.data()?.email as string | undefined);
              // Stripe retries a failed renewal up to four times over a
              // dunning cycle and emits a DISTINCT payment_failed event each
              // time, so the event ledger (same id only) still let four
              // "your payment failed" emails through per invoice. One mail per
              // invoice: remember the last invoice we warned about.
              const alreadyWarned = !!invoice.id && userSnap.data()?.lastPaymentFailedInvoice === invoice.id;
              if (userEmail && !alreadyWarned) {
                const appName = (cfgSnap.data()?.appName as string) || 'Warfare Fitness';
                // logoUrl lives in the same config document appName came from, so the
                // email header gets the real logo for no extra read.
                const brand = { name: appName, logoUrl: (cfgSnap.data()?.logoUrl as string) || null };
                const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://warfarefitness.com';
                await sendEmail({
                  kind: 'paymentFailed',
                  to: userEmail,
                  subject: 'Payment failed — please update your billing info',
                  html: paymentFailedEmailHtml(userSnap.data()?.displayName?.split(' ')[0] || 'there', brand, appUrl),
                });
                if (invoice.id) {
                  await db.collection('users').doc(userId).set({ lastPaymentFailedInvoice: invoice.id }, { merge: true });
                }
              }
            }
          }
        }
        break;
      }

      // ── Refund or dispute — revoke whatever access that charge granted ──
      // Previously unhandled: a refunded or disputed charge left the buyer
      // with permanent access (subscription or one-time program purchase)
      // since nothing ever told the app the payment was reversed.
      case 'charge.refunded':
      case 'charge.dispute.created': {
        const charge = event.type === 'charge.dispute.created'
          ? (event.data.object as Stripe.Dispute).charge as string | Stripe.Charge
          : event.data.object as Stripe.Charge;
        const stripe = await getStripe();
        // Always a fresh retrieve with invoice expanded, even when the event
        // payload already embedded a full charge object — live testing found
        // the EMBEDDED charge.refunded event's object had `invoice: null`
        // despite the Dashboard clearly showing this exact charge tied to a
        // real invoice/subscription. Whatever API-version quirk causes that
        // (this account's events also show the newer `invoice_payment.*`
        // event family alongside classic `invoice.*` ones, suggesting an
        // in-progress Stripe migration), a live retrieve+expand is more
        // reliable than trusting whatever was embedded in the webhook body.
        const chargeId = typeof charge === 'string' ? charge : charge.id;
        const chargeObj = await stripe.charges.retrieve(chargeId, { expand: ['invoice'] });

        // A dispute is always treated as full-severity regardless of amount
        // (it's a fraud/risk signal, not a refund amount question), but a
        // plain refund only revokes access when the WHOLE charge was
        // refunded — chargeObj.refunded is Stripe's own "fully refunded"
        // flag, false for partial refunds. Without this gate, a small
        // partial refund issued for a billing dispute on one invoice would
        // fully kill an otherwise-still-paying, still-active membership.
        // Partner clawback, partial or full: reverses the same share of the
        // commission that the refunded amount is of the charge. Keyed by the
        // event id, so a retry cannot reverse twice.
        {
          const db = getAdminDb();
          if (db) {
            const refundedCents = event.type === 'charge.dispute.created'
              ? (event.data.object as Stripe.Dispute).amount
              : (chargeObj.amount_refunded ?? 0);
            const inv = (chargeObj as { invoice?: string | Stripe.Invoice | null }).invoice;
            const invId = typeof inv === 'string' ? inv : inv?.id ?? null;
            await recordClawback(db, {
              invoiceId: invId, chargeId: chargeObj.id, refundedCents, eventId: event.id,
              reason: event.type === 'charge.dispute.created' ? 'dispute' : 'refund',
            }).catch((err) => console.error('[Stripe webhook] partner clawback failed:', err));
          }
        }

        const isFullSeverity = event.type === 'charge.dispute.created' || chargeObj.refunded === true;
        // A refunded or disputed payment takes back any referral card credit
        // that member's payments earned (lib/referralReward).
        if (isFullSeverity) {
          const rdb = getAdminDb();
          const cus = typeof chargeObj.customer === 'string' ? chargeObj.customer : chargeObj.customer?.id;
          if (rdb && cus) await revokeReferralReward(rdb, stripe, cus).catch((err) => console.error('[Stripe webhook] referral reversal failed:', err));
        }
        if (!isFullSeverity) {
          console.log(`[Stripe webhook] Partial refund on charge ${chargeObj.id} — access not revoked`);
          break;
        }

        const piId = typeof chargeObj.payment_intent === 'string' ? chargeObj.payment_intent : chargeObj.payment_intent?.id;
        const piMetadata = piId ? (await stripe.paymentIntents.retrieve(piId)).metadata : chargeObj.metadata;

        if (piMetadata?.kind === 'program_purchase' && piMetadata.userId && piMetadata.programId) {
          const db = getAdminDb();
          if (db) {
            // set(merge), not update(): update() throws NOT_FOUND when the
            // account is gone, and a refund for a deleted account then cost
            // three days of Stripe retries. Same fix the grant path carries.
            await db.collection('users').doc(piMetadata.userId).set({
              purchasedProgramIds: FieldValue.arrayRemove(piMetadata.programId),
            }, { merge: true });
            console.log(`[Stripe webhook] Revoked program ${piMetadata.programId} from user ${piMetadata.userId} (${event.type})`);
          }
          break;
        }

        // Subscription-based charge — trace back to find which subscription/
        // user this charge belongs to. `invoice` is expanded above, so it's
        // already the full object when present — no second retrieve needed.
        const expandedInvoice = (chargeObj as { invoice?: string | Stripe.Invoice | null }).invoice;
        const invoice = expandedInvoice && typeof expandedInvoice === 'object' ? expandedInvoice : null;
        let subId = invoice ? (invoice as { subscription?: string | null }).subscription : null;

        // Live testing found charge.invoice comes back null even with an
        // explicit expand — this account's newer API version apparently
        // doesn't populate that relationship for these charges at all (not
        // a payload issue; a fresh retrieve+expand still returned null).
        // Falls back to the one thing every charge always has: its customer.
        if (!subId) {
          const customerId = typeof chargeObj.customer === 'string' ? chargeObj.customer : chargeObj.customer?.id;
          if (customerId) {
            const subs = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 10 });
            const nonCanceled = subs.data.filter((s) => s.status !== 'canceled');
            if (nonCanceled.length === 1) {
              subId = nonCanceled[0].id;
              console.log(`[Stripe webhook] ${event.type}: charge ${chargeObj.id} had no invoice — found subscription ${subId} via customer ${customerId} (only one live subscription)`);
            } else if (nonCanceled.length > 1) {
              // A customer can hold BOTH a membership and a coaching
              // subscription at once (see fieldFromMetadata above) — just
              // picking "most recent" here would risk cancelling the WRONG
              // one (e.g. refunding an old membership charge but cancelling
              // a newer, unrelated, still-paid-for coaching subscription).
              // Disambiguate for real: check each candidate subscription's
              // own invoice history for one whose charge actually matches.
              for (const candidate of nonCanceled) {
                const invoices = await stripe.invoices.list({ subscription: candidate.id, limit: 20 });
                const match = invoices.data.find((inv) => {
                  const invCharge = (inv as { charge?: string | Stripe.Charge | null }).charge;
                  const invChargeId = typeof invCharge === 'string' ? invCharge : invCharge?.id;
                  return invChargeId === chargeObj.id;
                });
                if (match) {
                  subId = candidate.id;
                  break;
                }
              }
              if (subId) {
                console.log(`[Stripe webhook] ${event.type}: charge ${chargeObj.id} — disambiguated to subscription ${subId} among ${nonCanceled.length} live subscriptions for customer ${customerId}`);
              } else {
                // Couldn't find a match anywhere — refuse to guess. Cancelling
                // the wrong one of two live subscriptions is worse than
                // leaving this event for manual follow-up.
                console.error(`[Stripe webhook] ${event.type}: charge ${chargeObj.id} — customer ${customerId} has ${nonCanceled.length} live subscriptions and none of their invoices matched this charge. Refusing to guess; needs manual review.`);
              }
            }
          }
        }

        if (!subId) {
          console.log(`[Stripe webhook] ${event.type}: charge ${chargeObj.id} — could not resolve a subscription to revoke`);
        }
        if (subId) {
          const sub = await stripe.subscriptions.retrieve(subId);
          const userId = sub.metadata?.userId;
          if (!userId) {
            console.log(`[Stripe webhook] ${event.type}: subscription ${subId} has no userId in metadata — nothing to revoke`);
          }
          if (userId) {
            const field = fieldFromMetadata(sub.metadata);
            // A refund of an old website charge must not end a membership
            // that Google Play is now paying for.
            const cur = field === 'membership'
              ? (await getAdminDb()?.collection('users').doc(userId).get())?.data()?.membership as { source?: string; status?: string } | undefined
              : undefined;
            if (!(cur?.source === 'google_play' && cur.status === 'active')) {
              await setSubscriptionStatus(userId, field, 'none', undefined, undefined, undefined, undefined, undefined, undefined, event.created);
            }
            // Firestore status alone doesn't stop Stripe from continuing
            // to bill this subscription — a refund/dispute is exactly the
            // moment we want that to stop, not just hide app access while
            // the card keeps getting charged every cycle.
            console.log(`[Stripe webhook] ${event.type}: subscription ${subId} current status is "${sub.status}" (cancel_at_period_end=${sub.cancel_at_period_end})`);
            if (sub.status !== 'canceled') {
              try {
                const cancelled = await stripe.subscriptions.cancel(subId);
                console.log(`[Stripe webhook] Cancel call returned status "${cancelled.status}" for subscription ${subId}`);
              } catch (cancelErr) {
                const msg = cancelErr instanceof Error ? cancelErr.message : String(cancelErr);
                console.error(`[Stripe webhook] Failed to cancel subscription ${subId} for user ${userId}: ${msg}`, cancelErr);
              }
            } else {
              console.log(`[Stripe webhook] Subscription ${subId} already canceled — skipping cancel call`);
            }
            console.log(`[Stripe webhook] Revoked ${field} for user ${userId} (${event.type})`);
          }
        }
        break;
      }

      // A won dispute doesn't undo anything automatically — the underlying
      // subscription was already hard-cancelled by charge.dispute.created
      // above, and there's no safe way to silently recreate a subscription
      // or grant access back without a fresh payment method/checkout. This
      // just surfaces it loudly so staff know to follow up manually instead
      // of the account quietly staying revoked forever with no record of
      // why it might now deserve reinstating.
      case 'charge.dispute.closed': {
        const dispute = event.data.object as Stripe.Dispute;
        if (dispute.status === 'won') {
          const chargeId = typeof dispute.charge === 'string' ? dispute.charge : dispute.charge?.id;
          console.error(`[Stripe webhook] Dispute WON (merchant) for charge ${chargeId} — access was previously revoked by charge.dispute.created and is NOT auto-restored. Manual review needed if this customer should be reinstated.`);
        }
        break;
      }

      default:
        // Unhandled event — safe to ignore
    }
  } catch (err) {
    // Return 500 so Stripe RETRIES. This used to swallow the error and
    // answer 200 "so Stripe doesn't retry unnecessarily", which quietly
    // made every handler failure permanent: a customer.subscription.deleted
    // arriving during a brief Firestore/admin-SDK blip was marked delivered
    // by Stripe and never resent, leaving membership.status 'active'
    // forever — full access, no subscription, and nothing anywhere that
    // reconciles it afterwards (membership.expiresAt is written but never
    // actually evaluated by any access check).
    //
    // Retrying is safe here: every handler is idempotent — setSubscriptionStatus
    // only overwrites fields, arrayUnion/arrayRemove are naturally
    // idempotent, and the refund/dispute path guards its cancel call on the
    // subscription not already being canceled. A duplicate delivery
    // re-applies the same end state rather than compounding.
    console.error('[Stripe webhook] Handler error — returning 500 so Stripe retries:', err);
    return NextResponse.json({ error: 'Handler failed' }, { status: 500 });
  }

  // Financial mirror (admin Finance screens). After the member-facing work,
  // never throws, and keyed by Stripe id so a redelivery is a no-op rewrite.
  {
    const fdb = getAdminDb();
    if (fdb) await mirrorStripeEvent(fdb, event);
  }

  // Marked only on success — see the ledger comment above.
  if (eventLedger) {
    await eventLedger.set({
      type: event.type,
      processedAt: FieldValue.serverTimestamp(),
      // Lets a TTL policy on stripeEvents.expiresAt sweep these; Stripe never
      // retries beyond ~3 days, so a 30-day window is generous.
      expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    }).catch((err) => console.error('[Stripe webhook] Ledger write failed:', err));
  }

  return NextResponse.json({ received: true });
}
