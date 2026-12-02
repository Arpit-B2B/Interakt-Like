import { NextRequest, NextResponse } from 'next/server';
import { requireAuth, hasPermission, userCanAccessContact, userCanManageGroups } from '@/lib/server/auth';
import { query, queryOne, execute, toIsoString } from '@/lib/server/db';
import * as XLSX from 'xlsx';

export const dynamic = 'force-dynamic';

function cleanPhone(raw: string): { valid: boolean; formatted: string; error?: string } {
  if (!raw) return { valid: false, formatted: '', error: 'Phone number is missing' };
  const str = String(raw).trim();
  // Strip spaces, dashes, brackets, dots
  let cleaned = str.replace(/[\s\-\(\)\.]/g, '');

  // If starts with +, verify standard E.164
  if (cleaned.startsWith('+')) {
    const digits = cleaned.slice(1);
    if (!/^\d{7,15}$/.test(digits)) {
      return { valid: false, formatted: cleaned, error: 'Invalid international phone format (must have 7-15 digits after +)' };
    }
    return { valid: true, formatted: cleaned };
  }

  // If no +, verify digits
  if (/^\d{10,15}$/.test(cleaned)) {
    // If 10 digits and typical Indian mobile starting with 6-9, prefix +91 by default or prefix +
    if (cleaned.length === 10 && /^[6-9]/.test(cleaned)) {
      return { valid: true, formatted: `+91${cleaned}` };
    }
    return { valid: true, formatted: `+${cleaned}` };
  }

  return { valid: false, formatted: cleaned, error: 'Phone number must contain a valid country code and 7-15 digits' };
}

function normalizeKey(key: string): string {
  const k = key.toLowerCase().trim().replace(/[\_\-\s]+/g, '');
  if (k.includes('phone') || k.includes('mobile') || k.includes('whatsapp') || k === 'number') return 'phone';
  if (k.includes('name') && !k.includes('company') && !k.includes('group')) return 'name';
  if (k.includes('email') || k === 'mail') return 'email';
  if (k.includes('company') || k.includes('org') || k.includes('business')) return 'company';
  if (k.includes('city') || k.includes('location') || k.includes('state') || k.includes('country')) return 'location';
  if (k.includes('tag')) return 'tags';
  if (k.includes('group')) return 'group';
  return k;
}

export async function POST(request: NextRequest) {
  try {
    const authOrResponse = await requireAuth(request);
    if (authOrResponse instanceof NextResponse) {
      return authOrResponse;
    }

    const { user } = authOrResponse;
    if (!hasPermission(user, 'manage_contacts')) {
      return NextResponse.json(
        { message: 'Unauthorized: Permission "manage_contacts" required to import contacts.' },
        { status: 403 }
      );
    }

    const contentType = request.headers.get('content-type') || '';
    let rawRows: any[] = [];
    let isPreviewOnly = true;
    let updateExisting = false;
    let targetGroupId: number | null = null;

    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      isPreviewOnly = formData.get('preview_only') === 'true' || formData.get('execute') !== 'true';
      updateExisting = formData.get('update_existing') === 'true';
      const grpId = formData.get('target_group_id');
      if (grpId) targetGroupId = Number(grpId);

      if (!file) {
        return NextResponse.json({ message: 'No file uploaded.' }, { status: 422 });
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const firstSheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[firstSheetName];
      rawRows = XLSX.utils.sheet_to_json<any>(sheet, { defval: '' });
    } else {
      const body = await request.json();
      rawRows = Array.isArray(body.rows) ? body.rows : [];
      isPreviewOnly = body.preview_only !== false && body.execute !== true;
      updateExisting = body.update_existing === true;
      if (body.target_group_id) targetGroupId = Number(body.target_group_id);
    }

    if (rawRows.length === 0) {
      return NextResponse.json(
        { message: 'No records found in the uploaded file or data payload.' },
        { status: 422 }
      );
    }

    // Existing contacts lookup for duplicate detection in tenant
    const existingContacts = await query<{ id: number; phone: string; name: string }>(
      'SELECT id, phone, name FROM contacts WHERE tenant_id = ?',
      [user.tenant_id]
    );

    const existingByPhone = new Map<string, { id: number; name: string }>();
    for (const ec of existingContacts) {
      const cleaned = ec.phone.replace(/[\s\-\(\)\.]/g, '');
      existingByPhone.set(cleaned, { id: ec.id, name: ec.name });
    }

    const seenBatchPhones = new Set<string>();

    const validRecords: any[] = [];
    const duplicates: any[] = [];
    const errors: any[] = [];

    rawRows.forEach((row, idx) => {
      const rowNumber = idx + 2; // 1-based index plus header row
      const normalized: Record<string, string> = {};

      for (const [k, v] of Object.entries(row)) {
        normalized[normalizeKey(k)] = v != null ? String(v).trim() : '';
      }

      const name = normalized.name || '';
      const rawPhone = normalized.phone || '';
      const email = normalized.email || '';
      const company = normalized.company || '';
      const location = normalized.location || '';
      const tags = normalized.tags || '';
      const groupName = normalized.group || '';

      if (!name) {
        errors.push({
          row: rowNumber,
          name: '(empty)',
          phone: rawPhone,
          reason: 'Mandatory field "Name" is missing.',
        });
        return;
      }

      const phoneResult = cleanPhone(rawPhone);
      if (!phoneResult.valid) {
        errors.push({
          row: rowNumber,
          name,
          phone: rawPhone,
          reason: phoneResult.error || 'Invalid phone number format.',
        });
        return;
      }

      const cleanPhoneNum = phoneResult.formatted;

      // Duplicate check within uploaded file
      if (seenBatchPhones.has(cleanPhoneNum)) {
        duplicates.push({
          row: rowNumber,
          name,
          phone: cleanPhoneNum,
          reason: 'Duplicate phone number found within this upload file.',
        });
        return;
      }
      seenBatchPhones.add(cleanPhoneNum);

      // Duplicate check against existing DB records
      const existingDb = existingByPhone.get(cleanPhoneNum);
      if (existingDb) {
        duplicates.push({
          row: rowNumber,
          name,
          phone: cleanPhoneNum,
          existing_id: existingDb.id,
          existing_name: existingDb.name,
          reason: `Already exists in CRM as "${existingDb.name}".`,
        });

        if (updateExisting) {
          validRecords.push({
            rowNumber,
            name,
            phone: cleanPhoneNum,
            email,
            company,
            location,
            tags,
            groupName,
            isUpdate: true,
            existingId: existingDb.id,
          });
        }
        return;
      }

      validRecords.push({
        rowNumber,
        name,
        phone: cleanPhoneNum,
        email,
        company,
        location,
        tags,
        groupName,
        isUpdate: false,
      });
    });

    // If PREVIEW ONLY, return parsed analysis
    if (isPreviewOnly) {
      return NextResponse.json({
        preview: true,
        summary: {
          total_rows: rawRows.length,
          valid_count: validRecords.length,
          duplicate_count: duplicates.length,
          error_count: errors.length,
          ready_to_import: validRecords.length,
        },
        sample_valid: validRecords.slice(0, 5),
        duplicates: duplicates.slice(0, 20),
        errors: errors.slice(0, 20),
      });
    }

    // EXECUTE IMPORT
    let insertedCount = 0;
    let updatedCount = 0;
    const nowStr = new Date().toISOString().slice(0, 19).replace('T', ' ');

    // Cache existing tags and groups in tenant
    const existingTags = await query<{ id: number; name: string }>(
      'SELECT id, name FROM tags WHERE tenant_id = ?',
      [user.tenant_id]
    );
    const tagMap = new Map<string, number>(existingTags.map((t) => [t.name.toLowerCase(), t.id]));

    const allowGroups = userCanManageGroups(user);

    const existingGroups = allowGroups
      ? await query<{ id: number; name: string }>(
          'SELECT id, name FROM contact_groups WHERE tenant_id = ?',
          [user.tenant_id]
        )
      : [];
    const groupMap = new Map<string, number>(existingGroups.map((g) => [g.name.toLowerCase(), g.id]));

    for (const record of validRecords) {
      let contactId: number;

      if (record.isUpdate && record.existingId) {
        if (!(await userCanAccessContact(user, record.existingId))) {
          continue;
        }
        contactId = record.existingId;
        // Non-destructive update: update only fields that have values
        await execute(
          `UPDATE contacts
           SET email = COALESCE(NULLIF(?, ''), email),
               company = COALESCE(NULLIF(?, ''), company),
               location = COALESCE(NULLIF(?, ''), location),
               updated_at = NOW()
           WHERE id = ? AND tenant_id = ?`,
          [record.email, record.company, record.location, contactId, user.tenant_id]
        );
        updatedCount++;
      } else {
        const res = await execute(
          `INSERT INTO contacts (tenant_id, owner_id, created_by, name, phone, email, company, location, status, lead_score, lead_category, last_interaction_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'lead', 20, 'warm', NOW(), NOW(), NOW())`,
          [
            user.tenant_id,
            user.id,
            user.id,
            record.name,
            record.phone,
            record.email || null,
            record.company || null,
            record.location || null,
          ]
        );
        contactId = res.insertId;
        insertedCount++;
      }

      // Handle Tags
      if (record.tags) {
        const tagNames = record.tags
          .split(/[,;|]/)
          .map((t: string) => t.trim())
          .filter(Boolean);

        for (const tName of tagNames) {
          const lower = tName.toLowerCase();
          let tagId = tagMap.get(lower);
          if (!tagId) {
            const insTag = await execute(
              'INSERT INTO tags (tenant_id, name, color, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
              [user.tenant_id, tName, '#3B82F6']
            );
            tagId = insTag.insertId;
            tagMap.set(lower, tagId);
          }

          await execute(
            'INSERT IGNORE INTO contact_tags (tenant_id, contact_id, tag_id, created_at, updated_at) VALUES (?, ?, ?, NOW(), NOW())',
            [user.tenant_id, contactId, tagId]
          );
        }
      }

      // Handle Group assignment (only when user has Campaign & Group access)
      if (allowGroups) {
        let targetGid = targetGroupId;
        if (!targetGid && record.groupName) {
          const lowerGrp = record.groupName.toLowerCase();
          targetGid = groupMap.get(lowerGrp) || null;
          if (!targetGid) {
            const insGrp = await execute(
              'INSERT INTO contact_groups (tenant_id, name, description, color, created_at, updated_at) VALUES (?, ?, ?, ?, NOW(), NOW())',
              [user.tenant_id, record.groupName, 'Imported from contact CSV/XLSX', '#10B981']
            );
            targetGid = insGrp.insertId;
            groupMap.set(lowerGrp, targetGid);
          }
        }

        if (targetGid) {
          await execute(
            'INSERT IGNORE INTO contact_group_members (tenant_id, group_id, contact_id, created_at) VALUES (?, ?, ?, NOW())',
            [user.tenant_id, targetGid, contactId]
          );
        }
      }
    }

    return NextResponse.json({
      success: true,
      summary: {
        total_processed: rawRows.length,
        inserted_count: insertedCount,
        updated_count: updatedCount,
        duplicate_count: duplicates.length,
        error_count: errors.length,
      },
      message: `Successfully imported ${insertedCount} new contacts${
        updatedCount > 0 ? ` and updated ${updatedCount} existing contacts` : ''
      }.`,
    });
  } catch (error: any) {
    console.error('Import contacts error:', error);
    return NextResponse.json({ message: error.message || 'Server error during import.' }, { status: 500 });
  }
}
