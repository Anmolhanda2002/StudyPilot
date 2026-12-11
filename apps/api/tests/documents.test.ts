import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { chunkPages } from '../src/modules/documents/chunker.js';
import { sniffMimeType } from '../src/modules/documents/extract.js';
import { NotificationModel } from '../src/modules/notifications/notification.model.js';
import { UsageCounterModel } from '../src/modules/subscriptions/usage.service.js';
import {
  bearer,
  buildApp,
  createAndLogin,
  createOrg,
  makePdf,
  useTestDatabase,
  waitForIdle,
} from './helpers.js';

useTestDatabase();
const app = buildApp();

const PHOTOSYNTHESIS = `# Photosynthesis

Photosynthesis is the process by which green plants convert light energy into chemical energy. It takes place in the chloroplasts, which contain the pigment chlorophyll.

## Light reactions

The light-dependent reactions occur in the thylakoid membranes. Water is split, releasing oxygen as a by-product, and ATP and NADPH are produced.

## Calvin cycle

The Calvin cycle takes place in the stroma. It uses ATP and NADPH to fix carbon dioxide into glucose. The enzyme RuBisCO catalyses the first step of carbon fixation.`;

let student: Awaited<ReturnType<typeof createAndLogin>>;
let other: Awaited<ReturnType<typeof createAndLogin>>;
beforeEach(async () => {
  student = await createAndLogin(app, { role: 'student' });
  other = await createAndLogin(app, { role: 'student' });
});

async function uploadText(token: string, content = PHOTOSYNTHESIS, name = 'biology.md') {
  const res = await request(app)
    .post('/api/v1/documents')
    .set(bearer(token))
    .field('title', 'Biology notes')
    .attach('file', Buffer.from(content), name);
  return res;
}

describe('file type detection and chunking', () => {
  it('sniffs real types and rejects spoofed extensions', () => {
    expect(sniffMimeType(makePdf(['hello']), 'a.pdf')).toBe('application/pdf');
    expect(sniffMimeType(Buffer.from('plain text'), 'notes.txt')).toBe('text/plain');
    expect(sniffMimeType(Buffer.from('a,b\n1,2'), 'data.csv')).toBe('text/csv');
    expect(sniffMimeType(Buffer.from([0x4d, 0x5a, 0x90, 0x00]), 'evil.pdf')).toBeNull(); // EXE bytes
    expect(sniffMimeType(Buffer.from('PK\u0003\u0004 not a docx'), 'x.docx')).toBeNull();
    expect(sniffMimeType(Buffer.from('<?php echo 1; ?>'), 'shell.php')).toBeNull();
  });

  it('chunks along headings and keeps page numbers', () => {
    const chunks = chunkPages(
      [
        { page: 1, text: PHOTOSYNTHESIS },
        { page: 2, text: 'Respiration releases energy from glucose in the mitochondria of cells.' },
      ],
      300,
      50,
    );
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks.map((c) => c.heading)).toContain('Calvin cycle');
    expect(chunks.at(-1)!.page).toBe(2);
    expect(chunks.every((c) => c.text.length <= 400)).toBe(true);
  });
});

describe('upload and processing pipeline', () => {
  it('processes a markdown document end to end and notifies the owner', async () => {
    const res = await uploadText(student.accessToken);
    expect(res.status).toBe(202);
    expect(res.body.data.status).toBe('pending');
    expect(res.body.data.storageKey).toBeUndefined();
    await waitForIdle();

    const doc = await request(app).get(`/api/v1/documents/${res.body.data._id}`).set(bearer(student.accessToken));
    expect(doc.body.data).toMatchObject({ status: 'completed', language: 'en', mimeType: 'text/markdown' });
    expect(doc.body.data.chunkCount).toBeGreaterThan(0);
    expect(doc.body.data.embedding.provider).toBe('local');

    const chunks = await request(app).get(`/api/v1/documents/${res.body.data._id}/chunks`).set(bearer(student.accessToken));
    expect(chunks.body.data[0].preview).toContain('Photosynthesis');

    const notes = await NotificationModel.find({ user: student.userId }).lean();
    expect(notes.map((n) => n.type)).toEqual(['document_processed']);
  });

  it('extracts per-page text from PDFs for page citations', async () => {
    const pdf = makePdf([
      'Newton first law states that an object remains at rest or in uniform motion unless acted upon by a force.',
      'Newton second law states that force equals mass times acceleration, written as F = ma.',
    ]);
    const res = await request(app).post('/api/v1/documents').set(bearer(student.accessToken)).attach('file', pdf, 'physics.pdf');
    expect(res.status).toBe(202);
    await waitForIdle();

    const doc = await request(app).get(`/api/v1/documents/${res.body.data._id}`).set(bearer(student.accessToken));
    expect(doc.body.data).toMatchObject({ status: 'completed', pageCount: 2 });

    const hits = await request(app)
      .post('/api/v1/documents/search')
      .set(bearer(student.accessToken))
      .send({ query: 'force equals mass times acceleration' });
    expect(hits.status).toBe(200);
    expect(hits.body.data[0]).toMatchObject({ page: 2, documentTitle: 'physics' });
  });

  it('marks a scanned (textless) PDF as failed with a helpful message', async () => {
    const res = await request(app).post('/api/v1/documents').set(bearer(student.accessToken)).attach('file', makePdf(['']), 'scan.pdf');
    await waitForIdle();
    const doc = await request(app).get(`/api/v1/documents/${res.body.data._id}`).set(bearer(student.accessToken));
    expect(doc.body.data.status).toBe('failed');
    expect(doc.body.data.processing.error).toMatch(/no selectable text/i);
    const types = (await NotificationModel.find({ user: student.userId }).lean()).map((n) => n.type);
    expect(types).toContain('document_failed');
  });

  it('rejects disguised executables and duplicate uploads', async () => {
    const exe = await request(app)
      .post('/api/v1/documents')
      .set(bearer(student.accessToken))
      .attach('file', Buffer.from([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0]), 'notes.pdf');
    expect(exe.status).toBe(422);

    expect((await uploadText(student.accessToken)).status).toBe(202);
    const dup = await uploadText(student.accessToken);
    expect(dup.status).toBe(409);
    expect(dup.body.error.details.documentId).toBeTruthy();
  });

  it('requires a file', async () => {
    const res = await request(app).post('/api/v1/documents').set(bearer(student.accessToken)).field('title', 'x');
    expect(res.status).toBe(422);
  });
});

describe('document access control', () => {
  it('keeps private documents private (read, download, search, delete)', async () => {
    const up = await uploadText(student.accessToken);
    await waitForIdle();
    const id = up.body.data._id;

    expect((await request(app).get(`/api/v1/documents/${id}`).set(bearer(other.accessToken))).status).toBe(404);
    expect((await request(app).get(`/api/v1/documents/${id}/download`).set(bearer(other.accessToken))).status).toBe(404);
    expect((await request(app).delete(`/api/v1/documents/${id}`).set(bearer(other.accessToken))).status).toBe(404);

    // Explicitly asking for someone else's document id yields no results, not an error oracle.
    const search = await request(app)
      .post('/api/v1/documents/search')
      .set(bearer(other.accessToken))
      .send({ query: 'Calvin cycle RuBisCO', documentIds: [id] });
    expect(search.status).toBe(200);
    expect(search.body.data).toEqual([]);

    const ownSearch = await request(app)
      .post('/api/v1/documents/search')
      .set(bearer(student.accessToken))
      .send({ query: 'Calvin cycle RuBisCO carbon fixation' });
    expect(ownSearch.body.data[0].heading).toBe('Calvin cycle');
  });

  it('lets the owner download the original bytes', async () => {
    const up = await uploadText(student.accessToken);
    const res = await request(app).get(`/api/v1/documents/${up.body.data._id}/download`).set(bearer(student.accessToken));
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('biology.md');
    expect(res.text).toBe(PHOTOSYNTHESIS);
  });

  it('only lets staff share documents with their organization', async () => {
    const studentShare = await request(app)
      .post('/api/v1/documents')
      .set(bearer(student.accessToken))
      .field('visibility', 'organization')
      .attach('file', Buffer.from('Shared notes about algebra and equations.'), 'a.txt');
    expect(studentShare.status).toBe(403);

    const org = await createOrg('school');
    const teacher = await createAndLogin(app, { role: 'instructor', organization: org });
    const pupil = await createAndLogin(app, { role: 'student', organization: org });
    const outsider = await createAndLogin(app, { role: 'student' });
    const shared = await request(app)
      .post('/api/v1/documents')
      .set(bearer(teacher.accessToken))
      .field('visibility', 'organization')
      .attach('file', Buffer.from('Algebra handout: an equation states that two expressions are equal.'), 'handout.txt');
    expect(shared.status).toBe(202);
    await waitForIdle();

    const pupilList = await request(app).get('/api/v1/documents?scope=shared').set(bearer(pupil.accessToken));
    expect(pupilList.body.data).toHaveLength(1);
    expect((await request(app).get(`/api/v1/documents/${shared.body.data._id}`).set(bearer(outsider.accessToken))).status).toBe(404);
    // Pupils can read but not delete a shared document.
    expect((await request(app).delete(`/api/v1/documents/${shared.body.data._id}`).set(bearer(pupil.accessToken))).status).toBe(403);
  });

  it('purges content on delete', async () => {
    const up = await uploadText(student.accessToken);
    await waitForIdle();
    const del = await request(app).delete(`/api/v1/documents/${up.body.data._id}`).set(bearer(student.accessToken));
    expect(del.status).toBe(200);
    const search = await request(app)
      .post('/api/v1/documents/search')
      .set(bearer(student.accessToken))
      .send({ query: 'Calvin cycle' });
    expect(search.body.data).toEqual([]);
  });
});

describe('AI summary', () => {
  it('summarises with the offline provider, caches it and counts quota', async () => {
    const up = await uploadText(student.accessToken);
    await waitForIdle();
    const res = await request(app).post(`/api/v1/documents/${up.body.data._id}/summary`).set(bearer(student.accessToken)).send({});
    expect(res.status).toBe(200);
    expect(res.body.data.summary).toContain('Summary of Biology notes');
    expect(res.body.data.provider).toBe('dev');

    const again = await request(app).post(`/api/v1/documents/${up.body.data._id}/summary`).set(bearer(student.accessToken)).send({});
    expect(again.body.data.cached).toBe(true);
    const counter = await UsageCounterModel.findOne({ user: student.userId }).lean();
    expect(counter?.aiRequests).toBe(1);
  });

  it('enforces the daily AI quota', async () => {
    const up = await uploadText(student.accessToken);
    await waitForIdle();
    await UsageCounterModel.create({
      user: student.userId,
      day: new Date().toISOString().slice(0, 10),
      aiRequests: 30,
      expiresAt: new Date(Date.now() + 86_400_000),
    });
    const res = await request(app).post(`/api/v1/documents/${up.body.data._id}/summary`).set(bearer(student.accessToken)).send({});
    expect(res.status).toBe(429);
    expect(res.body.error.details.reason).toBe('PLAN_LIMIT');
  });
});
