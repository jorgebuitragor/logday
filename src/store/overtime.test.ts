// Horas extra con el store real y un disco en memoria: la herramienta MCP
// `create_overtime` (specs/agentes-mcp R11b–R11e) y los archivos de mes
// dañados.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const env = vi.hoisted(() => {
  const storage = new Map<string, string>();
  const localStorage = {
    getItem: (k: string) => storage.get(k) ?? null,
    setItem: (k: string, v: string) => { storage.set(k, String(v)); },
    removeItem: (k: string) => { storage.delete(k); },
    clear: () => storage.clear(),
  };
  Object.assign(globalThis, {
    localStorage,
    window: Object.assign(globalThis, { addEventListener: () => {}, removeEventListener: () => {} }),
  });
  return { storage, files: new Map<string, string>() };
});

vi.mock('@tauri-apps/api/core', () => ({
  invoke: async (cmd: string, args: Record<string, string>) => {
    switch (cmd) {
      case 'path_exists':
        return env.files.has(args.path);
      case 'write_file':
        env.files.set(args.path, args.content);
        return;
      case 'read_file':
        if (!env.files.has(args.path)) throw new Error('ENOENT');
        return env.files.get(args.path);
      case 'list_dir':
        return [];
      default:
        return null;
    }
  },
}));
vi.mock('@tauri-apps/plugin-websocket', () => ({ default: { connect: async () => ({}) } }));
vi.mock('@tauri-apps/plugin-updater', () => ({ check: async () => null }));
vi.mock('@tauri-apps/api/app', () => ({ getVersion: async () => '0.0.0' }));
vi.mock('@tauri-apps/plugin-process', () => ({ relaunch: async () => {} }));

const { useAppStore, overtimeMonthFilePath, readOvertimeMonthFile } = await import('./appStore');
const { handleMcpMessage } = await import('../extensions/mcp/protocol');
const { LOGDAY_TOOLS } = await import('../extensions/mcp/tools');
const { storeToolDeps } = await import('../extensions/mcp/storeTools');
const initial = useAppStore.getState();

const SEPTEMBER = overtimeMonthFilePath('/d', '2026', '09');
const BROKEN = '---\n{"entries": [\n---\n';
const NEW = { date: '2026-09-15', start: '18:00', end: '20:00', activity: 'Soporte', requestedBy: 'DSI' };

async function callCreate(args: Record<string, unknown>) {
  const raw = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'create_overtime', arguments: args } });
  const res = await handleMcpMessage(raw, {
    tools: LOGDAY_TOOLS, deps: storeToolDeps, allowWrites: () => false, allowOvertime: () => true, serverVersion: '0',
  });
  const { content, isError } = JSON.parse(res!).result;
  return { isError: !!isError, text: content[0].text as string };
}

const toasts = () => JSON.stringify(useAppStore.getState().toasts);

beforeEach(() => {
  env.files.clear();
  env.storage.clear();
  useAppStore.setState({ ...initial, basePath: '/d', overtimeMonth: '2026-10', overtimeMonths: [], overtimeEntries: [] }, true);
});

describe('create_overtime con el store', () => {
  it('guarda en el mes de la fecha, calcula las horas y no cambia el mes a la vista', async () => {
    const res = await callCreate(NEW);
    expect(res.isError).toBe(false);
    const saved = await readOvertimeMonthFile('/d', '2026-09');
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({ actividad: 'Soporte', totalHoras: 2, extrasDiurnas: 1, extrasNocturnas: 1 });
    expect(useAppStore.getState()).toMatchObject({ overtimeMonth: '2026-10', overtimeEntries: [], overtimeMonths: ['2026-09'] });
  });

  it('refresca la lista si ya es el mes a la vista', async () => {
    useAppStore.setState({ overtimeMonth: '2026-09' });
    await callCreate(NEW);
    expect(useAppStore.getState().overtimeEntries).toHaveLength(1);
  });

  it('la segunda igual se rechaza', async () => {
    await callCreate(NEW);
    expect((await callCreate(NEW)).text).toContain('overlaps');
    expect(await readOvertimeMonthFile('/d', '2026-09')).toHaveLength(1);
  });

  it('con el archivo dañado no escribe', async () => {
    env.files.set(SEPTEMBER, BROKEN);
    expect((await callCreate(NEW)).text).toContain('overtime file of 2026-09 cannot be read');
    expect(env.files.get(SEPTEMBER)).toBe(BROKEN);
  });
});

describe('archivo de mes dañado desde la app', () => {
  const input = {
    fecha: '2026-09-15', horaInicio: '18:00', horaFinal: '20:00', actividad: 'x', solicitadaPor: '', observaciones: 'pay',
  };

  it('guardar falla, avisa y deja el archivo como estaba', async () => {
    env.files.set(SEPTEMBER, BROKEN);
    await expect(useAppStore.getState().saveOvertimeEntry(input)).rejects.toThrow();
    expect(env.files.get(SEPTEMBER)).toBe(BROKEN);
    expect(toasts()).toContain('2026-09');
  });

  it('abrir el mes avisa en vez de mostrarlo vacío sin explicación', async () => {
    env.files.set(SEPTEMBER, BROKEN);
    await useAppStore.getState().loadOvertimeMonth('2026-09');
    expect(useAppStore.getState().overtimeEntries).toEqual([]);
    expect(toasts()).toContain('2026-09');
  });
});
