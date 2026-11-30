import { NextResponse } from 'next/server';

export async function GET() {
  const csvContent =
    'Name,Phone,Email,Company,Location,Tags,Group\n' +
    'Aarav Sharma,+919876543210,aarav@example.com,Sharma Tech,Mumbai,"VIP,HotLead",VIP Buyers\n' +
    'Priya Patel,+919812345678,priya@patelcorp.in,Patel Corp,Ahmedabad,"Hardware",Hardware Leads\n' +
    'Rohan Mehta,+919988776655,rohan@mehta.com,Mehta Enterprises,Delhi,"Wholesale",Payment Follow-ups\n' +
    'Ananya Sen,+919123456780,ananya@senindustries.com,Sen Industries,Kolkata,"KeyAccount",VIP Buyers\n';

  return new NextResponse(csvContent, {
    status: 200,
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': 'attachment; filename="whatsapp_contacts_template.csv"',
    },
  });
}
