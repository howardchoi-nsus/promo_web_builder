const {randomUUID} = require('node:crypto');
const {resolveAdminOwner} = require('./_promo-admin-auth');
const {getSql} = require('./_prompt-template-store');
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const hostname = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,62}$/;

async function captureHosts(sql, ownerSubject, managed) {
  const hosts = new Map((process.env.PROMO_V4_CAPTURE_HOSTS || '').split(',')
    .map(host => host.trim().toLowerCase()).filter(host => hostname.test(host))
    .map(host => [host,true]));
  if (managed) {
    const rows = await sql`select host,enabled from promo_v4_capture_hosts where owner_subject=${ownerSubject}`;
    for (const row of rows) hosts.set(row.host,row.enabled);
  }
  return [...hosts].sort(([a],[b]) => a.localeCompare(b)).map(([host,enabled]) => ({host,enabled}));
}

module.exports = async function handler(req,res) {
  res.setHeader('Cache-Control','private, no-store');
  let stage = 'database';
  try {
    const {ownerSubject} = resolveAdminOwner(req,res);
    if (!['GET','POST'].includes(req.method)) {
      res.setHeader('Allow','GET, POST');
      return res.status(405).json({error:'허용되지 않은 요청입니다.'});
    }
    const sql = getSql();
    const [ready] = await sql`select to_regclass('public.promo_v4_design_elements') is not null as ready`;
    if (!ready?.ready) return res.status(503).json({error:'DB migration 104를 먼저 적용해 주세요.'});
    const [hostSchema] = await sql`select to_regclass('public.promo_v4_capture_hosts') is not null as ready`;
    const managed = Boolean(hostSchema?.ready);
    if (req.method === 'GET') {
      const elements = await sql`select e.element, e.saved_at as "savedAt", c.report->>'url' as url
        from promo_v4_design_elements e join promo_v4_site_captures c on c.id=e.capture_id
        where c.owner_subject=${ownerSubject} order by e.saved_at desc,e.id limit 100`;
      return res.json({elements,managed,hosts:await captureHosts(sql,ownerSubject,managed)});
    }
    if (String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase() !== 'application/json') {
      return res.status(415).json({error:'JSON 요청이 필요합니다.'});
    }
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    if (body.action === 'set-host') {
      if (!managed) return res.status(503).json({error:'DB migration 105를 먼저 적용해 주세요.'});
      const host = typeof body.host === 'string' ? body.host.trim().toLowerCase() : '';
      if (host.length > 253 || !hostname.test(host) || typeof body.enabled !== 'boolean') {
        return res.status(422).json({error:'경로 없이 호스트 이름만 입력해 주세요.'});
      }
      await sql`insert into promo_v4_capture_hosts (owner_subject,host,enabled)
        values (${ownerSubject},${host},${body.enabled})
        on conflict (owner_subject,host) do update set enabled=excluded.enabled,updated_at=now()`;
      return res.json({hosts:await captureHosts(sql,ownerSubject,managed)});
    }
    if (body.action === 'collect' && typeof body.url === 'string' && body.url.length <= 2048) {
      const {collectSite} = await import('./_v4-site-collector.mjs');
      const hosts = await captureHosts(sql,ownerSubject,managed);
      stage = 'collect';
      const report = await collectSite(body.url.trim(),process.env,hosts.filter(row => row.enabled).map(row => row.host));
      const captureId = randomUUID();
      stage = 'capture-save';
      await sql`insert into promo_v4_site_captures (id,owner_subject,report)
        values (${captureId}::uuid,${ownerSubject},${JSON.stringify(report)}::jsonb)`;
      return res.status(201).json({captureId,report});
    }
    if (body.action === 'save' && typeof body.captureId === 'string' && uuid.test(body.captureId) &&
        Array.isArray(body.ids) && body.ids.length > 0 && body.ids.length <= 100 &&
        body.ids.every(id => typeof id === 'string' && uuid.test(id))) {
      const [capture] = await sql`select report from promo_v4_site_captures where id=${body.captureId}::uuid and owner_subject=${ownerSubject}`;
      if (!capture) return res.status(404).json({error:'수집 결과를 찾을 수 없습니다.'});
      const ids = new Set(body.ids);
      const elements = capture.report.candidates.filter(candidate => ids.has(candidate.id));
      if (elements.length !== ids.size) return res.status(422).json({error:'선택한 항목을 확인해 주세요.'});
      await sql`insert into promo_v4_design_elements (id,capture_id,element)
        select (entry->>'id')::uuid,${body.captureId}::uuid,entry
        from jsonb_array_elements(${JSON.stringify(elements)}::jsonb) as entries(entry)
        on conflict (id) do nothing`;
      return res.json({ids:[...ids]});
    }
    return res.status(400).json({error:'URL 또는 저장할 항목을 확인해 주세요.'});
  } catch (error) {
    const status = error instanceof SyntaxError ? 400 : error.statusCode || 500;
    const known = ['V4_DNS_FAILED','V4_CHROMIUM_FAILED','V4_NAVIGATION_FAILED','V4_ANALYSIS_FAILED'].includes(error.code);
    const code = known ? error.code : stage === 'capture-save' ? 'V4_CAPTURE_SAVE_FAILED' :
      stage === 'database' ? 'V4_DATABASE_FAILED' : 'V4_COLLECT_FAILED';
    if (status >= 500) console.error('[admin-v4-site-references]', {stage,code,status});
    const message = stage === 'capture-save' ? '페이지를 수집했지만 결과를 DB에 저장하지 못했습니다.' :
      stage === 'database' ? 'V4 데이터베이스 요청에 실패했습니다. DB 연결과 마이그레이션을 확인해 주세요.' :
      '페이지 수집에 실패했습니다.';
    return res.status(status).json({
      code,
      error: known || (status < 500 && error.statusCode) ? error.message :
        status === 400 ? 'JSON 요청 형식이 올바르지 않습니다.' : message
    });
  }
};
