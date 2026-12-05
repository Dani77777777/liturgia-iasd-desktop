import { app } from 'electron';
import { DEV_URL, PROD_URL, SUPABASE_ANON_KEY, SUPABASE_URL, USE_DEV } from './config';
import { gravar, ler } from './store';

// Which installation this app talks to. One installer serves every church:
// in Definições you type the address of the church's site, and the app asks
// that site (/api/ligacao) for its Supabase. Nothing set = the original site
// (Abrantes / Tomar / Entroncamento).

export interface Ligacao {
  site: string;
  supabaseUrl: string;
  supabaseAnonKey: string;
}

const local = (host: string) => host === 'localhost' || host === '127.0.0.1' || host === '[::1]';

/** Address of the website the panel opens. */
export function urlSite(): string {
  if (USE_DEV) return DEV_URL;
  return ler('ligacao')?.site ?? PROD_URL;
}

export function dadosSupabase(): { url: string; chave: string } {
  const l = ler('ligacao');
  return l ? { url: l.supabaseUrl, chave: l.supabaseAnonKey } : { url: SUPABASE_URL, chave: SUPABASE_ANON_KEY };
}

/**
 * "liturgia-lisboa.vercel.app" → "https://liturgia-lisboa.vercel.app" (origin only).
 * http:// only for this computer (tests). Null if it is not an address.
 */
export function normalizarSite(texto: string): string | null {
  let t = (texto || '').trim();
  if (!t) return null;
  if (!/^https?:\/\//i.test(t)) t = `${/^(localhost|127\.0\.0\.1)(:|\/|$)/i.test(t) ? 'http' : 'https'}://${t}`;
  try {
    const u = new URL(t);
    if (u.protocol === 'http:' && !local(u.hostname)) u.protocol = 'https:';
    if (!u.hostname.includes('.') && !local(u.hostname)) return null;
    return u.origin;
  } catch {
    return null;
  }
}

function urlValido(texto: unknown): texto is string {
  if (typeof texto !== 'string') return false;
  try {
    const u = new URL(texto);
    return u.protocol === 'https:' || (u.protocol === 'http:' && local(u.hostname));
  } catch {
    return false;
  }
}

/** Ask the site which Supabase it uses. */
export async function obterLigacao(site: string): Promise<Ligacao> {
  let r: Response;
  try {
    r = await fetch(`${site}/api/ligacao`, { signal: AbortSignal.timeout(10000), headers: { Accept: 'application/json' } });
  } catch {
    throw new Error(`Não foi possível abrir ${site}. Confirme o endereço e a ligação à internet.`);
  }
  if (r.status === 404) throw new Error('Este site não é a Liturgia IASD (ou está numa versão antiga, sem /api/ligacao).');
  let d: { app?: unknown; supabaseUrl?: unknown; supabaseAnonKey?: unknown; erro?: unknown };
  try {
    d = await r.json();
  } catch {
    throw new Error('Este site não é a Liturgia IASD.');
  }
  if (!r.ok) throw new Error(typeof d.erro === 'string' ? d.erro : `O site respondeu com erro ${r.status}.`);
  if (d.app !== 'liturgia-iasd' || !urlValido(d.supabaseUrl) || typeof d.supabaseAnonKey !== 'string' || !d.supabaseAnonKey) {
    throw new Error('Este site não é a Liturgia IASD.');
  }
  return { site, supabaseUrl: d.supabaseUrl.replace(/\/+$/, ''), supabaseAnonKey: d.supabaseAnonKey };
}

/**
 * Point the app at another installation (empty = the original one).
 * Clears the offline copy (it belongs to the other database) and restarts.
 */
export async function mudarSite(texto: string): Promise<{ ok: boolean; erro?: string; site?: string; reinicia?: boolean }> {
  if (USE_DEV) return { ok: false, erro: 'Em modo de desenvolvimento usa-se sempre o site local.' };
  const site = texto.trim() ? normalizarSite(texto) : PROD_URL;
  if (!site) return { ok: false, erro: 'Endereço inválido. Exemplo: liturgia-lisboa.vercel.app' };
  if (site === urlSite()) return { ok: true, site, reinicia: false };
  if (Object.keys(ler('pendentes') || {}).length > 0) {
    return { ok: false, erro: 'Há alterações feitas offline por enviar. Ligue-se à internet e sincronize antes de mudar de site.' };
  }

  let ligacao: Ligacao;
  try {
    ligacao = await obterLigacao(site);
  } catch (e) {
    return { ok: false, erro: (e as Error).message };
  }

  const original = site === PROD_URL && ligacao.supabaseUrl === SUPABASE_URL;
  gravar('ligacao', original ? null : ligacao);
  gravar('offlineData', null);
  gravar('pendentes', null);
  gravar('lastIgrejaId', null);
  gravar('louvorjaEscolhas', null);
  console.log(`Site mudado para ${site} (Supabase ${ligacao.supabaseUrl}). A reiniciar.`);

  setTimeout(() => {
    app.relaunch();
    app.exit(0);
  }, 1500);
  return { ok: true, site, reinicia: true };
}
