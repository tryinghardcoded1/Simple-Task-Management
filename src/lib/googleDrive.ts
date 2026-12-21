import type { ChecklistState, DriveFolderInfo, DriveProjectSummary } from '../types';
import { safeValidateState } from '../utils/checklist';

const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const FOLDER_MIME = 'application/vnd.google-apps.folder';
const PROJECTS_FOLDER_NAME = 'ClientCheck Projects';
const APP_PROP_TYPE = 'clientcheckType';
const APP_PROP_TITLE = 'clientcheckTitle';
const APP_PROP_OWNER_UID = 'clientcheckOwnerUid';

export class DriveAuthError extends Error {
  constructor(message = 'Your Google Drive session expired. Please sign in again.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

export class DriveAccessError extends Error {
  constructor(
    message = 'Access denied. You can only view and edit your own private projects.'
  ) {
    super(message);
    this.name = 'DriveAccessError';
  }
}

export class DriveApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'DriveApiError';
    this.status = status;
  }
}

interface DriveOwner {
  me?: boolean;
  emailAddress?: string;
}

interface DriveRawFile {
  id: string;
  name: string;
  modifiedTime?: string;
  size?: string;
  webViewLink?: string;
  shared?: boolean;
  trashed?: boolean;
  owners?: DriveOwner[];
  parents?: string[];
  appProperties?: Record<string, string>;
}

async function parseErrorMessage(res: Response, fallback: string): Promise<string> {
  try {
    const data = (await res.json()) as { error?: { message?: string } };
    if (data?.error?.message) return data.error.message;
  } catch {
    // Ignore non-JSON error body.
  }
  return fallback;
}

async function driveFetch(
  url: string,
  accessToken: string,
  init: RequestInit = {}
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${accessToken}`);

  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    const message = await parseErrorMessage(res, `Google Drive request failed (${res.status})`);
    throw new DriveApiError(message, res.status);
  }
  return res;
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function isOwnedAndPrivate(file: DriveRawFile, ownerUid: string): boolean {
  if (file.trashed) return false;
  if (file.shared === true) return false;
  if (!Array.isArray(file.owners) || !file.owners.some((o) => o.me === true)) {
    return false;
  }
  const taggedOwner = file.appProperties?.[APP_PROP_OWNER_UID];
  if (taggedOwner && taggedOwner !== ownerUid) {
    return false;
  }
  return true;
}

async function verifyFileOwnership(
  accessToken: string,
  fileId: string,
  ownerUid: string,
  expectedFolderId?: string
): Promise<DriveRawFile> {
  const params = new URLSearchParams({
    fields: 'id, name, shared, trashed, owners(me), parents, appProperties',
    supportsAllDrives: 'false',
  });
  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    accessToken
  );
  const meta = (await res.json()) as DriveRawFile;

  if (!isOwnedAndPrivate(meta, ownerUid)) {
    throw new DriveAccessError();
  }
  if (expectedFolderId && (!meta.parents || !meta.parents.includes(expectedFolderId))) {
    throw new DriveAccessError();
  }
  return meta;
}

export function toProjectFileName(title: string): string {
  const cleaned = title
    .trim()
    .replace(/[<>:"/\\|?*\x00-\x1F]+/g, '-')
    .replace(/\s+/g, ' ')
    .slice(0, 80);
  const base = cleaned || 'Untitled Client Checklist';
  return base.toLowerCase().endsWith('.json') ? base : `${base}.json`;
}

export function stripJsonExtension(name: string): string {
  return name.replace(/\.json$/i, '').trim() || 'Untitled Project';
}

function buildMultipartBody(
  metadata: Record<string, unknown>,
  jsonContent: string
): { body: string; contentType: string } {
  const boundary = `clientcheck_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const delimiter = `--${boundary}\r\n`;
  const closeDelimiter = `\r\n--${boundary}--`;
  const body =
    delimiter +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    JSON.stringify(metadata) +
    `\r\n${delimiter}` +
    'Content-Type: application/json; charset=UTF-8\r\n\r\n' +
    jsonContent +
    closeDelimiter;

  return {
    body,
    contentType: `multipart/related; boundary=${boundary}`,
  };
}

function toProjectSummary(file: DriveRawFile): DriveProjectSummary {
  return {
    id: file.id,
    name: file.name,
    title: file.appProperties?.[APP_PROP_TITLE]?.trim() || stripJsonExtension(file.name),
    modifiedTime: file.modifiedTime || new Date().toISOString(),
    size: file.size,
    webViewLink: file.webViewLink,
  };
}

export async function ensureProjectsFolder(
  accessToken: string,
  ownerUid: string
): Promise<DriveFolderInfo> {
  const escapedUid = escapeDriveQueryValue(ownerUid);

  // 1. Look strictly for this user's own private, unshared root folder tagged with their UID
  const taggedQuery =
    `mimeType = '${FOLDER_MIME}' and trashed = false and 'me' in owners and shared = false ` +
    `and appProperties has { key='${APP_PROP_TYPE}' and value='root-folder' } ` +
    `and appProperties has { key='${APP_PROP_OWNER_UID}' and value='${escapedUid}' }`;
  const taggedParams = new URLSearchParams({
    q: taggedQuery,
    spaces: 'drive',
    corpora: 'user',
    includeItemsFromAllDrives: 'false',
    supportsAllDrives: 'false',
    fields: 'files(id, name, webViewLink, shared, trashed, owners(me), appProperties)',
    pageSize: '5',
    orderBy: 'createdTime asc',
  });
  const taggedRes = await driveFetch(
    `${DRIVE_API_BASE}/files?${taggedParams.toString()}`,
    accessToken
  );
  const taggedData = (await taggedRes.json()) as { files?: DriveRawFile[] };
  const ownedTagged = (taggedData.files || []).filter((f) => isOwnedAndPrivate(f, ownerUid));
  if (ownedTagged.length > 0) {
    const f = ownedTagged[0];
    return { id: f.id, name: f.name, webViewLink: f.webViewLink };
  }

  // 2. Legacy fallback: unshared folder owned by this user in their own root without a different owner tag
  const nameQuery =
    `mimeType = '${FOLDER_MIME}' and trashed = false and 'me' in owners and shared = false ` +
    `and name = '${escapeDriveQueryValue(PROJECTS_FOLDER_NAME)}' and 'root' in parents`;
  const nameParams = new URLSearchParams({
    q: nameQuery,
    spaces: 'drive',
    corpora: 'user',
    includeItemsFromAllDrives: 'false',
    supportsAllDrives: 'false',
    fields: 'files(id, name, webViewLink, shared, trashed, owners(me), appProperties)',
    pageSize: '5',
  });
  const nameRes = await driveFetch(
    `${DRIVE_API_BASE}/files?${nameParams.toString()}`,
    accessToken
  );
  const nameData = (await nameRes.json()) as { files?: DriveRawFile[] };
  const ownedNamed = (nameData.files || []).filter((f) => isOwnedAndPrivate(f, ownerUid));
  if (ownedNamed.length > 0) {
    const f = ownedNamed[0];
    return { id: f.id, name: f.name, webViewLink: f.webViewLink };
  }

  // 3. Create a brand-new private folder owned strictly by this user in their Drive root
  const createParams = new URLSearchParams({
    fields: 'id, name, webViewLink',
    supportsAllDrives: 'false',
  });
  const createRes = await driveFetch(
    `${DRIVE_API_BASE}/files?${createParams.toString()}`,
    accessToken,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: PROJECTS_FOLDER_NAME,
        mimeType: FOLDER_MIME,
        parents: ['root'],
        description: 'Private projects and task checklists stored by ClientCheck.',
        appProperties: {
          [APP_PROP_TYPE]: 'root-folder',
          [APP_PROP_OWNER_UID]: ownerUid,
        },
      }),
    }
  );
  const created = (await createRes.json()) as DriveRawFile;
  return { id: created.id, name: created.name, webViewLink: created.webViewLink };
}

export async function listProjectFiles(
  accessToken: string,
  folderId: string,
  ownerUid: string
): Promise<DriveProjectSummary[]> {
  // Verify the folder itself is owned by and private to this user
  await verifyFileOwnership(accessToken, folderId, ownerUid);

  const q =
    `'${escapeDriveQueryValue(folderId)}' in parents and trashed = false ` +
    `and mimeType != '${FOLDER_MIME}' and 'me' in owners and shared = false`;
  const params = new URLSearchParams({
    q,
    spaces: 'drive',
    corpora: 'user',
    includeItemsFromAllDrives: 'false',
    supportsAllDrives: 'false',
    fields:
      'files(id, name, modifiedTime, size, webViewLink, shared, trashed, owners(me), appProperties)',
    orderBy: 'modifiedTime desc',
    pageSize: '100',
  });
  const res = await driveFetch(`${DRIVE_API_BASE}/files?${params.toString()}`, accessToken);
  const data = (await res.json()) as { files?: DriveRawFile[] };
  const files = data.files || [];
  return files
    .filter(
      (f) =>
        isOwnedAndPrivate(f, ownerUid) &&
        (f.name.toLowerCase().endsWith('.json') || f.appProperties?.[APP_PROP_TYPE] === 'project')
    )
    .map(toProjectSummary);
}

export async function readProjectFile(
  accessToken: string,
  fileId: string,
  ownerUid: string,
  expectedFolderId: string
): Promise<ChecklistState> {
  // Double-check ownership, unshared privacy, folder membership, and UID tag before downloading
  await verifyFileOwnership(accessToken, fileId, ownerUid, expectedFolderId);

  const res = await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=false`,
    accessToken
  );
  const raw: unknown = await res.json();
  const valid = safeValidateState(raw);
  if (!valid) {
    throw new DriveApiError(
      'This Google Drive file is not in a valid ClientCheck checklist format.',
      422
    );
  }
  return valid;
}

export async function createProjectFile(
  accessToken: string,
  folderId: string,
  ownerUid: string,
  state: ChecklistState
): Promise<DriveProjectSummary> {
  await verifyFileOwnership(accessToken, folderId, ownerUid);

  const normalizedTitle = state.title.trim() || 'Untitled Client Checklist';
  const payload = JSON.stringify(
    {
      title: normalizedTitle,
      tasks: state.tasks,
      updatedAt: new Date().toISOString(),
    },
    null,
    2
  );
  const metadata = {
    name: toProjectFileName(normalizedTitle),
    mimeType: 'application/json',
    parents: [folderId],
    description: 'Private ClientCheck project checklist and task comments.',
    appProperties: {
      [APP_PROP_TYPE]: 'project',
      [APP_PROP_TITLE]: normalizedTitle.slice(0, 120),
      [APP_PROP_OWNER_UID]: ownerUid,
    },
  };
  const { body, contentType } = buildMultipartBody(metadata, payload);
  const params = new URLSearchParams({
    uploadType: 'multipart',
    supportsAllDrives: 'false',
    fields: 'id, name, modifiedTime, size, webViewLink, appProperties',
  });
  const res = await driveFetch(`${DRIVE_UPLOAD_BASE}/files?${params.toString()}`, accessToken, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body,
  });
  const created = (await res.json()) as DriveRawFile;
  return toProjectSummary(created);
}

export async function updateProjectFile(
  accessToken: string,
  fileId: string,
  ownerUid: string,
  expectedFolderId: string,
  state: ChecklistState
): Promise<DriveProjectSummary> {
  // Confirm ownership and privacy before modifying any file
  await verifyFileOwnership(accessToken, fileId, ownerUid, expectedFolderId);

  const normalizedTitle = state.title.trim() || 'Untitled Client Checklist';
  const payload = JSON.stringify(
    {
      title: normalizedTitle,
      tasks: state.tasks,
      updatedAt: new Date().toISOString(),
    },
    null,
    2
  );
  const metadata = {
    name: toProjectFileName(normalizedTitle),
    appProperties: {
      [APP_PROP_TYPE]: 'project',
      [APP_PROP_TITLE]: normalizedTitle.slice(0, 120),
      [APP_PROP_OWNER_UID]: ownerUid,
    },
  };
  const { body, contentType } = buildMultipartBody(metadata, payload);
  const params = new URLSearchParams({
    uploadType: 'multipart',
    supportsAllDrives: 'false',
    fields: 'id, name, modifiedTime, size, webViewLink, appProperties',
  });
  const res = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(fileId)}?${params.toString()}`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': contentType },
      body,
    }
  );
  const updated = (await res.json()) as DriveRawFile;
  return toProjectSummary(updated);
}

export async function trashProjectFile(
  accessToken: string,
  fileId: string,
  ownerUid: string,
  expectedFolderId: string
): Promise<void> {
  // Confirm ownership and privacy before trashing any file
  await verifyFileOwnership(accessToken, fileId, ownerUid, expectedFolderId);

  await driveFetch(
    `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?supportsAllDrives=false`,
    accessToken,
    {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trashed: true }),
    }
  );
}

export function formatFileSize(bytes?: string): string {
  if (!bytes) return '';
  const num = Number(bytes);
  if (!Number.isFinite(num) || num <= 0) return '';
  if (num < 1024) return `${num} B`;
  const kb = num / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 10 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(1)} MB`;
}
