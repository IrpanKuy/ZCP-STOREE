/**
 * Service Manajemen Notepad di Menu Pesanan
 * Menyimpan ke Firestore (`notepads`) dengan fallback otomatis ke localStorage
 * apabila aturan Firestore belum dipublish atau offline.
 */
import { ZcpFirebase } from '../firebase-config.js';

var NOTEPAD_COLLECTION = 'notepads';
var LOCAL_STORAGE_KEY = 'zcp_pesanan_notepads_v1';

function getCurrentActor() {
  try {
    var auth = ZcpFirebase && typeof ZcpFirebase.getAuth === 'function' ? ZcpFirebase.getAuth() : null;
    var u = auth && auth.currentUser ? auth.currentUser : null;
    return {
      uid: (u && u.uid) || '',
      name: (u && (u.displayName || u.email)) || 'Admin'
    };
  } catch (e) {
    return { uid: '', name: 'Admin' };
  }
}

function toMillis(ts) {
  if (!ts) return 0;
  if (typeof ts === 'number') return isFinite(ts) ? ts : 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.toDate === 'function') return ts.toDate().getTime();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  var parsed = Date.parse(ts);
  return isNaN(parsed) ? 0 : parsed;
}

function mapNotepadDoc(doc) {
  var d = doc && typeof doc.data === 'function' ? doc.data() : {};
  return {
    id: (doc && doc.id) || '',
    title: String(d.title || ''),
    content: String(d.content || ''),
    createdByUid: String(d.createdByUid || ''),
    createdByName: String(d.createdByName || ''),
    updatedByName: String(d.updatedByName || ''),
    createdAtMs: toMillis(d.createdAt),
    updatedAtMs: toMillis(d.updatedAt) || toMillis(d.createdAt)
  };
}

function readLocalNotepads() {
  try {
    var raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    var parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(function (it) {
        return it && it.id;
      })
      .sort(function (a, b) {
        return (Number(b.updatedAtMs) || 0) - (Number(a.updatedAtMs) || 0);
      });
  } catch (e) {
    return [];
  }
}

function writeLocalNotepads(items) {
  try {
    window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(items || []));
  } catch (e) {
    // Abaikan jika storage penuh/diblokir
  }
}

function shouldFallbackToLocal(err) {
  var code = err && err.code ? String(err.code).toLowerCase() : '';
  return (
    code === 'permission-denied' ||
    code === 'unauthenticated' ||
    code === 'unavailable' ||
    code === 'failed-precondition'
  );
}

export const ZcpNotepadService = {
  listNotepads: async function () {
    var db = ZcpFirebase && typeof ZcpFirebase.getDb === 'function' ? ZcpFirebase.getDb() : null;
    if (!db) {
      return { items: readLocalNotepads(), storageMode: 'local' };
    }
    try {
      var snap = await db
        .collection(NOTEPAD_COLLECTION)
        .orderBy('updatedAt', 'desc')
        .limit(100)
        .get();
      var items = (snap && snap.docs ? snap.docs : []).map(mapNotepadDoc);
      return { items: items, storageMode: 'firestore' };
    } catch (err) {
      if (shouldFallbackToLocal(err)) {
        return { items: readLocalNotepads(), storageMode: 'local' };
      }
      throw err;
    }
  },

  createNotepad: async function (payload, preferLocal) {
    var dataIn = payload && typeof payload === 'object' ? payload : {};
    var title = String(dataIn.title || '').slice(0, 160);
    var content = String(dataIn.content || '');
    var actor = getCurrentActor();
    var nowMs = Date.now();

    function createLocal() {
      var list = readLocalNotepads();
      var item = {
        id: 'local_' + nowMs + '_' + Math.random().toString(36).slice(2, 7),
        title: title,
        content: content,
        createdByUid: actor.uid,
        createdByName: actor.name,
        updatedByName: actor.name,
        createdAtMs: nowMs,
        updatedAtMs: nowMs
      };
      writeLocalNotepads([item].concat(list));
      return { item: item, storageMode: 'local' };
    }

    var db = !preferLocal && ZcpFirebase && typeof ZcpFirebase.getDb === 'function' ? ZcpFirebase.getDb() : null;
    if (!db) {
      return createLocal();
    }

    try {
      var ref = await db.collection(NOTEPAD_COLLECTION).add({
        title: title,
        content: content,
        createdByUid: actor.uid,
        createdByName: actor.name,
        updatedByName: actor.name,
        createdAt: ZcpFirebase.serverTimestamp(),
        updatedAt: ZcpFirebase.serverTimestamp()
      });
      return {
        item: {
          id: ref.id,
          title: title,
          content: content,
          createdByUid: actor.uid,
          createdByName: actor.name,
          updatedByName: actor.name,
          createdAtMs: nowMs,
          updatedAtMs: nowMs
        },
        storageMode: 'firestore'
      };
    } catch (err) {
      if (shouldFallbackToLocal(err)) {
        return createLocal();
      }
      throw err;
    }
  },

  updateNotepad: async function (id, payload, preferLocal) {
    if (!id) throw new Error('ID notepad tidak valid.');
    var dataIn = payload && typeof payload === 'object' ? payload : {};
    var title = String(dataIn.title || '').slice(0, 160);
    var content = String(dataIn.content || '');
    var actor = getCurrentActor();
    var nowMs = Date.now();

    function updateLocal() {
      var list = readLocalNotepads();
      var found = null;
      var next = list.map(function (it) {
        if (it.id === id) {
          found = Object.assign({}, it, {
            title: title,
            content: content,
            updatedByName: actor.name,
            updatedAtMs: nowMs
          });
          return found;
        }
        return it;
      });
      if (!found) {
        found = {
          id: id,
          title: title,
          content: content,
          createdByUid: actor.uid,
          createdByName: actor.name,
          updatedByName: actor.name,
          createdAtMs: nowMs,
          updatedAtMs: nowMs
        };
        next.unshift(found);
      }
      writeLocalNotepads(next);
      return { item: found, storageMode: 'local' };
    }

    var isLocalId = String(id).indexOf('local_') === 0;
    var db =
      !preferLocal && !isLocalId && ZcpFirebase && typeof ZcpFirebase.getDb === 'function'
        ? ZcpFirebase.getDb()
        : null;
    if (!db) {
      return updateLocal();
    }

    try {
      await db.collection(NOTEPAD_COLLECTION).doc(id).update({
        title: title,
        content: content,
        updatedByName: actor.name,
        updatedAt: ZcpFirebase.serverTimestamp()
      });
      return {
        item: {
          id: id,
          title: title,
          content: content,
          updatedByName: actor.name,
          updatedAtMs: nowMs
        },
        storageMode: 'firestore'
      };
    } catch (err) {
      if (shouldFallbackToLocal(err)) {
        return updateLocal();
      }
      throw err;
    }
  },

  deleteNotepad: async function (id, preferLocal) {
    if (!id) return { storageMode: preferLocal ? 'local' : 'firestore' };

    function deleteLocal() {
      var list = readLocalNotepads().filter(function (it) {
        return it.id !== id;
      });
      writeLocalNotepads(list);
      return { storageMode: 'local' };
    }

    var isLocalId = String(id).indexOf('local_') === 0;
    var db =
      !preferLocal && !isLocalId && ZcpFirebase && typeof ZcpFirebase.getDb === 'function'
        ? ZcpFirebase.getDb()
        : null;
    if (!db) {
      return deleteLocal();
    }

    try {
      await db.collection(NOTEPAD_COLLECTION).doc(id).delete();
      return { storageMode: 'firestore' };
    } catch (err) {
      if (shouldFallbackToLocal(err)) {
        return deleteLocal();
      }
      throw err;
    }
  }
};
