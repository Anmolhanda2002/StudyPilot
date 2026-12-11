import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { Types } from 'mongoose';
import { ExaminationModel, ExamCategoryModel } from '../src/modules/examinations/examination.models.js';
import { UserModel } from '../src/modules/users/user.model.js';
import {
  PASSWORD,
  bearer,
  buildApp,
  createAndLogin,
  createOrg,
  createUser,
  defaultOrgId,
  login,
  useTestDatabase,
} from './helpers.js';

useTestDatabase();
const app = buildApp();

/** Two tenants, each with an admin, an instructor and a student, plus a platform super admin. */
async function world() {
  const orgA = await createOrg('org-a');
  const orgB = await createOrg('org-b');
  const superAdmin = await createAndLogin(app, { role: 'super_admin', organization: await defaultOrgId() });
  const adminA = await createAndLogin(app, { role: 'admin', organization: orgA });
  const adminB = await createAndLogin(app, { role: 'admin', organization: orgB });
  const instructorA = await createAndLogin(app, { role: 'instructor', organization: orgA });
  const studentA = await createAndLogin(app, { role: 'student', organization: orgA });
  const studentB = await createAndLogin(app, { role: 'student', organization: orgB });
  return { orgA, orgB, superAdmin, adminA, adminB, instructorA, studentA, studentB };
}

let w: Awaited<ReturnType<typeof world>>;
beforeEach(async () => {
  w = await world();
});

describe('permission enforcement', () => {
  it('denies students and instructors access to user administration', async () => {
    for (const actor of [w.studentA, w.instructorA]) {
      const res = await request(app).get('/api/v1/users').set(bearer(actor.accessToken));
      expect(res.status).toBe(403);
      expect(res.body.error.code).toBe('FORBIDDEN');
    }
  });

  it('scopes admin user lists to their own organization', async () => {
    const res = await request(app).get('/api/v1/users?limit=100').set(bearer(w.adminA.accessToken));
    expect(res.status).toBe(200);
    const orgs = new Set(res.body.data.map((u: { organization: string }) => u.organization));
    expect([...orgs]).toEqual([String(w.orgA)]);
    expect(res.body.meta.pagination).toMatchObject({ page: 1, total: 3 });
  });

  it('ignores an admin trying to widen scope with ?organization=', async () => {
    const res = await request(app)
      .get(`/api/v1/users?organization=${String(w.orgB)}`)
      .set(bearer(w.adminA.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.data.every((u: { organization: string }) => u.organization === String(w.orgA))).toBe(true);
  });

  it('lets super admins see and filter all organizations', async () => {
    const all = await request(app).get('/api/v1/users?limit=100').set(bearer(w.superAdmin.accessToken));
    expect(all.body.meta.pagination.total).toBe(6);
    const onlyB = await request(app)
      .get(`/api/v1/users?organization=${String(w.orgB)}`)
      .set(bearer(w.superAdmin.accessToken));
    expect(onlyB.body.meta.pagination.total).toBe(2);
  });

  it('supports search, filters and sorting', async () => {
    const res = await request(app)
      .get('/api/v1/users?role=student&sort=-createdAt&search=test')
      .set(bearer(w.adminA.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0].role).toBe('student');
  });
});

describe('tenant isolation (IDOR)', () => {
  it('returns 404 for users in another organization', async () => {
    const target = String(w.studentB.user._id);
    const get = await request(app).get(`/api/v1/users/${target}`).set(bearer(w.adminA.accessToken));
    expect(get.status).toBe(404);
    const patch = await request(app)
      .patch(`/api/v1/users/${target}`)
      .set(bearer(w.adminA.accessToken))
      .send({ status: 'disabled' });
    expect(patch.status).toBe(404);
    const del = await request(app).delete(`/api/v1/users/${target}`).set(bearer(w.adminA.accessToken));
    expect(del.status).toBe(404);
    expect((await UserModel.findById(target).lean())?.status).toBe('active');
  });

  it('treats malformed ids as not found', async () => {
    const res = await request(app).get('/api/v1/users/not-an-id').set(bearer(w.adminA.accessToken));
    expect(res.status).toBe(422);
  });
});

describe('user management rules', () => {
  it('lets admins create instructors and students in their own organization', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set(bearer(w.adminA.accessToken))
      .send({ name: 'New Teacher', email: 'teacher@example.com', password: PASSWORD, role: 'instructor' });
    expect(res.status).toBe(201);
    expect(res.body.data.organization).toBe(String(w.orgA));
    await login(app, 'teacher@example.com');
  });

  it('prevents admins from granting admin or super_admin roles', async () => {
    for (const role of ['admin', 'super_admin']) {
      const res = await request(app)
        .post('/api/v1/users')
        .set(bearer(w.adminA.accessToken))
        .send({ name: 'Nope', email: `${role}@example.com`, password: PASSWORD, role });
      expect(res.status).toBe(403);
    }
  });

  it('prevents admins from creating users in another organization', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set(bearer(w.adminA.accessToken))
      .send({
        name: 'Sneaky',
        email: 'sneaky@example.com',
        password: PASSWORD,
        role: 'student',
        organization: String(w.orgB),
      });
    expect(res.status).toBe(403);
  });

  it('lets super admins create admins in any organization', async () => {
    const res = await request(app)
      .post('/api/v1/users')
      .set(bearer(w.superAdmin.accessToken))
      .send({
        name: 'Org B Admin',
        email: 'adminb2@example.com',
        password: PASSWORD,
        role: 'admin',
        organization: String(w.orgB),
      });
    expect(res.status).toBe(201);
    expect(res.body.data.organization).toBe(String(w.orgB));
  });

  it('prevents managing peers or yourself', async () => {
    const peer = await createUser({ role: 'admin', organization: w.orgA });
    const peerRes = await request(app)
      .patch(`/api/v1/users/${String(peer._id)}`)
      .set(bearer(w.adminA.accessToken))
      .send({ status: 'disabled' });
    expect(peerRes.status).toBe(403);

    const selfRes = await request(app)
      .patch(`/api/v1/users/${w.adminA.userId}`)
      .set(bearer(w.adminA.accessToken))
      .send({ role: 'super_admin' });
    expect(selfRes.status).toBe(403);
  });

  it('applies role changes immediately, without a new login', async () => {
    await request(app)
      .patch(`/api/v1/users/${w.studentA.userId}`)
      .set(bearer(w.adminA.accessToken))
      .send({ role: 'instructor' })
      .expect(200);
    const me = await request(app).get('/api/v1/auth/me').set(bearer(w.studentA.accessToken));
    expect(me.body.data.role).toBe('instructor');
    expect(me.body.data.permissions).toContain('questions:manage');
  });

  it('disabling a user ends their sessions immediately', async () => {
    await request(app)
      .patch(`/api/v1/users/${w.studentA.userId}`)
      .set(bearer(w.adminA.accessToken))
      .send({ status: 'disabled' })
      .expect(200);
    await request(app).get('/api/v1/auth/me').set(bearer(w.studentA.accessToken)).expect(401);
    await request(app)
      .post('/api/v1/auth/refresh')
      .set('X-Client-Type', 'mobile')
      .send({ refreshToken: w.studentA.refreshToken })
      .expect(401);
  });

  it('soft-deletes and anonymises users, freeing the email for re-registration', async () => {
    const email = w.studentA.user.email;
    await request(app)
      .delete(`/api/v1/users/${w.studentA.userId}`)
      .set(bearer(w.adminA.accessToken))
      .expect(200);

    const raw = await UserModel.findById(w.studentA.userId).setOptions({ withDeleted: true }).lean();
    expect((raw as { deletedAt?: Date } | null)?.deletedAt).toBeInstanceOf(Date);
    expect(raw?.email).toMatch(/@deleted\.invalid$/);
    expect(await UserModel.findById(w.studentA.userId).lean()).toBeNull();

    await request(app).get('/api/v1/auth/me').set(bearer(w.studentA.accessToken)).expect(401);
    await request(app)
      .post('/api/v1/auth/register')
      .send({ name: 'Back Again', email, password: PASSWORD })
      .expect(201);
  });
});

describe('roles & permissions API', () => {
  it('lets super admins change role permissions, effective immediately', async () => {
    const before = await request(app).get('/api/v1/auth/me').set(bearer(w.studentA.accessToken));
    expect(before.body.data.permissions).toContain('ai:use');

    const roles = await request(app).get('/api/v1/roles').set(bearer(w.superAdmin.accessToken));
    const student = roles.body.data.find((r: { key: string }) => r.key === 'student');
    const without = student.permissions.filter((p: string) => p !== 'ai:use');

    await request(app)
      .patch('/api/v1/roles/student')
      .set(bearer(w.superAdmin.accessToken))
      .send({ permissions: without })
      .expect(200);

    const after = await request(app).get('/api/v1/auth/me').set(bearer(w.studentA.accessToken));
    expect(after.body.data.permissions).not.toContain('ai:use');
  });

  it('protects the super_admin role and rejects unknown permissions', async () => {
    await request(app)
      .patch('/api/v1/roles/super_admin')
      .set(bearer(w.superAdmin.accessToken))
      .send({ permissions: [] })
      .expect(400);
    await request(app)
      .patch('/api/v1/roles/student')
      .set(bearer(w.superAdmin.accessToken))
      .send({ permissions: ['root:everything'] })
      .expect(422);
  });

  it('lets admins read but not change roles', async () => {
    await request(app).get('/api/v1/roles').set(bearer(w.adminA.accessToken)).expect(200);
    await request(app).get('/api/v1/permissions').set(bearer(w.adminA.accessToken)).expect(200);
    await request(app)
      .patch('/api/v1/roles/student')
      .set(bearer(w.adminA.accessToken))
      .send({ permissions: [] })
      .expect(403);
  });
});

describe('organizations API', () => {
  it('shows admins only their own organization', async () => {
    const res = await request(app).get('/api/v1/organizations').set(bearer(w.adminA.accessToken));
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.data[0]._id).toBe(String(w.orgA));
    await request(app)
      .get(`/api/v1/organizations/${String(w.orgB)}`)
      .set(bearer(w.adminA.accessToken))
      .expect(404);
  });

  it('only super admins create organizations; slugs are unique', async () => {
    const body = { name: 'Punjab Coaching Centre', slug: 'punjab-coaching' };
    await request(app).post('/api/v1/organizations').set(bearer(w.adminA.accessToken)).send(body).expect(403);
    await request(app).post('/api/v1/organizations').set(bearer(w.superAdmin.accessToken)).send(body).expect(201);
    const dup = await request(app)
      .post('/api/v1/organizations')
      .set(bearer(w.superAdmin.accessToken))
      .send(body);
    expect(dup.status).toBe(409);
  });

  it('refuses to suspend the default organization', async () => {
    const res = await request(app)
      .patch(`/api/v1/organizations/${String(await defaultOrgId())}`)
      .set(bearer(w.superAdmin.accessToken))
      .send({ status: 'suspended' });
    expect(res.status).toBe(400);
  });
});

describe('audit logs API', () => {
  it('is organization-scoped and hidden from students', async () => {
    await request(app).get('/api/v1/audit-logs').set(bearer(w.studentA.accessToken)).expect(403);

    const res = await request(app)
      .get('/api/v1/audit-logs?action=auth.login&limit=100')
      .set(bearer(w.adminA.accessToken));
    expect(res.status).toBe(200);
    // org A logins: adminA, instructorA, studentA
    expect(res.body.data).toHaveLength(3);
    expect(res.body.data.every((l: { organization: string }) => l.organization === String(w.orgA))).toBe(true);

    const all = await request(app)
      .get('/api/v1/audit-logs?action=auth.login&limit=100')
      .set(bearer(w.superAdmin.accessToken));
    expect(all.body.data).toHaveLength(6);
  });
});

describe('self-service profile', () => {
  async function createExam(createdBy: Types.ObjectId) {
    const category = await ExamCategoryModel.create({ name: 'Banking', slug: 'banking', createdBy });
    return ExaminationModel.create({ category: category._id, name: 'IBPS PO', slug: 'ibps-po', createdBy });
  }

  it('updates the caller only, validating exam goals', async () => {
    const exam = await createExam(w.superAdmin.user._id);

    const bad = await request(app)
      .patch('/api/v1/users/me')
      .set(bearer(w.studentA.accessToken))
      .send({ examGoals: ['64b000000000000000000000'] });
    expect(bad.status).toBe(422);

    const res = await request(app)
      .patch('/api/v1/users/me')
      .set(bearer(w.studentA.accessToken))
      .send({ name: 'Asha V', preferredLanguage: 'pa', examGoals: [String(exam._id)], dailyGoalMinutes: 90 });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({
      name: 'Asha V',
      preferredLanguage: 'pa',
      examGoals: [String(exam._id)],
    });
    expect(res.body.data.learningStats.dailyGoalMinutes).toBe(90);
  });

  it('cannot escalate privileges through the profile endpoint', async () => {
    const res = await request(app)
      .patch('/api/v1/users/me')
      .set(bearer(w.studentA.accessToken))
      .send({ name: 'Hacker', role: 'super_admin', status: 'active', organization: String(w.orgB) });
    expect(res.status).toBe(200);
    expect(res.body.data.role).toBe('student');
    expect(res.body.data.organization).toBe(String(w.orgA));
  });
});
