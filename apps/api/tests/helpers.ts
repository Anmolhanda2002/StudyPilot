import type { Express } from 'express';
import mongoose, { type Types } from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach } from 'vitest';
import { createApp, type AppOptions } from '../src/app.js';
import { bootstrapPlatform } from '../src/db/bootstrap.js';
import { connectDatabase, disconnectDatabase } from '../src/db/connection.js';
import { hashPassword } from '../src/modules/auth/password.service.js';
import { OrganizationModel } from '../src/modules/organizations/organization.model.js';
import type { RoleKey } from '../src/modules/roles/permissions.constants.js';
import { invalidateRoleCache } from '../src/modules/roles/roles.service.js';
import { UserModel } from '../src/modules/users/user.model.js';

export const PASSWORD = 'Str0ngPassw0rd';

/** Connects to the per-file test database and resets all data before each test. */
export function useTestDatabase(): void {
  beforeAll(async () => {
    await connectDatabase();
    // Build every index up front so uniqueness constraints are enforced from the first test.
    await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  });

  beforeEach(async () => {
    const collections = await mongoose.connection.db!.collections();
    await Promise.all(collections.map((c) => c.deleteMany({})));
    invalidateRoleCache();
    await bootstrapPlatform();
  });

  afterAll(async () => {
    await mongoose.connection.db?.dropDatabase();
    await disconnectDatabase();
  });
}

export function buildApp(options?: AppOptions): Express {
  return createApp(options);
}

export async function defaultOrgId(): Promise<Types.ObjectId> {
  const org = await OrganizationModel.findOne({ isDefault: true }).lean();
  if (!org) throw new Error('default org missing');
  return org._id;
}

export async function createOrg(slug: string): Promise<Types.ObjectId> {
  const org = await OrganizationModel.create({ name: `Org ${slug}`, slug });
  return org._id;
}

let counter = 0;
export async function createUser(opts: {
  role?: RoleKey;
  organization?: Types.ObjectId;
  email?: string;
  status?: 'active' | 'disabled' | 'pending';
  password?: string;
} = {}) {
  counter += 1;
  const user = await UserModel.create({
    name: `Test User ${counter}`,
    email: opts.email ?? `user${counter}-${Date.now()}@example.com`,
    passwordHash: await hashPassword(opts.password ?? PASSWORD),
    role: opts.role ?? 'student',
    organization: opts.organization ?? (await defaultOrgId()),
    status: opts.status ?? 'active',
  });
  return user;
}

export interface Session {
  accessToken: string;
  refreshToken: string;
  userId: string;
}

/** Logs in as a mobile client so the refresh token is returned in the body. */
export async function login(app: Express, email: string, password = PASSWORD): Promise<Session> {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .set('X-Client-Type', 'mobile')
    .send({ email, password });
  if (res.status !== 200) {
    throw new Error(`login failed (${res.status}): ${JSON.stringify(res.body)}`);
  }
  return {
    accessToken: res.body.data.accessToken,
    refreshToken: res.body.data.refreshToken,
    userId: res.body.data.user.id,
  };
}

export async function createAndLogin(
  app: Express,
  opts: Parameters<typeof createUser>[0] = {},
) {
  const user = await createUser(opts);
  const session = await login(app, user.email);
  return { user, ...session };
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

export { waitForIdle } from '../src/infra/queue.js';

/** Builds a minimal, valid multi-page PDF with one line of text per page (correct xref offsets). */
export function makePdf(pages: string[]): Buffer {
  const objects: string[] = [];
  const pageIds = pages.map((_, i) => 4 + i * 2);
  objects[1] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[2] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`;
  objects[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>';
  pages.forEach((text, i) => {
    const pageId = pageIds[i]!;
    const lines = text.match(/.{1,80}(\s|$)/g) ?? [text];
    const ops = lines
      .map((l, j) => `BT /F1 11 Tf 40 ${780 - j * 14} Td (${l.trim().replace(/[()\\]/g, '\\$&')}) Tj ET`)
      .join('\n');
    objects[pageId] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${pageId + 1} 0 R >>`;
    objects[pageId + 1] = `<< /Length ${Buffer.byteLength(ops)} >>\nstream\n${ops}\nendstream`;
  });
  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  for (let id = 1; id < objects.length; id += 1) {
    offsets[id] = Buffer.byteLength(out);
    out += `${id} 0 obj\n${objects[id]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length}\n0000000000 65535 f \n`;
  for (let id = 1; id < objects.length; id += 1) out += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}
