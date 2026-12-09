import { NextRequest, NextResponse } from 'next/server';
import * as XLSX from 'xlsx';
import { requireAuth, isSystemAdmin } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const authOrResponse = await requireAuth(request);
  if (authOrResponse instanceof NextResponse) {
    return authOrResponse;
  }

  if (!isSystemAdmin(authOrResponse.user)) {
    return NextResponse.json(
      { message: 'Forbidden: Only System Admin can download team import templates.' },
      { status: 403 }
    );
  }

  const type = request.nextUrl.searchParams.get('type') === 'users' ? 'users' : 'managers';

  const rows =
    type === 'managers'
      ? [
          {
            name: 'Sanjay Verma',
            email: 'operations.head@company.com',
            phone: '+919800000001',
            password: 'Welcome@123',
            department: 'Admin',
            role: 'Operations Head',
            manager_email: '',
            can_send_campaigns: 1,
            status: 'active',
          },
          {
            name: 'Rahul Sharma',
            email: 'sales.manager@company.com',
            phone: '+919800000002',
            password: 'Welcome@123',
            department: 'Sales',
            role: 'Sales LM',
            manager_email: 'operations.head@company.com',
            can_send_campaigns: 1,
            status: 'active',
          },
        ]
      : [
          {
            name: 'Amit Kumar',
            email: 'amit.sales@company.com',
            phone: '+919800000004',
            password: 'Welcome@123',
            department: 'Sales',
            role: 'Sales Exec',
            manager_email: 'sales.manager@company.com',
            can_send_campaigns: 1,
            status: 'active',
          },
          {
            name: 'Neha Verma',
            email: 'neha.purchase@company.com',
            phone: '+919800000005',
            password: 'Welcome@123',
            department: 'Purchase',
            role: 'Purchase Exec',
            manager_email: 'purchase.manager@company.com',
            can_send_campaigns: 1,
            status: 'active',
          },
        ];

  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(rows);
  ws['!cols'] = [
    { wch: 22 },
    { wch: 30 },
    { wch: 16 },
    { wch: 16 },
    { wch: 14 },
    { wch: 18 },
    { wch: 30 },
    { wch: 18 },
    { wch: 12 },
  ];
  XLSX.utils.book_append_sheet(wb, ws, type === 'managers' ? 'Managers' : 'Users');

  const buf = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const filename =
    type === 'managers' ? 'managers_import_template.xlsx' : 'users_import_template.xlsx';

  return new NextResponse(buf, {
    status: 200,
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
    },
  });
}

