// Dependencias reales de las herramientas MCP: lecturas de disco y
// escrituras con las acciones del store (specs/agentes-mcp R14).
import type { Note } from '../../types/note';
import {
  useAppStore, dailyMonthFilePath, notesDir, noteFolderDir, readNoteFromPath,
  readOvertimeMonthFile,
} from '../../store/appStore';
import { fs } from '../../lib/invoke';
import { readAllTasks } from '../../lib/allTasks';
import { parseDailyFile } from '../../lib/dailyFileFormat';
import { localISODate } from '../../lib/localDate';
import { ToolError, type LogdayToolDeps } from './tools';

function basePathOrThrow(): string {
  const { basePath } = useAppStore.getState();
  if (!basePath) throw new Error('Logday has no data folder yet');
  return basePath;
}

async function readNotesIn(dir: string): Promise<Note[]> {
  try {
    const entries = await fs.listDir(dir);
    const files = entries.filter((e) => !e.is_dir && e.name.endsWith('.md'));
    const notes = await Promise.all(files.map((f) => readNoteFromPath(f.path)));
    return notes.filter((n): n is Note => n !== null);
  } catch {
    return [];
  }
}

export const storeToolDeps: LogdayToolDeps = {
  listProjects: async () => useAppStore.getState().projects,

  readAllTasks,

  createTask: ({ title, project, content, due, tags, status }) =>
    // `open: false`: lo que crea el agente no le cambia la tarea abierta al usuario.
    useAppStore.getState().createTask(title, project, content, undefined, { due, tags, status, open: false }),

  updateTask: (next, prev) => useAppStore.getState().updateTask(next, { prev }),

  readDaily: async (date) => {
    const basePath = basePathOrThrow();
    try {
      const raw = await fs.readFile(dailyMonthFilePath(basePath, date.slice(0, 4), date.slice(5, 7)));
      return parseDailyFile(raw)[date] ?? '';
    } catch {
      return ''; // el mes todavía no tiene archivo
    }
  },

  saveDaily: (date, text, base) => useAppStore.getState().saveDailyEntry(date, text, base),

  today: () => localISODate(),

  listNoteFolders: async () => useAppStore.getState().noteFolders,

  readAllNotes: async () => {
    const basePath = basePathOrThrow();
    const folders = useAppStore.getState().noteFolders;
    const lists = await Promise.all([
      readNotesIn(notesDir(basePath)),
      ...folders.map((f) => readNotesIn(noteFolderDir(basePath, f))),
    ]);
    return lists.flat();
  },

  createNote: (input) => useAppStore.getState().createNoteWith(input),

  readOvertime: async (month) => {
    try {
      return await readOvertimeMonthFile(basePathOrThrow(), month);
    } catch (err) {
      throw new ToolError(`The overtime file of ${month} cannot be read (${err instanceof Error ? err.message : String(err)})`);
    }
  },

  createOvertime: async (input) => {
    // `navigate: false`: lo que registra el agente no le cambia el mes abierto al usuario.
    const entry = await useAppStore.getState().saveOvertimeEntry(input, { navigate: false });
    if (!entry) throw new Error('Logday has no data folder yet');
    return entry;
  },
};
