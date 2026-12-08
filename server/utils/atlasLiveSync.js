const mongoose = require('mongoose');
const { emitCompanySettingsChanged, emitDataChanged } = require('./settingsSyncBus');

const WATCHED_COLLECTIONS = new Set([
  'settings',
  'users',
  'companies',
  'rawmaterials',
  'products',
  'stocktransactions',
  'purchases',
  'customers',
  'suppliers',
  'stockrequests',
  'consumptions',
  'salesclosings',
  'salesroutes',
  'notifications',
  'remoteerpconnections',
  'employees',
  'categories',
  'salesrecords',
  'inventorycounts',
]);

const SETTINGS_TRIGGER_COLLECTIONS = new Set(['settings', 'users', 'companies']);

let activeStream = null;
let restartTimer = null;
let isStarting = false;

const updateDbChangeStreamFlag = (active) => {
  try {
    const dbMod = require('../config/db');
    if (typeof dbMod.setChangeStreamActive === 'function') {
      dbMod.setChangeStreamActive(active);
    }
  } catch {}
};

const closeStreamQuietly = async () => {
  if (activeStream) {
    try {
      await activeStream.close();
    } catch {}
    activeStream = null;
  }
  updateDbChangeStreamFlag(false);
};

const scheduleRestart = (delayMs = 5000) => {
  if (restartTimer) return;
  restartTimer = setTimeout(() => {
    restartTimer = null;
    startAtlasLiveSync();
  }, delayMs);
};

const startAtlasLiveSync = () => {
  if (activeStream || isStarting) return;
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) return;

  isStarting = true;
  try {
    const pipeline = [
      {
        $match: {
          'ns.coll': { $in: Array.from(WATCHED_COLLECTIONS) },
          operationType: { $in: ['insert', 'update', 'replace', 'delete'] },
        },
      },
    ];

    const stream = mongoose.connection.db.watch(pipeline, {
      fullDocument: 'updateLookup',
    });

    activeStream = stream;
    isStarting = false;
    updateDbChangeStreamFlag(true);
    console.log('[LIVE-SYNC] MongoDB Atlas Change Stream active for cross-host real-time updates.');

    stream.on('change', (change) => {
      try {
        const coll = change?.ns?.coll;
        if (!coll) return;
        const op = change.operationType || 'update';
        const docId = change.documentKey?._id || null;
        const rawCompany =
          change.fullDocument?.company?._id ||
          change.fullDocument?.company ||
          (coll === 'companies' ? docId : null);
        const companyId = rawCompany ? String(rawCompany) : null;

        if (SETTINGS_TRIGGER_COLLECTIONS.has(coll)) {
          emitCompanySettingsChanged(companyId, `atlas:${coll}:${op}`);
        }

        emitDataChanged({
          collection: coll,
          operationType: op,
          documentId: docId,
          companyId,
          source: 'atlas-change-stream',
        });
      } catch (err) {
        console.warn('[LIVE-SYNC] Change handler warning:', err.message);
      }
    });

    stream.on('error', async (err) => {
      const msg = err?.message || '';
      await closeStreamQuietly();
      // Gracefully stop retrying only when running on standalone MongoDB without replica set
      if (err?.code === 40573 || /only supported on replica sets/i.test(msg)) {
        console.warn('[LIVE-SYNC] Change Streams require a replica set (disabled in standalone mode).');
        return;
      }
      console.warn('[LIVE-SYNC] Change Stream interrupted, retrying cleanly:', msg);
      scheduleRestart(5000);
    });

    stream.on('close', () => {
      activeStream = null;
      updateDbChangeStreamFlag(false);
    });
  } catch (err) {
    isStarting = false;
    updateDbChangeStreamFlag(false);
    console.warn('[LIVE-SYNC] Could not initialize Change Stream:', err.message);
  }
};

const restartAtlasLiveSync = async () => {
  await closeStreamQuietly();
  startAtlasLiveSync();
};

module.exports = {
  startAtlasLiveSync,
  restartAtlasLiveSync,
  closeStreamQuietly,
};
