import { app, BrowserWindow, clipboard, dialog, ipcMain, IpcMainEvent, screen, shell } from 'electron';
import { spawn } from 'child_process';
import * as path from 'path';
import { atualizarUi, ctx, viva } from './contexto';
import { carregarEventoOffline, contarPendentes, dadosOffline, definirEvento, difundir, enviarMensagem, estadoAtual, executarComando } from './estado-culto';
import { abrirProjecaoDoCulto, aoRemoverEcra, criarJanelaPrincipal, voltarParaOnline } from './janelas';
import { iniciarLogger, pastaLogs } from './logger';
import { pararLouvorJA, testarLouvorJA, tocarNoLouvorJA } from './louvorja';
import { iniciarMenuETray } from './menu';
import { aoMudarObs, aplicarDefinicoesObs, AUTO_ESCONDER_OPCOES, definirAutoEsconder, esconderCartao, infoObs, iniciarObs, mostrarCartao, pararObs, portaValida } from './obs';
import { agendarSincronizacaoSilenciosa, aoMudarIgreja, sincronizar } from './offline-sync';
import { localizarPastas } from './powerpoint';
import { mudarSite, urlSite } from './ligacao';
import { gravar, iniciarStore, ler } from './store';
import { ligarSupabase } from './supabase';
import { ComandoCulto } from './tipos';
import { iniciarAtualizacoes } from './updater';

// ============================================
// Squirrel (Windows installer) events — must run before anything else
// ============================================

function tratarEventoSquirrel(): boolean {
  if (process.platform !== 'win32' || process.argv.length === 1) return false;

  const updateExe = path.resolve(path.dirname(process.execPath), '..', 'Update.exe');
  const exeName = path.basename(process.execPath);
  const correr = (args: string[]) => {
    try { spawn(updateExe, args, { detached: true }); } catch (e) { console.error('Squirrel:', e); }
  };

  switch (process.argv[1]) {
    case '--squirrel-install':
    case '--squirrel-updated':
      correr(['--createShortcut', exeName]);
      setTimeout(app.quit, 1000);
      return true;
    case '--squirrel-uninstall':
      correr(['--removeShortcut', exeName]);
      setTimeout(app.quit, 1000);
      return true;
    case '--squirrel-obsolete':
      app.quit();
      return true;
  }
  return false;
}

// ============================================
// IPC
// ============================================

/** Commands come from web content too — only accept the known shapes. */
function comandoValido(c: unknown): c is ComandoCulto {
  if (c === 'next' || c === 'previous' || c === 'stop' || c === 'reset') return true;
  return typeof c === 'object' && c !== null && Number.isInteger((c as { ir?: unknown }).ir);
}

/** Name card text: one line, trimmed, at most 80 characters. */
function textoCartao(v: unknown): string {
  if (typeof v !== 'string') return '';
  return v.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).trim();
}

/** The OBS card is only driven from the controller window. */
const doControlo = (e: IpcMainEvent) => viva(ctx.controllerWindow) && e.sender === ctx.controllerWindow.webContents;

function registarIpc() {
  // Main window (web panel + offline page)
  ipcMain.handle('get-offline-data', () => dadosOffline());
  ipcMain.handle('sync-data', () => sincronizar());
  ipcMain.on('set-igreja', (_e, id: unknown) => { if (Number.isInteger(id)) aoMudarIgreja(id as number); });
  ipcMain.on('offline:abrir-evento', (_e, id: unknown) => { if (Number.isInteger(id)) carregarEventoOffline(id as number); });
  ipcMain.on('offline:fechar-evento', () => definirEvento(null));
  ipcMain.on('culto:abrir-projecao', () => abrirProjecaoDoCulto());
  ipcMain.on('culto:voltar-online', () => voltarParaOnline());

  // Shared by controller, offline page and offline projection
  const comando = (_e: unknown, c: unknown) => { if (comandoValido(c)) executarComando(c); };
  ipcMain.on('culto:comando', comando);
  ipcMain.on('controller-command', comando);
  ipcMain.on('culto:pedir-estado', (e) => e.sender.send('estado-culto', estadoAtual()));
  ipcMain.on('culto:mensagem', (_e, texto: unknown) => {
    if (texto === null) enviarMensagem(null);
    else if (typeof texto === 'string' && texto.trim()) enviarMensagem(texto.trim().slice(0, 200));
  });
  ipcMain.on('controller-request-state', () => difundir());

  // LouvorJA (controller)
  ipcMain.handle('louvorja:tocar', (_e, texto: unknown, opcoes: unknown) => {
    if (typeof texto !== 'string' || !texto.trim()) return { estado: 'erro', mensagem: 'Este item não tem música.' };
    const o = (typeof opcoes === 'object' && opcoes) ? opcoes as { id?: unknown; escolher?: unknown } : {};
    return tocarNoLouvorJA(texto.slice(0, 200), {
      id: Number.isInteger(o.id) && (o.id as number) > 0 ? o.id as number : undefined,
      escolher: o.escolher === true,
    });
  });
  ipcMain.handle('louvorja:parar', () => pararLouvorJA());

  // OBS name card (controller only)
  ipcMain.on('obs:mostrar', (e, d: unknown) => {
    if (!doControlo(e) || typeof d !== 'object' || !d) return;
    const { nome, subtitulo } = d as { nome?: unknown; subtitulo?: unknown };
    const n = textoCartao(nome);
    if (n) mostrarCartao(n, textoCartao(subtitulo));
  });
  ipcMain.on('obs:esconder', (e) => { if (doControlo(e)) esconderCartao(); });
  ipcMain.on('obs:auto-esconder', (e, s: unknown) => {
    if (doControlo(e) && AUTO_ESCONDER_OPCOES.includes(s as number)) definirAutoEsconder(s as number);
  });

  // Settings window
  ipcMain.handle('definicoes:obter', () => {
    const principal = screen.getPrimaryDisplay().id;
    const offline = ler('offlineData');
    return {
      pastaCultos: ler('pastaCultos') ?? '',
      ficheiroModelo: ler('ficheiroModelo') ?? '',
      projectionDisplayId: ler('projectionDisplayId') ?? null,
      ecras: screen.getAllDisplays().map((d, i) => ({
        id: d.id,
        nome: `Ecrã ${i + 1}: ${d.bounds.width}x${d.bounds.height}${d.id === principal ? ' (principal)' : ''}`,
      })),
      detetado: localizarPastas(),
      igreja: offline?.igreja ?? null,
      ultimaSincronizacao: offline?.lastSync ?? null,
      pendentes: contarPendentes(),
      versao: app.getVersion(),
      site: urlSite(),
      sitePersonalizado: !!ler('ligacao'),
      louvorjaEndereco: ler('louvorjaEndereco') ?? '',
      louvorjaToken: ler('louvorjaToken') ?? '',
      obs: infoObs(),
    };
  });
  ipcMain.handle('definicoes:guardar', async (_e, d: {
    pastaCultos?: string; ficheiroModelo?: string; projectionDisplayId?: number | null; louvorjaEndereco?: string; louvorjaToken?: string;
    obsAtivo?: unknown; obsPorta?: unknown; obsRede?: unknown; obsNomeCompleto?: unknown;
  }) => {
    if ('pastaCultos' in d) gravar('pastaCultos', d.pastaCultos);
    if ('ficheiroModelo' in d) gravar('ficheiroModelo', d.ficheiroModelo);
    if ('projectionDisplayId' in d) gravar('projectionDisplayId', d.projectionDisplayId ?? undefined);
    if ('louvorjaEndereco' in d) gravar('louvorjaEndereco', String(d.louvorjaEndereco ?? '').trim());
    if ('louvorjaToken' in d) gravar('louvorjaToken', String(d.louvorjaToken ?? '').trim());
    if (typeof d.obsAtivo === 'boolean') gravar('obsAtivo', d.obsAtivo);
    if (typeof d.obsRede === 'boolean') gravar('obsRede', d.obsRede);
    if (portaValida(d.obsPorta)) gravar('obsPorta', d.obsPorta);
    if (typeof d.obsNomeCompleto === 'boolean') {
      gravar('obsNomeCompleto', d.obsNomeCompleto);
      difundir(); // the controller rebuilds the person buttons
    }
    if ('obsAtivo' in d || 'obsRede' in d || 'obsPorta' in d) await aplicarDefinicoesObs();
    atualizarUi();
    return true;
  });
  ipcMain.handle('definicoes:copiar', (_e, texto: unknown) => {
    if (typeof texto === 'string') clipboard.writeText(texto.slice(0, 500));
  });
  ipcMain.handle('definicoes:escolher-pasta', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win!, { title: 'Pasta "Cultos"', properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.handle('definicoes:escolher-ficheiro', async (e) => {
    const win = BrowserWindow.fromWebContents(e.sender);
    const r = await dialog.showOpenDialog(win!, {
      title: 'Modelo do PowerPoint',
      properties: ['openFile'],
      filters: [{ name: 'PowerPoint', extensions: ['pptx', 'ppt', 'potx'] }],
    });
    return r.canceled ? null : r.filePaths[0];
  });
  ipcMain.on('definicoes:abrir-logs', () => shell.openPath(pastaLogs()));
  ipcMain.handle('definicoes:sincronizar', () => sincronizar());
  ipcMain.handle('definicoes:mudar-site', (_e, texto: unknown) => mudarSite(typeof texto === 'string' ? texto.slice(0, 300) : ''));
  ipcMain.handle('definicoes:testar-louvorja', () => testarLouvorJA());
}

// ============================================
// App lifecycle
// ============================================

if (!tratarEventoSquirrel()) {
  // A second copy would fight over the projector — focus the first one instead.
  if (!app.requestSingleInstanceLock()) {
    app.quit();
  } else {
    app.on('second-instance', () => criarJanelaPrincipal());

    app.whenReady().then(async () => {
      iniciarLogger();
      try {
        await iniciarStore();
      } catch (err) {
        console.error('Falha ao iniciar a store:', err);
      }
      ligarSupabase(); // another church's installation, if chosen in Definições

      registarIpc();
      // OBS name card: the controller follows it through the culto state
      aoMudarObs(difundir);
      iniciarObs(); // never rejects — a busy port shows up in Definições
      iniciarMenuETray();
      criarJanelaPrincipal();
      iniciarAtualizacoes();
      agendarSincronizacaoSilenciosa();

      screen.on('display-added', atualizarUi);
      screen.on('display-removed', () => {
        aoRemoverEcra();
        atualizarUi();
      });

      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) criarJanelaPrincipal();
      });
    });

    app.on('before-quit', () => {
      ctx.aSair = true;
      pararObs();
    });

    app.on('window-all-closed', () => {
      if (process.platform !== 'darwin') app.quit();
    });
  }
}
