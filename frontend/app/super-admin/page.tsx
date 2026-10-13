'use client';

import React, { useState, useEffect } from 'react';
import AppLayout from '@/components/layout/AppLayout';
import { api } from '@/lib/apiClient';
import { ShieldAlert, Building2, Users, MessageSquare, Power, CheckCircle2 } from 'lucide-react';

export default function SuperAdminPage() {
  const [stats, setStats] = useState<any>(null);
  const [tenants, setTenants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const fetchData = async () => {
    try {
      const [statsRes, tenantsRes] = await Promise.all([
        api.get('/super-admin/stats'),
        api.get('/super-admin/tenants'),
      ]);
      setStats(statsRes);
      setTenants(tenantsRes.data || []);
    } catch (err) {
      console.error('Super Admin fetch error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  const handleToggleStatus = async (tenantId: number, currentStatus: string) => {
    const nextStatus = currentStatus === 'active' ? 'suspended' : 'active';
    try {
      await api.put(`/super-admin/tenants/${tenantId}/status`, { status: nextStatus });
      fetchData();
    } catch (err: any) {
      alert(err.message || 'Failed to update tenant status');
    }
  };

  return (
    <AppLayout
      title="Platform Super Admin"
      subtitle="Operator view: Manage company tenants, subscription plans, and platform health"
    >
      <div className="space-y-6">
        {/* Metric Cards */}
        {stats && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
              <div className="p-3 bg-purple-50 text-purple-600 rounded-xl">
                <Building2 className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-slate-900">{stats.total_tenants}</div>
                <div className="text-xs text-slate-500 font-semibold uppercase">Total Company Tenants</div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
              <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
                <Users className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-slate-900">{stats.total_users}</div>
                <div className="text-xs text-slate-500 font-semibold uppercase">Active Platform Users</div>
              </div>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
              <div className="p-3 bg-blue-50 text-blue-600 rounded-xl">
                <MessageSquare className="w-6 h-6" />
              </div>
              <div>
                <div className="text-2xl font-black text-slate-900">{stats.total_messages_processed}</div>
                <div className="text-xs text-slate-500 font-semibold uppercase">Total Messages Processed</div>
              </div>
            </div>
          </div>
        )}

        {/* Tenant Table */}
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="p-5 border-b border-slate-100 flex items-center justify-between">
            <h3 className="font-bold text-slate-900 text-sm">Registered Customer Workspaces</h3>
            <span className="text-xs text-slate-400 font-medium">Customer chat privacy strictly isolated</span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-100 text-slate-500 uppercase text-[10px] font-semibold">
                <tr>
                  <th className="py-3 px-4">Company Name</th>
                  <th className="py-3 px-4">Industry</th>
                  <th className="py-3 px-4">Plan</th>
                  <th className="py-3 px-4">Users</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {tenants.map((t) => (
                  <tr key={t.id} className="hover:bg-slate-50">
                    <td className="py-3 px-4 font-bold text-slate-900">
                      {t.name}
                    </td>
                    <td className="py-3 px-4 text-slate-500">{t.industry || 'General'}</td>
                    <td className="py-3 px-4">
                      <span className="px-2 py-0.5 rounded-full font-bold text-[10px] bg-slate-100 text-slate-700">
                        {t.subscription?.plan?.name || 'Starter'}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-mono">{t.users_count || 1}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded-full font-bold text-[10px] capitalize ${
                          t.status === 'active'
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-rose-100 text-rose-800'
                        }`}
                      >
                        {t.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => handleToggleStatus(t.id, t.status)}
                        className={`px-3 py-1 rounded-lg text-xs font-bold transition ${
                          t.status === 'active'
                            ? 'bg-rose-50 text-rose-600 hover:bg-rose-100'
                            : 'bg-emerald-50 text-emerald-600 hover:bg-emerald-100'
                        }`}
                      >
                        {t.status === 'active' ? 'Suspend' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AppLayout>
  );
}