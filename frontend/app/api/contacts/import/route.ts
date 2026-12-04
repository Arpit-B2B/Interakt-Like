import { NextRequest, NextResponse } from 'next/server';
import {
  requireAuth,
  userCanBulkImportContacts,
  userCanManageGroups,
} from '@/lib/server/auth';
import { query, queryOne, execute } from '@/lib/server/db';
import { normalizePhone } from '@/lib/server/contacts';
import { toUtcSqlDatetime } from '@/lib/timezone';
import * as XLSX from 'xlsx';

export const dynamic = 'force-dynamic';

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
    if (!userCanBulkImportContacts(user)) {
      return NextResponse.json(
        { message: 'Forbidden: Only System Admin has permission to bulk import contacts.' },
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

      if (!file || !(file instanceof File) || file.size === 0) {
        return NextResponse.json({ message: 'No file uploaded.' }, { status: 422 });
      }
      if (file.size > 10 * 1024 * 1024) {
        return NextResponse.json(
          { message: 'File exceeds the 10 MB bulk import limit.' },
          { status: 422 }
        );
      }

      const buffer = Buffer.from(await file.arrayBuffer());
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const firstSheetName = workbook.SheetNames[0];
      if (!firstSheetName) {
        return NextResponse.json({ message: 'Uploaded spreadsheet has no sheets.' }, { status: 422 });
      }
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

    // Existing contacts lookup for duplicate detection in tenant (normalized canonically)
    const existingContacts = await query<{ id: number; phone: string; name: string }>(
      'SELECT id, phone, name FROM contacts WHERE tenant_id = ?',
      [user.tenant_id]
    );

    const existingByPhone = new Map<string, { id: number; name: string }>();
    for (const ec of existingContacts) {
      const normDb = normalizePhone(ec.phone);
      const key = normDb.valid ? normDb.formatted : ec.phone.replace(/[\s\-\(\)\.]/g, '');
      existingByPhone.set(key, { id: ec.id, name: ec.name });
    }

    const seenBatchPhones = new Set<string>();

    const newRecords: any[] = [];
    const existingUpdateRecords: any[] = [];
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

      const phoneResult = normalizePhone(rawPhone);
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
          is_existing_db: false,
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
          is_existing_db: true,
          reason: `Already exists in CRM as "${existingDb.name}".`,
        });

        existingUpdateRecords.push({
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
        return;
      }

      newRecords.push({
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

    if (isPreviewOnly) {
      return NextResponse.json({
        preview: true,
        summary: {
          total_rows: rawRows.length,
          valid_count: newRecords.length,
          duplicate_count: duplicates.length,
          existing_duplicate_count: existingUpdateRecords.length,
          error_count: errors.length,
          ready_to_import:
            newRecords.length + (updateExisting ? existingUpdateRecords.length : 0),
        },
        sample_valid: newRecords.slice(0, 5),
        duplicates: duplicates.slice(0, 20),
        errors: errors.slice(0, 20),
      });
    }

    // EXECUTE IMPORT (System Admin only)
    const recordsToProcess = updateExisting
      ? [...newRecords, ...existingUpdateRecords]
      : newRecords;

    let insertedCount = 0;
    let updatedCount = 0;
    const nowStr = toUtcSqlDatetime();

    const existingTags = await query<{ id: number; name: string }>(
      'SELECT id, name FROM tags WHERE tenant_id = ?',
      [user.tenant_id]
    );
    const tagMap = new Map<string, number>(existingTags.map((t) => [t.name.toLowerCase(), t.id]));

    const allowGroups = userCanManageGroups(user);
    let validatedTargetGroupId: number | null = null;
    if (allowGroups && targetGroupId) {
      const grp = await queryOne<{ id: number }>(
        'SELECT id FROM contact_groups WHERE id = ? AND tenant_id = ? LIMIT 1',
        [targetGroupId, user.tenant_id]
      );
      if (grp) {
        validatedTargetGroupId = grp.id;
      }
    }

    const existingGroups = allowGroups
      ? await query<{ id: number; name: string }>(
          'SELECT id, name FROM contact_groups WHERE tenant_id = ?',
          [user.tenant_id]
        )
      : [];
    const groupMap = new Map<string, number>(existingGroups.map((g) => [g.name.toLowerCase(), g.id]));

    for (const record of recordsToProcess) {
      let contactId: number;

      if (record.isUpdate && record.existingId) {
        contactId = record.existingId;
        await execute(
          `UPDATE contacts
           SET email = COALESCE(NULLIF(?, ''), email),
               company = COALESCE(NULLIF(?, ''), company),
               location = COALESCE(NULLIF(?, ''), location),
               updated_at = ?
           WHERE id = ? AND tenant_id = ?`,
          [record.email, record.company, record.location, nowStr, contactId, user.tenant_id]
        );
        updatedCount++;
      } else {
        const res = await execute(
          `INSERT INTO contacts (tenant_id, owner_id, created_by, name, phone, email, company, location, status, lead_score, lead_category, last_interaction_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'lead', 20, 'warm', ?, ?, ?)`,
          [
            user.tenant_id,
            user.id,
            user.id,
            record.name,
            record.phone,
            record.email || null,
            record.company || null,
            record.location || null,
            nowStr,
            nowStr,
            nowStr,
          ]
        );
        contactId = res.insertId;
        insertedCount++;
      }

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
              'INSERT INTO tags (tenant_id, name, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
              [user.tenant_id, tName, '#3B82F6', nowStr, nowStr]
            );
            tagId = insTag.insertId;
            tagMap.set(lower, tagId);
          }

          await execute(
            'INSERT IGNORE INTO contact_tags (tenant_id, contact_id, tag_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?)',
            [user.tenant_id, contactId, tagId, nowStr, nowStr]
          );
        }
      }

      if (allowGroups) {
        let targetGid = validatedTargetGroupId;
        if (!targetGid && record.groupName) {
          const lowerGrp = record.groupName.toLowerCase();
          targetGid = groupMap.get(lowerGrp) || null;
          if (!targetGid) {
            const insGrp = await execute(
              'INSERT INTO contact_groups (tenant_id, name, description, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
              [user.tenant_id, record.groupName, 'Imported from contact CSV/XLSX', '#10B981', nowStr, nowStr]
            );
            targetGid = insGrp.insertId;
            groupMap.set(lowerGrp, targetGid);
          }
        }

        if (targetGid) {
          await execute(
            'INSERT IGNORE INTO contact_group_members (tenant_id, group_id, contact_id, created_at) VALUES (?, ?, ?, ?)',
            [user.tenant_id, targetGid, contactId, nowStr]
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
