import {lookup} from 'node:dns/promises';
import {get} from 'node:https';
import {randomUUID} from 'node:crypto';
import {resolve} from 'node:path';
import remotePolicy from './_safe-remote-image.js';

function fail(message, statusCode = 422, code) {
  return Object.assign(new Error(message), {statusCode, code});
}

async function runStage(action, message, status, code) {
  try { return await action(); }
  catch { throw fail(message, status, code); }
}

export async function collectSite(value, env = process.env, allowedHosts) {
  let url;
  try { url = new URL(value); } catch { throw fail('유효한 HTTPS 주소를 입력해 주세요.'); }
  const hosts = allowedHosts ?? (env.PROMO_V4_CAPTURE_HOSTS || '').split(',').map(host => host.trim().toLowerCase());
  if (url.protocol !== 'https:' || url.username || url.password || url.port || !hosts.includes(url.hostname) ||
      !/^(?:[a-z0-9-]+\.)+[a-z][a-z0-9-]+$/.test(url.hostname)) {
    throw fail('수집이 허용된 공개 HTTPS 호스트를 사용해 주세요.');
  }
  url.hash = '';
  const addresses = await runStage(() => lookup(url.hostname, {all:true}),
    '대상 호스트의 DNS 주소를 확인하지 못했습니다.', 502, 'V4_DNS_FAILED');
  if (!addresses.length || addresses.some(item => !remotePolicy.isPublicIpAddress(item.address))) {
    throw fail('공개 네트워크 주소만 수집할 수 있습니다.');
  }
  const address = addresses.find(item => item.family === 4) || addresses[0];
  const signal = AbortSignal.timeout(22000);
  let requests = 0;
  const browser = await runStage(async () => {
    const {chromium} = await import('playwright');
    const bundled = env.VERCEL === '1' && !env.PROMO_V4_CHROMIUM_PATH
      ? (await import('@sparticuz/chromium')).default
      : null;
    return chromium.launch({
      headless:true,
      timeout:8000,
      executablePath:env.PROMO_V4_CHROMIUM_PATH ||
        (bundled ? await bundled.executablePath(resolve('runtime-assets/v4-chromium')) : undefined),
      ...(bundled ? {args:bundled.args} : {})
    });
  }, '서버에서 Chromium을 실행하지 못했습니다. 브라우저 설치와 실행 경로를 확인해 주세요.', 503, 'V4_CHROMIUM_FAILED');
  try {
    const context = await browser.newContext({javaScriptEnabled:false,serviceWorkers:'block',acceptDownloads:false});
    await context.route('**/*', async route => {
      try {
        const request = route.request();
        const target = new URL(request.url());
        const type = request.resourceType();
        if (target.origin !== url.origin || target.username || target.password ||
            request.method() !== 'GET' || !['document','stylesheet'].includes(type) ||
            (type === 'document' && target.href !== url.href) || ++requests > 24) {
          await route.abort();
          return;
        }
        const response = await readResource(target, address, type, signal);
        await route.fulfill(response);
      } catch { await route.abort().catch(() => {}); }
    });
    const page = await context.newPage();
    const response = await runStage(() => page.goto(url.href,{waitUntil:'load',timeout:17000}),
      'Chromium은 실행됐지만 대상 페이지를 불러오지 못했습니다. 공개 HTML 페이지의 최종 URL을 확인해 주세요.', 502, 'V4_NAVIGATION_FAILED');
    if (!response?.ok()) throw fail('페이지를 열 수 없습니다. 공개 HTML 페이지의 최종 URL을 확인해 주세요.');
    const snapshots = {};
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({width,height:900});
      snapshots[width] = await page.evaluate(readLayout);
    }
    const desktop = snapshots[1440];
    const candidates = [{id:randomUUID(),kind:'page',name:desktop.title,data:{widths:[1440,768,390],sections:desktop.sections.map(section => section.path)}}];
    for (const section of desktop.sections) {
      const layouts = Object.fromEntries(Object.entries(snapshots).map(([width, snapshot]) => [width,snapshot.sections.find(item => item.path === section.path)?.layout || null]));
      candidates.push(
        {id:randomUUID(),kind:'section',name:section.name,data:{path:section.path,text:section.text,layouts}},
        {id:randomUUID(),kind:'layout',name:section.name,data:{path:section.path,layouts}},
        {id:randomUUID(),kind:'style',name:section.name,data:{path:section.path,style:section.style}}
      );
      for (const component of section.components) {
        candidates.push({id:randomUUID(),kind:'component',name:component.name,data:{section:section.path,...component}});
      }
    }
    return {url:url.href,title:desktop.title,candidates};
  } catch (error) {
    if (error.statusCode) throw error;
    throw fail('Chromium에서 페이지 구조를 분석하지 못했습니다.', 502, 'V4_ANALYSIS_FAILED');
  } finally {
    await browser.close().catch(() => {});
  }
}

function readResource(url, address, kind, signal) {
  return new Promise((resolve,reject) => {
    const request = get(url,{signal,lookup:(_host, options, callback) => {
      if (options.all) callback(null,[address]);
      else callback(null,address.address,address.family);
    }},response => {
      const contentType = String(response.headers['content-type'] || '').toLowerCase();
      const expected = kind === 'document' ? 'text/html' : 'text/css';
      if (response.statusCode !== 200 || contentType.split(';')[0].trim() !== expected) {
        response.destroy();
        reject(fail('지원하지 않는 페이지 응답입니다.'));
        return;
      }
      const chunks = [];
      let bytes = 0;
      response.on('data', chunk => {
        bytes += chunk.length;
        if (bytes > 1024 * 1024) request.destroy(fail('수집 크기 한도를 초과했습니다.'));
        else chunks.push(chunk);
      });
      response.on('error',reject);
      response.on('end',() => resolve({
        status:200,
        contentType,
        headers:{'content-security-policy':"default-src 'none'; style-src 'self' 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'"},
        body:Buffer.concat(chunks)
      }));
    });
    request.on('error',reject);
  });
}

function readLayout() {
  const clean = (value, limit = 140) => String(value || '').replace(/\s+/g,' ').trim().slice(0,limit);
  const visible = element => element.getClientRects().length && getComputedStyle(element).visibility === 'visible';
  const style = element => {
    const css = getComputedStyle(element);
    return Object.fromEntries(['backgroundColor','color','fontFamily','fontSize','fontWeight','padding','gap','borderWidth','borderColor','borderRadius'].map(key => [key,css[key]]));
  };
  const layout = element => {
    const css = getComputedStyle(element);
    return {width:Math.round(element.getBoundingClientRect().width),display:css.display,columns:css.gridTemplateColumns,direction:css.flexDirection,gap:css.gap};
  };
  const root = document.querySelector('main,[role=main]') || document.body;
  const semantic = [...root.querySelectorAll('section, [role=region]')];
  const elements = semantic.length ? semantic : [...root.children].filter(element => !['SCRIPT','STYLE','LINK'].includes(element.tagName));
  const sections = elements.map((element,index) => ({element,path:String(index+1)})).filter(item => visible(item.element)).slice(0,12).map(({element,path}) => ({
    path,
    name:clean(element.querySelector('h1,h2,h3,h4')?.textContent) || '섹션 '+path,
    text:clean(element.innerText,600),
    style:style(element),
    layout:{...layout(element),children:[...element.children].filter(visible).slice(0,6).map(layout)},
    components:[...element.querySelectorAll('article, [role=article], button, a[href], img')].filter(visible).slice(0,4).map(child => ({
      name:clean(child.innerText || child.getAttribute('alt') || child.getAttribute('aria-label')) || child.tagName.toLowerCase(),
      tag:child.tagName.toLowerCase(),
      assetReference:child.tagName === 'IMG' ? clean(child.getAttribute('src'), 2048) : null,
      style:style(child),
      layout:layout(child)
    }))
  }));
  return {title:clean(document.title) || '제목 없는 페이지',sections};
}
