'use client';

import React, { useState, useEffect } from 'react';
import { api } from '@/lib/apiClient';
import { useAuth } from '@/context/AuthContext';
import { Plan, SubscriptionInfo } from '@/lib/types';
import { formatDateInAppTz } from '@/lib/dateFormat';
import {
  CreditCard,
  Check,
  Zap,
  ShieldCheck,
  Sparkles,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  Crown,
  Users,
  MessageSquare,
} from 'lucide-react';

export default function SubscriptionSettings() {
  const { tenant, refreshProfile } = useAuth();
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subscriptionInfo, setSubscriptionInfo] = useState<SubscriptionInfo | null>(null);
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'yearly'>('yearly');
  const [isLoading, setIsLoading] = useState(true);
  const [isSwitching, setIsSwitching] = useState<number | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadSubscriptionData();
  }, []);

  const loadSubscriptionData = async () => {
    setIsLoading(true);
    try {
      const [plansRes, currentRes] = await Promise.all([
        api.get('/subscription/plans'),
        api.get('/subscription/current'),
      ]);

      setPlans(plansRes || []);
      setSubscriptionInfo(currentRes || null);
      if (currentRes?.subscription?.billing_cycle) {
        setBillingCycle(currentRes.subscription.billing_cycle);
      }
    } catch (err) {
      console.error('Failed to load subscription data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSwitchPlan = async (targetPlan: Plan) => {
    setIsSwitching(targetPlan.id);
    setMessage(null);
    try {
      const res = await api.post('/subscription/switch', {
        plan_id: targetPlan.id,
        billing_cycle: billingCycle,
      });

      setMessage({
        type: 'success',
        text: res.message || `Switched to ${targetPlan.name} successfully!`,
      });

      await loadSubscriptionData();
      await refreshProfile();
    } catch (err: any) {
      setMessage({ type: 'error', text: err.message || 'Failed to switch subscription plan' });
    } finally {
      setIsSwitching(null);
    }
  };

  if (isLoading) {
    return (
      <div className="bg-white rounded-2xl p-8 border border-slate-200 text-center text-xs text-slate-400">
        Loading subscription and plan details...
      </div>
    );
  }

  const currentPlan = subscriptionInfo?.plan;
  const currentPlanId = currentPlan?.id;
  const currentBillingCycle = subscriptionInfo?.subscription?.billing_cycle || 'yearly';
  const isPremiumActive = currentPlan?.slug === 'premium' && subscriptionInfo?.subscription?.status === 'active';

  const usersLimit = subscriptionInfo?.usage?.users?.limit ?? 50;
  const contactsLimit = subscriptionInfo?.usage?.contacts?.limit ?? 50000;
  const currentUsers = subscriptionInfo?.usage?.users?.current ?? 1;
  const currentContacts = subscriptionInfo?.usage?.contacts?.current ?? 0;

  return (
    <div className="max-w-5xl space-y-8">
      {message && (
        <div
          className={`p-4 rounded-xl text-xs font-semibold flex items-center gap-2 ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
              : 'bg-rose-50 text-rose-800 border border-rose-200'
          }`}
        >
          {message.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
          )}
          <span>{message.text}</span>
        </div>
      )}

      {/* 1. Current Plan & Quota Usage Overview */}
      <div className="bg-white rounded-2xl p-6 border border-slate-200 shadow-sm relative overflow-hidden">
        {isPremiumActive && (
          <div className="absolute top-0 right-0 transform translate-x-8 translate-y-3 rotate-45 bg-gradient-to-r from-amber-500 to-emerald-500 text-white text-[9px] font-extrabold uppercase py-1 px-10 shadow-sm">
            Top Tier
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                Current Plan
              </span>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase bg-emerald-100 text-emerald-800 border border-emerald-200 flex items-center gap-1">
                <Crown className="w-3 h-3 text-emerald-700" />
                {subscriptionInfo?.plan?.name || 'Premium Plan'} — {subscriptionInfo?.subscription?.status || 'Active'}
              </span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 text-slate-700 capitalize">
                {currentBillingCycle} billing
              </span>
            </div>
            <h2 className="text-xl font-extrabold text-slate-900 mt-1">
              {subscriptionInfo?.plan?.name || 'Premium Plan'}
            </h2>
            {subscriptionInfo?.subscription?.ends_at && (
              <p className="text-xs text-slate-500 mt-0.5">
                Active through {formatDateInAppTz(subscriptionInfo.subscription.ends_at, { month: 'short', day: 'numeric', year: 'numeric' })}
              </p>
            )}
          </div>

          <div className="flex items-center gap-3">
            <div className="px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="text-[10px] text-slate-500 font-semibold uppercase">Team Seats</div>
              <div className="text-sm font-extrabold text-slate-800">
                {currentUsers} / {usersLimit >= 50 ? 'Unlimited' : usersLimit}
              </div>
            </div>

            <div className="px-4 py-2 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="text-[10px] text-slate-500 font-semibold uppercase">CRM Contacts</div>
              <div className="text-sm font-extrabold text-slate-800">
                {currentContacts} /{' '}
                {contactsLimit >= 50000 ? '50,000+' : contactsLimit.toLocaleString()}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Billing Cycle Toggle (Monthly vs Yearly 20% discount) */}
        <div className="mt-6 flex flex-col items-center justify-center space-y-2">
          <div className="inline-flex items-center p-1 bg-slate-100 rounded-2xl border border-slate-200">
            <button
              type="button"
              onClick={() => setBillingCycle('monthly')}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition ${
                billingCycle === 'monthly'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Monthly Billing
            </button>
            <button
              type="button"
              onClick={() => setBillingCycle('yearly')}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 ${
                billingCycle === 'yearly'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>Annual Billing</span>
              <span
                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                  billingCycle === 'yearly'
                    ? 'bg-white text-emerald-700'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                Save 20%
              </span>
            </button>
          </div>
          <p className="text-[11px] text-slate-500">
            Annual billing saves up to 20% across all tiers with instant team entitlement activation.
          </p>
        </div>
      </div>

      {/* 3. Three Plan Tier Cards: Free, Pro, Premium */}
      <div className="grid md:grid-cols-3 gap-6">
        {plans.map((plan) => {
          const isCurrent = plan.id === currentPlanId;
          const isPro = plan.slug === 'pro';
          const isPremium = plan.slug === 'premium';
          const isFree = plan.slug === 'free' || Number(plan.price_monthly) === 0;

          const displayPrice = isFree
            ? '0'
            : billingCycle === 'yearly'
            ? Math.round(plan.price_yearly / 12).toLocaleString()
            : Number(plan.price_monthly).toLocaleString();

          const annualTotal = Number(plan.price_yearly).toLocaleString();

          return (
            <div
              key={plan.id}
              className={`rounded-2xl p-6 transition-all relative flex flex-col justify-between ${
                isPremium
                  ? 'bg-gradient-to-b from-slate-900 via-slate-900 to-slate-950 text-white border-2 border-emerald-500 shadow-xl'
                  : isPro
                  ? 'bg-white border-2 border-emerald-300 shadow-md text-slate-900'
                  : 'bg-white border border-slate-200 shadow-sm text-slate-900'
              }`}
            >
              {isPremium && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-gradient-to-r from-emerald-500 to-teal-400 text-white font-extrabold text-[10px] uppercase tracking-wider px-3.5 py-0.5 rounded-full shadow-md flex items-center gap-1">
                  <Crown className="w-3 h-3" />
                  Maximum Access
                </div>
              )}

              {isPro && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-emerald-600 text-white font-extrabold text-[10px] uppercase tracking-wider px-3 py-0.5 rounded-full shadow-md">
                  Most Popular
                </div>
              )}

              <div>
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-base">{plan.name}</h3>
                  {isCurrent && (
                    <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                      Current Plan
                    </span>
                  )}
                </div>

                {/* Price */}
                <div className="mt-4 pb-4 border-b border-slate-100/20">
                  <div className="flex items-baseline gap-1">
                    <span className="text-3xl font-extrabold tracking-tight">₹{displayPrice}</span>
                    <span
                      className={`text-xs font-medium ${
                        isPremium ? 'text-slate-400' : 'text-slate-500'
                      }`}
                    >
                      {isFree ? '/ forever' : '/ month'}
                    </span>
                  </div>
                  {!isFree && billingCycle === 'yearly' && (
                    <div className={`text-[11px] font-semibold mt-1 ${isPremium ? 'text-emerald-400' : 'text-emerald-600'}`}>
                      Billed annually at ₹{annualTotal}/yr
                    </div>
                  )}
                </div>

                {/* Quotas */}
                <div className="py-4 space-y-2 text-xs">
                  <div className="flex items-center justify-between font-semibold">
                    <span className={isPremium ? 'text-slate-400' : 'text-slate-500'}>
                      Team Seats:
                    </span>
                    <span>{plan.max_users >= 50 ? 'Unlimited / 50+' : `${plan.max_users} Agent Seat`}</span>
                  </div>
                  <div className="flex items-center justify-between font-semibold">
                    <span className={isPremium ? 'text-slate-400' : 'text-slate-500'}>
                      CRM Contacts:
                    </span>
                    <span>{plan.max_contacts >= 50000 ? '50,000+' : plan.max_contacts.toLocaleString()} Contacts</span>
                  </div>
                  <div className="flex items-center justify-between font-semibold">
                    <span className={isPremium ? 'text-slate-400' : 'text-slate-500'}>
                      Monthly Limit:
                    </span>
                    <span>
                      {plan.max_messages >= 200000 ? 'Unlimited Cloud Messages' : `${plan.max_messages.toLocaleString()} msgs`}
                    </span>
                  </div>
                </div>

                {/* Feature Checklist */}
                <div className="pt-2 border-t border-slate-100/20 space-y-2.5">
                  <div
                    className={`text-[10px] font-bold uppercase tracking-wider ${
                      isPremium ? 'text-slate-400' : 'text-slate-400'
                    }`}
                  >
                    Included Features:
                  </div>
                  {plan.features?.map((feat, idx) => (
                    <div key={idx} className="flex items-start gap-2 text-xs">
                      <Check className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                      <span className={isPremium ? 'text-slate-200' : 'text-slate-700'}>
                        {feat}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Action Button */}
              <div className="mt-6 pt-4 border-t border-slate-100/20">
                {isCurrent ? (
                  <button
                    disabled
                    className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 cursor-default flex items-center justify-center gap-1.5"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Current Active Plan</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isSwitching === plan.id}
                    onClick={() => handleSwitchPlan(plan)}
                    className={`w-full py-2.5 px-4 rounded-xl text-xs font-bold transition flex items-center justify-center gap-1.5 shadow-sm ${
                      isPremium
                        ? 'bg-emerald-500 hover:bg-emerald-400 text-white'
                        : isPro
                        ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    <span>
                      {isSwitching === plan.id
                        ? 'Switching...'
                        : `Select ${plan.name}`}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
