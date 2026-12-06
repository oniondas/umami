// TEMPORARY (oniondas self-host): one-off import of the Umami Cloud export.
// Only accepts a presigned Umami Cloud export URL (which only the Cloud account
// owner can obtain), only imports rows for our website, and never overwrites.
// Remove this route after the import.
import JSZip from 'jszip';
import Papa from 'papaparse';
import prisma from '@/lib/prisma';

export const maxDuration = 60;

const WEBSITE_ID = '98ff8542-4dfd-4fad-8fc0-d9c0cbc56476';
const EXPORT_HOST = 'export.e342c835fa086e33dc7f75c2b976d5cc.eu.r2.cloudflarestorage.com';
const LATEST_ALLOWED = Date.parse('2026-12-06T18:00:00Z');

const n = (v: string | undefined) => (v === undefined || v === '\\N' || v === '' ? null : v);
const num = (v: string | undefined) => (n(v) === null ? null : Number(v));
const toDate = (v: string) => new Date(`${v.replace(' ', 'T')}Z`);

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({}));
  const { url, before, dryRun } = body as { url?: string; before?: string; dryRun?: boolean };

  let parsed: URL;
  try {
    parsed = new URL(String(url));
  } catch {
    return Response.json({ error: 'bad url' }, { status: 400 });
  }
  if (parsed.hostname !== EXPORT_HOST || !parsed.pathname.startsWith('/export/')) {
    return Response.json({ error: 'not an Umami Cloud export url' }, { status: 400 });
  }
  const cutoff = Date.parse(String(before));
  if (!Number.isFinite(cutoff) || cutoff > LATEST_ALLOWED) {
    return Response.json({ error: 'bad before' }, { status: 400 });
  }

  const res = await fetch(parsed.toString());
  if (!res.ok) return Response.json({ error: `download ${res.status}` }, { status: 400 });
  const zip = await JSZip.loadAsync(await res.arrayBuffer());
  const file = zip.file('website_event.csv');
  if (!file) return Response.json({ error: 'no website_event.csv' }, { status: 400 });
  const rows = Papa.parse<Record<string, string>>(await file.async('string'), {
    header: true,
    skipEmptyLines: true,
  }).data;

  const events = rows.filter(
    r => r.website_id === WEBSITE_ID && toDate(r.created_at).getTime() < cutoff,
  );

  const sessions = new Map<string, any>();
  for (const r of events) {
    const at = toDate(r.created_at);
    const s = sessions.get(r.session_id);
    if (!s || at < s.createdAt) {
      sessions.set(r.session_id, {
        id: r.session_id,
        websiteId: WEBSITE_ID,
        browser: n(r.browser),
        os: n(r.os),
        device: n(r.device),
        screen: n(r.screen),
        language: n(r.language),
        country: n(r.country),
        region: n(r.region),
        city: n(r.city),
        distinctId: n(r.distinct_id),
        createdAt: at,
      });
    }
  }

  const eventData = events.map(r => ({
    id: r.event_id,
    websiteId: WEBSITE_ID,
    sessionId: r.session_id,
    visitId: r.visit_id,
    createdAt: toDate(r.created_at),
    urlPath: r.url_path ?? '',
    urlQuery: n(r.url_query),
    utmSource: n(r.utm_source),
    utmMedium: n(r.utm_medium),
    utmCampaign: n(r.utm_campaign),
    utmContent: n(r.utm_content),
    utmTerm: n(r.utm_term),
    referrerPath: n(r.referrer_path),
    referrerQuery: n(r.referrer_query),
    referrerDomain: n(r.referrer_domain),
    pageTitle: n(r.page_title),
    gclid: n(r.gclid),
    fbclid: n(r.fbclid),
    msclkid: n(r.msclkid),
    ttclid: n(r.ttclid),
    lifatid: n(r.li_fat_id),
    twclid: n(r.twclid),
    eventType: Number(r.event_type) || 1,
    eventName: n(r.event_name),
    tag: n(r.tag),
    hostname: n(r.hostname),
    lcp: num(r.lcp),
    inp: num(r.inp),
    cls: num(r.cls),
    fcp: num(r.fcp),
    ttfb: num(r.ttfb),
  }));

  const summary = {
    rowsInFile: rows.length,
    events: eventData.length,
    sessions: sessions.size,
    first: eventData.length ? eventData[0].createdAt : null,
    last: eventData.length ? eventData[eventData.length - 1].createdAt : null,
  };
  if (dryRun) return Response.json({ dryRun: true, ...summary });

  const db = prisma.client as any;
  let sessionsInserted = 0;
  let eventsInserted = 0;
  const all = [...sessions.values()];
  for (let i = 0; i < all.length; i += 1000) {
    const r = await db.session.createMany({ data: all.slice(i, i + 1000), skipDuplicates: true });
    sessionsInserted += r.count;
  }
  for (let i = 0; i < eventData.length; i += 1000) {
    const r = await db.websiteEvent.createMany({
      data: eventData.slice(i, i + 1000),
      skipDuplicates: true,
    });
    eventsInserted += r.count;
  }

  return Response.json({ ...summary, sessionsInserted, eventsInserted });
}
