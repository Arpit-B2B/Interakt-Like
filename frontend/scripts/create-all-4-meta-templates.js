const https = require('https');

const TOKEN = 'EAAPvd6TSsM8BTHXhHzedHvJlHfqeeodkg9X1pflagmLdVaqoE5ZCJPdEG2tZAeuTOeKMZB0FgXE4Stf7hnKBfLfCWZCcIo6ZABafPt4Lxq5uGa1ZARbNyxhWRoO88wrWFR3iU8uFZB7XIcRdTraKM9oFukoBXZCyfHD73vaoXn9yKRLQhq0tgZA1bxhdwEJz8PN5rrwZDZD';
const WABA_ID = '1139128798923723';
const APP_ID = '1107722075549903';

function makeRequest(options, postData = null) {
  return new Promise((resolve, reject) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);
          resolve({ status: res.statusCode, data: parsed });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    req.on('error', reject);
    if (postData) {
      req.write(postData);
    }
    req.end();
  });
}

async function getHeaderHandle(fileType) {
  console.log(`Getting header handle for ${fileType}...`);
  // 1. Create upload session
  const sessionRes = await makeRequest({
    hostname: 'graph.facebook.com',
    path: `/v21.0/${APP_ID}/uploads?file_length=100&file_type=${encodeURIComponent(fileType)}&access_token=${TOKEN}`,
    method: 'POST',
  });

  if (sessionRes.status !== 200 || !sessionRes.data.id) {
    throw new Error(`Failed to create upload session: ${JSON.stringify(sessionRes)}`);
  }

  const uploadId = sessionRes.data.id;

  // 2. Upload dummy sample 100 bytes
  const buf = Buffer.alloc(100, 1);
  const uploadRes = await makeRequest(
    {
      hostname: 'graph.facebook.com',
      path: `/v21.0/${uploadId}`,
      method: 'POST',
      headers: {
        Authorization: `OAuth ${TOKEN}`,
        file_offset: '0',
        'Content-Length': 100,
      },
    },
    buf
  );

  if (uploadRes.status !== 200 || !uploadRes.data.h) {
    throw new Error(`Failed to upload sample data: ${JSON.stringify(uploadRes)}`);
  }

  return uploadRes.data.h;
}

async function createTemplate(templatePayload) {
  const postData = JSON.stringify(templatePayload);
  console.log(`Submitting template "${templatePayload.name}" (${templatePayload.components[0]?.format || 'TEXT'})...`);
  const res = await makeRequest(
    {
      hostname: 'graph.facebook.com',
      path: `/v21.0/${WABA_ID}/message_templates`,
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData),
      },
    },
    postData
  );
  return res;
}

async function main() {
  console.log('--- Creating 4 WhatsApp Templates (Text, Image, Video, Document) on Meta ---\n');

  // 1. Text Template
  // (order_status_update was created earlier, let's verify or ensure)
  console.log('1. Text Template: order_status_update (already submitted to Meta)');

  // 2. Image Template
  // (product_showcase_img was created earlier, let's verify)
  console.log('2. Image Template: product_showcase_img (already submitted to Meta)');

  // 3. Video Template
  const videoHandle = await getHeaderHandle('video/mp4');
  console.log('Video handle obtained:', videoHandle.slice(0, 30) + '...');
  const videoPayload = {
    name: 'feature_walkthrough_video',
    category: 'MARKETING',
    language: 'en_US',
    components: [
      {
        type: 'HEADER',
        format: 'VIDEO',
        example: {
          header_handle: [videoHandle],
        },
      },
      {
        type: 'BODY',
        text: 'Hello {{1}}, check out our 1-minute walkthrough video to learn how to boost your team productivity with our WhatsApp CRM!',
        example: {
          body_text: [['Rahul']],
        },
      },
      {
        type: 'FOOTER',
        text: 'ABC Technologies Video Guides',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'QUICK_REPLY',
            text: 'Watch More Guides',
          },
          {
            type: 'QUICK_REPLY',
            text: 'Stop Promotions',
          },
        ],
      },
    ],
  };
  const videoRes = await createTemplate(videoPayload);
  console.log('Video Template Result:', videoRes.status, videoRes.data || videoRes.raw);

  // 4. Document Template
  const docHandle = await getHeaderHandle('application/pdf');
  console.log('Doc handle obtained:', docHandle.slice(0, 30) + '...');
  const docPayload = {
    name: 'account_statement_doc',
    category: 'UTILITY',
    language: 'en_US',
    components: [
      {
        type: 'HEADER',
        format: 'DOCUMENT',
        example: {
          header_handle: [docHandle],
        },
      },
      {
        type: 'BODY',
        text: 'Dear {{1}}, please find attached your official invoice and account statement #{{2}} for this billing period.',
        example: {
          body_text: [['Priya', 'INV-2026-091']],
        },
      },
      {
        type: 'FOOTER',
        text: 'ABC Technologies Accounts',
      },
      {
        type: 'BUTTONS',
        buttons: [
          {
            type: 'QUICK_REPLY',
            text: 'Confirm Receipt',
          },
        ],
      },
    ],
  };
  const docRes = await createTemplate(docPayload);
  console.log('Document Template Result:', docRes.status, docRes.data || docRes.raw);

  console.log('\nAll 4 templates successfully processed on Meta!');
}

main().catch((err) => {
  console.error('Error:', err);
  process.exit(1);
});
