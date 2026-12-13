import crypto from 'node:crypto';

export interface CloudStatus {
  firebaseConfigured: boolean;
  gcsConfigured: boolean;
  projectId: string | null;
  bucketName: string | null;
}

export function getGoogleCloudStatus(): CloudStatus {
  const projectId = process.env.FIREBASE_PROJECT_ID || null;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL || null;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY || null;
  const bucketName = process.env.GCS_BUCKET_NAME || null;

  return {
    firebaseConfigured: Boolean(projectId && clientEmail && privateKey),
    gcsConfigured: Boolean(bucketName && clientEmail && privateKey),
    projectId,
    bucketName,
  };
}

// Create Google Service Account JWT to authenticate against Firestore / GCS REST APIs without heavy SDK overhead
async function fetchGcpAccessToken(scope: string): Promise<string> {
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!clientEmail || !privateKeyRaw) {
    throw new Error('Firebase/GCP service account credentials are not configured.');
  }

  const now = Math.floor(Date.now() / 1000);
  const b64url = (v: unknown) =>
    Buffer.from(JSON.stringify(v)).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

  const header = b64url({ alg: 'RS256', typ: 'JWT' });
  const claim = b64url({
    iss: clientEmail,
    scope,
    aud: 'https://oauth2.googleapis.com/token',
    iat: now,
    exp: now + 3600,
  });

  const sign = crypto.createSign('RSA-SHA256');
  sign.update(`${header}.${claim}`);
  const signature = sign.sign(privateKeyRaw).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
  const assertion = `${header}.${claim}.${signature}`;

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });
  if (!resp.ok) throw new Error(`GCP token error: ${resp.status}`);
  const data = (await resp.json()) as { access_token: string };
  return data.access_token;
}

export async function syncDocumentToFirestore(
  collection: string,
  docId: string,
  fields: Record<string, string | number | boolean>,
): Promise<{ synced: boolean; reason?: string }> {
  const status = getGoogleCloudStatus();
  if (!status.firebaseConfigured || !status.projectId) {
    return { synced: false, reason: 'Firebase/Firestore not configured' };
  }

  const token = await fetchGcpAccessToken('https://www.googleapis.com/auth/datastore');
  const firestoreFields: Record<string, Record<string, unknown>> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === 'boolean') firestoreFields[k] = { booleanValue: v };
    else if (typeof v === 'number') firestoreFields[k] = { doubleValue: v };
    else firestoreFields[k] = { stringValue: String(v) };
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(status.projectId)}/databases/(default)/documents/${encodeURIComponent(collection)}/${encodeURIComponent(docId)}`;
  const resp = await fetch(url, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: firestoreFields }),
  });

  return resp.ok ? { synced: true } : { synced: false, reason: `Firestore HTTP ${resp.status}` };
}

export async function uploadObjectToGcs(
  objectName: string,
  mimeType: string,
  contentBase64: string,
): Promise<{ uploaded: boolean; gsUri?: string; reason?: string }> {
  const status = getGoogleCloudStatus();
  if (!status.gcsConfigured || !status.bucketName) {
    return { uploaded: false, reason: 'GCS_BUCKET_NAME not configured' };
  }

  const token = await fetchGcpAccessToken('https://www.googleapis.com/auth/devstorage.read_write');
  const buf = Buffer.from(contentBase64, 'base64');
  const url = `https://storage.googleapis.com/upload/storage/v1/b/${encodeURIComponent(status.bucketName)}/o?uploadType=media&name=${encodeURIComponent(objectName)}`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': mimeType },
    body: buf,
  });

  return resp.ok
    ? { uploaded: true, gsUri: `gs://${status.bucketName}/${objectName}` }
    : { uploaded: false, reason: `GCS HTTP ${resp.status}` };
}
