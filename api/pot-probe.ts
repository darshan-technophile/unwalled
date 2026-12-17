/**
 * Temporary PO-token probe (branch pot-probe). Delete after verdict.
 * Mints a PO token with bgutils-js + jsdom (variant B: jsdom globals on
 * Node globalThis, interpreter executed in Node scope), then tries
 * VISIONOS + po_token and ranged-probes itag 140 past 2 MB.
 * Returns stage results only, never token values.
 */
import { Innertube } from 'youtubei.js';

// Dynamic imports: Vercel's function loader hits ERR_REQUIRE_ESM on
// static imports of jsdom/bgutils-js; import() loads them as real ESM.
async function loadDeps() {
  const { JSDOM } = await import('jsdom');
  const { BotGuardClient, getChallenge } = await import('bgutils-js/botguard');
  const { WebPoMinter } = await import('bgutils-js/webpo');
  const { GOOG_API_KEY, GOOG_BASE_URL } = await import('bgutils-js/utils');
  return { JSDOM, BotGuardClient, getChallenge, WebPoMinter, GOOG_API_KEY, GOOG_BASE_URL };
}

const VIDEO_ID = 'fHI8X4OXluQ';
const REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo';

async function mintPoToken(stages: any): Promise<string> {
  const t0 = Date.now();
  const { JSDOM, BotGuardClient, getChallenge, WebPoMinter, GOOG_API_KEY, GOOG_BASE_URL } =
    await loadDeps();
  stages.depsMs = Date.now() - t0;
  const dom = new JSDOM('<!DOCTYPE html><html><head></head><body></body></html>', {
    url: 'https://www.youtube.com/',
    pretendToBeVisual: true,
    runScripts: 'dangerously',
  });
  const g: any = globalThis;
  g.window = dom.window;
  g.document = dom.window.document;
  Object.defineProperty(g, 'navigator', { value: dom.window.navigator, configurable: true });
  g.location = dom.window.location;
  g.HTMLElement = dom.window.HTMLElement;
  g.Node = dom.window.Node;
  g.XMLHttpRequest = dom.window.XMLHttpRequest;
  g.requestAnimationFrame = dom.window.requestAnimationFrame?.bind(dom.window);
  g.cancelAnimationFrame = dom.window.cancelAnimationFrame?.bind(dom.window);
  g.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
  g.matchMedia = dom.window.matchMedia?.bind(dom.window);
  g.screen = dom.window.screen;
  g.innerWidth = 1920;
  g.innerHeight = 1080;

  const challenge: any = await getChallenge({
    requestKey: REQUEST_KEY,
    fetchFunction: (url: any, options: any) => fetch(url, options),
  });
  stages.challengeMs = Date.now() - t0;
  stages.globalName = challenge.globalName;

  let interpreterJavascript =
    challenge.interpreterJavascript?.privateDoNotAccessOrElseSafeScriptWrappedValue;
  if (!interpreterJavascript && challenge.interpreterUrl) {
    const u = challenge.interpreterUrl.privateDoNotAccessOrElseTrustedResourceUrlWrappedValue;
    const resp = await fetch(u.startsWith('http') ? u : `https:${u}`);
    interpreterJavascript = await resp.text();
  }
  if (!interpreterJavascript) throw new Error('no interpreter javascript');

  new Function(interpreterJavascript)();
  stages.interpreterMs = Date.now() - t0;

  const botguard = await BotGuardClient.create({
    program: challenge.program,
    globalName: challenge.globalName,
    globalObject: globalThis,
  });
  const webPoSignalOutput: any[] = [];
  const botguardResponse = await botguard.snapshot({ webPoSignalOutput });
  stages.snapshotMs = Date.now() - t0;
  stages.snapshotResponseLen = botguardResponse?.length ?? null;
  stages.webPoSignalFirstIsFn = typeof webPoSignalOutput[0] === 'function';

  const itResp = await fetch(`${GOOG_BASE_URL}/$rpc/google.internal.waa.v1.Waa/GenerateIT`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json+protobuf',
      'x-goog-api-key': GOOG_API_KEY,
      'x-user-agent': 'grpc-web-javascript/0.1',
    },
    body: JSON.stringify([REQUEST_KEY, botguardResponse]),
  });
  const itJson: any = await itResp.json();
  const [integrityToken, estimatedTtlSecs, mintRefreshThreshold, websafeFallbackToken] =
    Array.isArray(itJson) ? itJson : [];
  stages.generateItStatus = itResp.status;
  stages.generateItMs = Date.now() - t0;
  stages.integrityTokenLen = integrityToken?.length ?? null;
  stages.estimatedTtlSecs = estimatedTtlSecs ?? null;
  stages.mintRefreshThreshold = mintRefreshThreshold ?? null;
  stages.fallbackTokenLen = websafeFallbackToken?.length ?? null;
  if (!integrityToken) throw new Error('no integrity token');

  const minter = await WebPoMinter.create(
    { integrityToken, estimatedTtlSecs, mintRefreshThreshold, websafeFallbackToken },
    webPoSignalOutput as any,
  );
  stages.minterMs = Date.now() - t0;

  const poToken = await minter.mintAsWebsafeString(VIDEO_ID);
  stages.mintTotalMs = Date.now() - t0;
  stages.poTokenLen = poToken.length;
  return poToken;
}

async function tryClient(client: string, poToken: string, visitorData: string) {
  const t0 = Date.now();
  const result: any = { client };
  try {
    const yt: any = await Innertube.create({
      client_type: client as any,
      po_token: poToken,
      visitor_data: visitorData,
    });
    const info: any = await yt.getBasicInfo(VIDEO_ID);
    result.playability = info.playability_status?.status ?? null;
    result.adaptiveFormats = info.streaming_data?.adaptive_formats?.length ?? 0;
    const f = info.streaming_data?.adaptive_formats?.find((x: any) => x.itag === 140);
    result.itag140UrlPresent = !!f?.url;
    if (f?.url) {
      const r = await fetch(f.url, { headers: { Range: 'bytes=2000000-2001023' } });
      result.probeStatus = r.status;
      await r.body?.cancel().catch(() => undefined);
    }
  } catch (err: any) {
    result.error = String(err?.message || err).slice(0, 300);
  }
  result.ms = Date.now() - t0;
  return result;
}

export default async function handler(req: any, res: any) {
  const stages: any = {};
  const out: any = { videoId: VIDEO_ID, stages, clients: [] };
  try {
    const poToken = await mintPoToken(stages);
    stages.mintOk = true;
    const ytBase: any = await Innertube.create({ client_type: 'WEB' as any });
    const visitorData = ytBase.session.context.client.visitorData;
    stages.visitorDataLen = visitorData?.length ?? null;

    const visionos = await tryClient('VISIONOS', poToken, visitorData);
    out.clients.push(visionos);
    if (!(visionos.playability === 'OK' && visionos.probeStatus === 206)) {
      out.clients.push(await tryClient('ANDROID_VR', poToken, visitorData));
    }
    out.verdict =
      visionos.playability === 'OK' && visionos.probeStatus === 206
        ? 'VISIONOS+pot works from this IP'
        : 'VISIONOS+pot did not yield a playable ranged stream from this IP';
    return res.json(out);
  } catch (err: any) {
    stages.mintOk = false;
    out.error = String(err?.message || err).slice(0, 500);
    out.verdict = 'minting failed';
    return res.json(out);
  }
}
