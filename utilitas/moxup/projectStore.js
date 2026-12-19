// Local IndexedDB storage & portable .moxup project serialization (zero dependencies).

const DB_NAME = 'moxup-studio-db';
const DB_VERSION = 3;
const STORES = ['drafts', 'projects', 'meta', 'components', 'packs'];

const cloneJson = (v) => JSON.parse(JSON.stringify(v));

export function maxLayerSerial(layers = []) {
  let max = 0;
  for (const l of layers) {
    const m = String(l?.id || '').match(/^L(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return max;
}

export function collectReferencedAssetIds(layers = []) {
  const seen = new Set();
  for (const l of layers) {
    if (l?.type === 'image' && l.asset) seen.add(l.asset);
  }
  return [...seen];
}

export function extractProductSnapshot(state) {
  return cloneJson({
    product: state.product,
    colors: state.colors,
    shirt: state.shirt,
    banner: state.banner,
    k3: state.k3,
    finish: state.finish,
    texture: state.texture,
    print: state.print,
    pattern: state.pattern,
    layers: state.layers,
    selected: null,
    selectedIds: [],
    scene: state.scene,
    out: state.out,
    printOut: state.printOut,
    bpDims: state.bpDims || {},
  });
}

export function buildCleanProductState(productId, model, defaults) {
  const clean = cloneJson(defaults);
  clean.product = productId;
  clean.layers = [];
  clean.selected = null;
  clean.selectedIds = [];
  clean.bpDims = {};
  if (model?.finish && clean.finish) {
    clean.finish.preset = model.finish;
  }
  if (model?.texture && clean.texture) {
    clean.texture.preset = model.texture;
  }
  if (clean.scene?.bg === 'photo') {
    clean.scene.bg = 'solid';
  }
  return clean;
}

export function hasMeaningfulWork(state, model, defaults) {
  const layers = state.layers || [];
  if (layers.some((l) => !l.sample)) return true;
  if (state.pattern?.on) return true;
  if (state.bpDims && state.bpDims[state.product]) return true;
  if (state.scene?.bg === 'photo') return true;
  const c = state.colors || {}, dc = defaults.colors || {};
  if ((c.body || '').toLowerCase() !== (dc.body || '').toLowerCase()) return true;
  if (!!c.two !== !!dc.two) return true;
  if (c.two && ((c.inner || '').toLowerCase() !== (dc.inner || '').toLowerCase() || (c.handle || '').toLowerCase() !== (dc.handle || '').toLowerCase())) return true;
  const myParts = c.parts?.[state.product];
  if (myParts && Object.keys(myParts).length > 0) return true;
  if (model?.cat === 'apparel' && JSON.stringify(state.shirt) !== JSON.stringify(defaults.shirt)) return true;
  if (model?.banner && JSON.stringify(state.banner) !== JSON.stringify(defaults.banner)) return true;
  return false;
}

export function makeProjectId() {
  return `proj-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function defaultProjectName(productName, date = new Date()) {
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const d = date.getDate();
  const m = MONTHS[date.getMonth()] || '';
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${productName || 'Desain MOXUP'} · ${d} ${m} ${hh}:${mm}`.slice(0, 60);
}

export function formatShortDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${d.getDate()} ${MONTHS[d.getMonth()]}, ${hh}:${mm}`;
}

function uint8ToBase64(bytes) {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToUint8(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function blobToDataUrl(blob) {
  if (!blob) return null;
  if (typeof blob === 'string' && blob.startsWith('data:')) return blob;
  const buf = await blob.arrayBuffer();
  const mime = blob.type || 'image/png';
  return `data:${mime};base64,${uint8ToBase64(new Uint8Array(buf))}`;
}

export function dataUrlToBlob(dataUrl) {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const m = dataUrl.match(/^data:([^;,]+)?(?:;base64)?,(.*)$/s);
  if (!m) return null;
  const mime = m[1] || 'image/png';
  const bytes = base64ToUint8(m[2]);
  return new Blob([bytes], { type: mime });
}

export async function encodeProjectFile(record) {
  const encodedAssets = [];
  for (const a of record.assets || []) {
    const dataUrl = a.dataUrl || await blobToDataUrl(a.blob);
    if (!dataUrl) continue;
    encodedAssets.push({
      id: a.id,
      fileName: a.fileName || '',
      width: a.width || 0,
      height: a.height || 0,
      dataUrl,
    });
  }
  const scenePhotoDataUrl = record.scenePhotoDataUrl || await blobToDataUrl(record.scenePhotoBlob) || null;
  return {
    format: 'moxup-project',
    version: 1,
    exportedAt: Date.now(),
    project: {
      name: String(record.name || record.productName || 'Proyek MOXUP').slice(0, 60),
      productId: record.productId || record.state?.product || 'mug',
      productName: record.productName || '',
      createdAt: record.createdAt || Date.now(),
      updatedAt: record.updatedAt || Date.now(),
      thumbDataUrl: record.thumbDataUrl || null,
      state: cloneJson(record.state),
      assets: encodedAssets,
      scenePhotoDataUrl,
    },
  };
}

export function decodeProjectFile(raw) {
  const obj = typeof raw === 'string' ? JSON.parse(raw) : raw;
  if (!obj || obj.format !== 'moxup-project' || obj.version !== 1 || !obj.project?.state) {
    throw new Error('Format file proyek MOXUP tidak valid.');
  }
  const p = obj.project;
  const assets = [];
  for (const a of p.assets || []) {
    const blob = dataUrlToBlob(a.dataUrl);
    if (!a.id || !blob) continue;
    assets.push({
      id: String(a.id),
      fileName: String(a.fileName || ''),
      width: Number(a.width) || 0,
      height: Number(a.height) || 0,
      blob,
    });
  }
  const scenePhotoBlob = dataUrlToBlob(p.scenePhotoDataUrl);
  return {
    name: String(p.name || 'Proyek Impor').slice(0, 60),
    productId: String(p.productId || p.state.product || 'mug'),
    productName: String(p.productName || ''),
    createdAt: Number(p.createdAt) || Date.now(),
    updatedAt: Date.now(),
    thumbDataUrl: typeof p.thumbDataUrl === 'string' ? p.thumbDataUrl : null,
    state: cloneJson(p.state),
    assets,
    scenePhotoBlob,
  };
}

// ---------- storage drivers ----------
function createIdbDriver() {
  let dbPromise = null;
  const open = () => {
    if (dbPromise) return dbPromise;
    if (typeof indexedDB === 'undefined') return Promise.reject(new Error('IndexedDB tidak tersedia.'));
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains('drafts')) db.createObjectStore('drafts', { keyPath: 'productId' });
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'key' });
      if (!db.objectStoreNames.contains('components')) db.createObjectStore('components', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('packs')) db.createObjectStore('packs', { keyPath: 'id' });
    };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  };
  const txRun = async (storeName, mode, fn) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const store = tx.objectStore(storeName);
      const req = fn(store);
      let result;
      if (req && typeof req === 'object' && 'onsuccess' in req) {
        req.onsuccess = () => { result = req.result; };
      }
      tx.oncomplete = () => resolve(result);
      tx.onerror = () => reject(tx.error || req?.error);
      tx.onabort = () => reject(tx.error || new Error('Transaksi dibatalkan'));
    });
  };
  return {
    get: (s, k) => txRun(s, 'readonly', (st) => st.get(k)),
    put: (s, v) => txRun(s, 'readwrite', (st) => st.put(v)),
    del: (s, k) => txRun(s, 'readwrite', (st) => st.delete(k)),
    getAll: (s) => txRun(s, 'readonly', (st) => st.getAll()),
  };
}

export function createMemoryDriver() {
  const stores = Object.fromEntries(STORES.map((s) => [s, new Map()]));
  const keyOf = (s, v) => (s === 'drafts' ? v.productId : (s === 'projects' || s === 'components' || s === 'packs') ? v.id : v.key);
  return {
    get: async (s, k) => stores[s]?.get(k),
    put: async (s, v) => { stores[s]?.set(keyOf(s, v), v); return keyOf(s, v); },
    del: async (s, k) => { stores[s]?.delete(k); },
    getAll: async (s) => [...(stores[s]?.values() || [])],
  };
}

export function createProjectRepo(driver = createIdbDriver()) {
  const byNewest = (a, b) => (b.updatedAt || 0) - (a.updatedAt || 0);
  return {
    async saveDraft(draft) {
      if (!draft?.productId) return null;
      const rec = { ...draft, updatedAt: draft.updatedAt || Date.now() };
      await driver.put('drafts', rec);
      return rec;
    },
    async getDraft(productId) {
      return (await driver.get('drafts', productId)) || null;
    },
    async listDrafts() {
      return (await driver.getAll('drafts')).sort(byNewest);
    },
    async deleteDraft(productId) {
      await driver.del('drafts', productId);
    },
    async saveProject(project) {
      const now = Date.now();
      const rec = {
        ...project,
        id: project.id || makeProjectId(),
        name: String(project.name || project.productName || 'Proyek MOXUP').trim().slice(0, 60) || 'Proyek MOXUP',
        createdAt: project.createdAt || now,
        updatedAt: now,
        layerCount: project.state?.layers?.filter((l) => !l.sample).length ?? (project.state?.layers?.length || 0),
      };
      await driver.put('projects', rec);
      return rec;
    },
    async getProject(id) {
      return (await driver.get('projects', id)) || null;
    },
    async listProjects() {
      return (await driver.getAll('projects')).sort(byNewest);
    },
    async deleteProject(id) {
      await driver.del('projects', id);
    },
    async duplicateProject(id, nextName) {
      const src = await driver.get('projects', id);
      if (!src) return null;
      const now = Date.now();
      const copy = {
        ...cloneJson({ ...src, assets: undefined, scenePhotoBlob: undefined }),
        assets: (src.assets || []).map((a) => ({ ...a })),
        scenePhotoBlob: src.scenePhotoBlob || null,
        id: makeProjectId(),
        name: String(nextName || `${src.name} (Salinan)`).slice(0, 60),
        createdAt: now,
        updatedAt: now,
      };
      await driver.put('projects', copy);
      return copy;
    },
    async setSession(session) {
      const rec = { key: 'session', ...session, updatedAt: Date.now() };
      await driver.put('meta', rec);
      return rec;
    },
    async getSession() {
      return (await driver.get('meta', 'session')) || null;
    },
    async saveComponent(comp) {
      const now = Date.now();
      const rec = {
        ...comp,
        id: comp.id || `cmp_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        name: String(comp.name || 'Ornamen Grup').trim().slice(0, 48) || 'Ornamen Grup',
        createdAt: comp.createdAt || now,
        updatedAt: now,
      };
      await driver.put('components', rec);
      return rec;
    },
    async getComponent(id) {
      return (await driver.get('components', id)) || null;
    },
    async listComponents() {
      return (await driver.getAll('components')).sort(byNewest);
    },
    async deleteComponent(id) {
      await driver.del('components', id);
    },

    // Paket mockup (.moxpack) terpasang — metadata + Blob aset
    async savePack(pack) {
      if (!pack?.id) return null;
      const now = Date.now();
      const rec = {
        ...pack,
        id: String(pack.id),
        installedAt: Number(pack.installedAt) || now,
        updatedAt: now,
      };
      await driver.put('packs', rec);
      return rec;
    },
    async getPack(id) {
      return (await driver.get('packs', id)) || null;
    },
    async listPacks() {
      return (await driver.getAll('packs')).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    },
    async deletePack(id) {
      await driver.del('packs', id);
    },
  };
}
