import * as http from 'http';
import * as os from 'os';
import { gravar, ler } from './store';
import { CartaoObs, CoresCartao, EstadoObs } from './tipos';

// Name card ("lower third") for OBS Studio / Streamlabs Desktop.
// A small HTTP server serves a transparent page (/overlay) that OBS adds as a
// Browser Source; the page follows the card through Server-Sent Events.
// Read-only on purpose: there is NO route that changes the card — showing and
// hiding only happens through IPC from the controller window.

export const OBS_PORTA_PADRAO = 7171;
/** Choices offered in the controller ("Esconder sozinho após"). */
export const AUTO_ESCONDER_OPCOES = [0, 8, 15, 30];
const HEARTBEAT_MS = 15000;
/** Same defaults as the projection (offline/present.js). */
const CORES_PADRAO: CoresCartao = { fundo: '#000000', texto: '#ffffff', destaque: '#facc15' };

let servidor: http.Server | null = null;
/** Where it is listening (null while stopped). */
let endereco: { host: string; porta: number } | null = null;
let erro: string | null = null;
const clientes = new Set<http.ServerResponse>();
let heartbeat: ReturnType<typeof setInterval> | null = null;
let temporizador: ReturnType<typeof setTimeout> | null = null;

/** Memory only — the card always starts hidden. */
let cartao = { visivel: false, nome: '', subtitulo: '' };

// main.ts registers here (difundir) so obs.ts does not import estado-culto.
const ouvintes: (() => void)[] = [];
export function aoMudarObs(fn: () => void) { ouvintes.push(fn); }
const avisarMudanca = () => ouvintes.forEach(fn => fn());

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export const portaValida = (p: unknown): p is number => Number.isInteger(p) && (p as number) >= 1024 && (p as number) <= 65535;
const ligado = () => ler('obsAtivo') ?? true;
const naRede = () => ler('obsRede') === true;
function porta(): number {
  const p = ler('obsPorta');
  return portaValida(p) ? p : OBS_PORTA_PADRAO;
}

function ipsLocais(): string[] {
  const ips: string[] = [];
  for (const lista of Object.values(os.networkInterfaces())) {
    for (const i of lista ?? []) {
      if ((i.family === 'IPv4' || (i.family as unknown) === 4) && !i.internal) ips.push(i.address);
    }
  }
  return ips;
}

const urlLocal = (p: number) => `http://127.0.0.1:${p}/overlay`;

// ---------------------------------------------------------------------------
// Card state
// ---------------------------------------------------------------------------

const COR_VALIDA = /^(#[0-9a-f]{3,8}|[a-z]+|(rgb|hsl)a?\([\d\s.,%/]+\))$/i;
function cor(valor: string | null | undefined, padrao: string) {
  const v = (valor ?? '').trim();
  return COR_VALIDA.test(v) ? v : padrao;
}

/** Colours of the church's projection (Configurações › Projeção). */
function cores(): CoresCartao {
  const c = ler('offlineData')?.config;
  return {
    fundo: cor(c?.cor_fundo, CORES_PADRAO.fundo),
    texto: cor(c?.cor_texto, CORES_PADRAO.texto),
    destaque: cor(c?.cor_destaque, CORES_PADRAO.destaque),
  };
}

const estadoCartao = (): CartaoObs => ({ ...cartao, cores: cores() });

export function estadoObs(): EstadoObs {
  return {
    ...cartao,
    ativo: !!endereco,
    url: endereco ? urlLocal(endereco.porta) : '',
    erro: erro ?? undefined,
    autoEsconder: ler('obsAutoEsconder') ?? 0,
    nomeCompleto: ler('obsNomeCompleto') === true,
  };
}

/** For the settings window. */
export function infoObs() {
  const p = porta();
  return {
    ativo: ligado(),
    porta: p,
    rede: naRede(),
    nomeCompleto: ler('obsNomeCompleto') === true,
    aFuncionar: !!endereco,
    erro,
    url: urlLocal(p),
    urlsRede: naRede() ? ipsLocais().map(ip => `http://${ip}:${p}/overlay`) : [],
  };
}

function enviar(res: http.ServerResponse, dados: unknown, evento?: string) {
  res.write(`${evento ? `event: ${evento}\n` : ''}data: ${JSON.stringify(dados)}\n\n`);
}

function difundirCartao() {
  const estado = estadoCartao();
  for (const c of clientes) enviar(c, estado);
  avisarMudanca();
}

function agendarAutoEsconder() {
  if (temporizador) clearTimeout(temporizador);
  temporizador = null;
  const segundos = ler('obsAutoEsconder') ?? 0;
  if (cartao.visivel && segundos > 0) temporizador = setTimeout(esconderCartao, segundos * 1000);
}

/** Text already validated by main.ts (trimmed, ≤ 80 characters, name not empty). */
export function mostrarCartao(nome: string, subtitulo: string) {
  cartao = { visivel: true, nome, subtitulo };
  agendarAutoEsconder();
  difundirCartao();
}

export function esconderCartao() {
  if (temporizador) clearTimeout(temporizador);
  temporizador = null;
  if (!cartao.visivel) return;
  cartao = { ...cartao, visivel: false };
  difundirCartao();
}

/** New value restarts the countdown of a card already on air (0 cancels it). */
export function definirAutoEsconder(segundos: number) {
  gravar('obsAutoEsconder', segundos);
  agendarAutoEsconder();
  avisarMudanca();
}

// ---------------------------------------------------------------------------
// HTTP server
// ---------------------------------------------------------------------------

/** Blocks DNS rebinding: only IP addresses, "localhost" or a computer name without dots. */
function hostPermitido(host?: string) {
  if (!host) return false;
  const nome = host.replace(/:\d+$/, '').toLowerCase();
  return /^[\d.]+$/.test(nome) || nome.startsWith('[') || !nome.includes('.');
}

function texto(res: http.ServerResponse, codigo: number, corpo: string, extra: http.OutgoingHttpHeaders = {}) {
  res.writeHead(codigo, { 'Content-Type': 'text/plain; charset=utf-8', ...extra });
  res.end(corpo);
}

function responder(req: http.IncomingMessage, res: http.ServerResponse) {
  try {
    if (!hostPermitido(req.headers.host)) return texto(res, 403, 'Proibido');
    if (req.method !== 'GET') return texto(res, 405, 'Só GET', { Allow: 'GET' });

    const comuns = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    switch (new URL(req.url || '/', 'http://local').pathname) {
      case '/':
        res.writeHead(302, { Location: '/overlay' });
        return res.end();
      case '/overlay':
        res.writeHead(200, {
          ...comuns,
          'Content-Type': 'text/html; charset=utf-8',
          'Content-Security-Policy': "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'",
        });
        return res.end(PAGINA_OVERLAY);
      case '/estado':
        res.writeHead(200, { ...comuns, 'Content-Type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify(estadoCartao()));
      case '/eventos':
        res.writeHead(200, { ...comuns, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
        req.socket.setNoDelay(true);
        res.write('retry: 2000\n\n');
        enviar(res, estadoCartao()); // current state straight away
        clientes.add(res);
        req.on('close', () => clientes.delete(res));
        return;
      default:
        return texto(res, 404, 'Não encontrado');
    }
  } catch (e) {
    console.error('OBS: erro a responder', req.url, e);
    if (!res.headersSent) texto(res, 500, 'Erro');
    else res.end();
  }
}

function mensagemErro(e: NodeJS.ErrnoException, p: number) {
  if (e.code === 'EADDRINUSE') return `A porta ${p} já está a ser usada por outro programa. Escolha outra porta.`;
  if (e.code === 'EACCES') return `Sem permissão para usar a porta ${p}. Escolha outra porta.`;
  if (e.code === 'EADDRNOTAVAIL') return 'Endereço de rede indisponível.';
  return e.message;
}

/** Start the server if it is turned on. Never rejects — a failure ends up in `erro`. */
export function iniciarObs(): Promise<void> {
  if (servidor || !ligado()) {
    avisarMudanca();
    return Promise.resolve();
  }
  const host = naRede() ? '0.0.0.0' : '127.0.0.1';
  const p = porta();
  erro = null;

  return new Promise(resolve => {
    const s = http.createServer(responder);
    let aOuvir = false;
    s.on('error', (e: NodeJS.ErrnoException) => {
      if (aOuvir) return console.error('OBS: erro no servidor do cartão', e);
      erro = mensagemErro(e, p);
      console.error(`OBS: servidor do cartão não arrancou em ${host}:${p} —`, e.code ?? e.message);
      s.close();
      avisarMudanca();
      resolve();
    });
    s.listen(p, host, () => {
      aOuvir = true;
      servidor = s;
      endereco = { host, porta: p };
      heartbeat = setInterval(() => { for (const c of clientes) enviar(c, {}, 'ping'); }, HEARTBEAT_MS);
      console.log(`OBS: cartão de nome em ${urlLocal(p)}${host === '0.0.0.0' ? ' (aberto à rede)' : ''}`);
      avisarMudanca();
      resolve();
    });
  });
}

export function pararObs(): Promise<void> {
  const s = servidor;
  servidor = null;
  endereco = null;
  erro = null;
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  for (const c of clientes) c.end();
  clientes.clear();
  if (!s) return Promise.resolve();
  return new Promise(resolve => {
    s.close(() => resolve());
    s.closeAllConnections();
  });
}

/** After saving the settings: restart only if on/off, port or network changed (or it had failed). */
export async function aplicarDefinicoesObs() {
  const host = naRede() ? '0.0.0.0' : '127.0.0.1';
  if (ligado() && endereco && endereco.host === host && endereco.porta === porta()) return;
  await pararObs();
  await iniciarObs();
}

// ---------------------------------------------------------------------------
// Overlay page (self-contained, transparent). Drawn for 1920x1080 and scaled
// to whatever size the Browser Source has (OBS defaults to 800x600), so the
// card keeps its proportions and can use the whole width minus the margins.
// A name too long for that width gets a smaller font instead of "…".
// Kept to ES2017 and older CSS: OBS/Streamlabs ship older Chromium builds.
// ---------------------------------------------------------------------------

const PAGINA_OVERLAY = `<!DOCTYPE html>
<html lang="pt">
<head>
<meta charset="utf-8">
<title>Cartão de nome</title>
<style>
  :root { --fundo: #000000; --texto: #ffffff; --destaque: #facc15; --de: translateX(-3rem); }
  html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: transparent; }
  body { font-family: 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif; }
  .zona { position: fixed; left: 5rem; right: 5rem; bottom: 5rem; display: flex; justify-content: flex-start; }
  .pos-centro .zona { justify-content: center; }
  .pos-direita .zona { justify-content: flex-end; }
  .pos-centro { --de: translateY(2rem); }
  .pos-direita { --de: translateX(3rem); }

  .cartao { display: flex; max-width: 100%; opacity: 0; transform: var(--de);
    transition: opacity 400ms ease, transform 400ms cubic-bezier(.2, .7, .2, 1); }
  .cartao.dentro { opacity: 1; transform: none; }
  .pos-direita .cartao { flex-direction: row-reverse; }
  .barra { flex: 0 0 .5rem; background: var(--destaque); }
  .caixa { position: relative; min-width: 0; padding: 1rem 2.25rem 1.15rem 1.75rem; }
  .pos-centro .caixa { text-align: center; }
  .pos-direita .caixa { text-align: right; padding: 1rem 1.75rem 1.15rem 2.25rem; }
  .caixa::before { content: ''; position: absolute; top: 0; right: 0; bottom: 0; left: 0; background: var(--fundo); opacity: .9; }
  .nome, .sub { position: relative; color: var(--texto); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    text-shadow: 0 .1rem .4rem rgba(0, 0, 0, .25); }
  /* Font size set by ajustarTexto() when the text does not fit */
  .nome { font-size: 3.5rem; font-weight: 700; line-height: 1.15; }
  .sub { font-size: 1.875rem; line-height: 1.25; margin-top: .2rem; opacity: .85; }
  .sub:empty { display: none; }
</style>
</head>
<body>
<div class="zona"><div class="cartao" id="cartao">
  <div class="barra"></div>
  <div class="caixa"><div class="nome" id="nome"></div><div class="sub" id="sub"></div></div>
</div></div>
<script>
(function () {
  var DURACAO = 400;
  var q = new URLSearchParams(location.search);
  var pos = q.get('pos');
  if (pos !== 'centro' && pos !== 'direita') pos = 'esquerda';
  document.body.className = 'pos-' + pos;
  var escala = Math.min(3, Math.max(0.25, parseFloat(q.get('escala')) || 1));

  var cartao = document.getElementById('cartao');
  var elNome = document.getElementById('nome');
  var elSub = document.getElementById('sub');

  // Base sizes in rem (1rem = 16px on a 1920x1080 page) and the smallest they may shrink to.
  var TAMANHOS = [[elNome, 3.5], [elSub, 1.875]];
  var MINIMO = 0.5;

  // Too long for the width available: shrink the font just enough (down to half), "…" only past that.
  function ajustarTexto() {
    for (var i = 0; i < TAMANHOS.length; i++) {
      var el = TAMANHOS[i][0], base = TAMANHOS[i][1];
      el.style.fontSize = base + 'rem';
      if (!el.textContent || el.scrollWidth <= el.clientWidth + 1) continue;
      var fator = Math.max(MINIMO, (el.clientWidth / el.scrollWidth) * 0.98);
      el.style.fontSize = (base * fator) + 'rem';
    }
  }

  // Everything is in rem, so the whole card follows the size of the page.
  function ajustarTamanho() {
    var w = window.innerWidth || 1920, h = window.innerHeight || 1080;
    var pagina = Math.min(w / 1920, h / 1080);
    document.documentElement.style.fontSize = (16 * escala * pagina) + 'px';
    ajustarTexto();
  }
  window.addEventListener('resize', ajustarTamanho);
  ajustarTamanho();
  var ESCONDIDO = { visivel: false, nome: '', subtitulo: '' };
  var desejado = ESCONDIDO; // last state from the app
  var noEcra = null;        // { nome, subtitulo } on screen, or null
  var aSair = false;

  // Changing the name while visible = slide out, then in with the new one.
  function processar() {
    if (aSair) return;
    var quer = desejado.visivel ? desejado : null;
    if (noEcra && (!quer || quer.nome !== noEcra.nome || quer.subtitulo !== noEcra.subtitulo)) {
      aSair = true;
      noEcra = null;
      cartao.classList.remove('dentro');
      setTimeout(function () { aSair = false; processar(); }, DURACAO);
      return;
    }
    if (!noEcra && quer) {
      elNome.textContent = quer.nome;
      elSub.textContent = quer.subtitulo || '';
      ajustarTexto();
      noEcra = { nome: quer.nome, subtitulo: quer.subtitulo };
      void cartao.offsetWidth; // start the transition from the hidden position
      cartao.classList.add('dentro');
    }
  }

  function aplicarCores(c) {
    if (!c) return;
    var s = document.documentElement.style;
    s.setProperty('--fundo', c.fundo);
    s.setProperty('--texto', c.texto);
    s.setProperty('--destaque', c.destaque);
  }

  var es = null, ultimo = Date.now(), semLigacao = null, religar = null;

  function agendarReligar() {
    if (!religar) religar = setTimeout(function () { religar = null; ligar(); }, 3000);
  }

  function ligar() {
    if (es) es.close();
    ultimo = Date.now();
    es = new EventSource('/eventos');
    es.onopen = function () {
      ultimo = Date.now();
      clearTimeout(semLigacao);
      semLigacao = null;
    };
    // The server sends the whole state on every (re)connection, so it is always restored
    es.onmessage = function (e) {
      ultimo = Date.now();
      var d;
      try { d = JSON.parse(e.data); } catch (x) { return; }
      aplicarCores(d.cores);
      desejado = d;
      processar();
    };
    es.addEventListener('ping', function () { ultimo = Date.now(); });
    es.onerror = function () {
      // App closed: hide after 5 s so a card is never stuck on the stream
      if (!semLigacao) semLigacao = setTimeout(function () { desejado = ESCONDIDO; processar(); }, 5000);
      if (es.readyState === EventSource.CLOSED) agendarReligar();
    };
  }

  // No message or heartbeat for 40 s: the connection is dead even if it looks open
  setInterval(function () { if (Date.now() - ultimo > 40000) ligar(); }, 10000);
  ligar();
})();
</script>
</body>
</html>
`;
