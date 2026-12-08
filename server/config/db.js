const mongoose = require('mongoose');

// Track connection state & diagnostics so localhost and Aletcloud
// never silently fall out of sync onto an ephemeral RAM DB.
let connectionPromise = null;
let mongoServer = null;
let reconnectTimer = null;

const dbDiagnostics = {
  mode: 'disconnected', // 'atlas-cloud' | 'local-mongodb' | 'memory-fallback' | 'disconnected'
  host: '',
  database: '',
  lastError: '',
  lastConnectedAt: null,
  changeStreamActive: false,
};

const isLocalUri = (uri = '') =>
  uri.includes('127.0.0.1:27017') || uri.includes('localhost:27017');

const isAtlasOrRemoteUri = (uri = '') =>
  Boolean(uri) && !isLocalUri(uri);

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getConfiguredUri = () =>
  process.env.MONGO_URI ||
  process.env.MONGODB_URI ||
  process.env.MONGO_URL ||
  process.env.DATABASE_URL ||
  '';

const syncDiagnosticsFromMongoose = (mode) => {
  dbDiagnostics.mode = mode;
  dbDiagnostics.host = mongoose.connection.host || '';
  dbDiagnostics.database = mongoose.connection.name || '';
  dbDiagnostics.lastConnectedAt = new Date().toISOString();
  dbDiagnostics.lastError = '';
};

const setChangeStreamActive = (active) => {
  dbDiagnostics.changeStreamActive = Boolean(active);
};

const getDbStatus = () => ({
  connected: mongoose.connection.readyState === 1,
  readyState: mongoose.connection.readyState,
  mode: mongoose.connection.readyState === 1 ? dbDiagnostics.mode : 'disconnected',
  host: mongoose.connection.host || dbDiagnostics.host || '',
  database: mongoose.connection.name || dbDiagnostics.database || '',
  changeStreamActive: dbDiagnostics.changeStreamActive,
  lastConnectedAt: dbDiagnostics.lastConnectedAt,
  lastError: dbDiagnostics.lastError,
});

const connectRemoteWithRetry = async (uri, maxAttempts = 3) => {
  let lastErr = null;
  for (let attemptIdx = 1; attemptIdx <= maxAttempts; attemptIdx++) {
    try {
      const conn = await mongoose.connect(uri, {
        serverSelectionTimeoutMS: 12000,
        connectTimeoutMS: 12000,
        socketTimeoutMS: 45000,
        heartbeatFrequencyMS: 10000,
        maxPoolSize: 20,
        retryWrites: true,
        retryReads: true,
        family: 4,
      });
      syncDiagnosticsFromMongoose('atlas-cloud');
      console.log(
        `[DB] MongoDB connected (Atlas/Remote, attempt ${attemptIdx}): ${conn.connection.host}/${conn.connection.name}`
      );
      try {
        const { runAutoSeed } = require('../utils/autoSeedHelper');
        runAutoSeed().catch((e) => console.warn('[SEED] Remote init warning:', e.message));
      } catch {}
      try {
        const { startAtlasLiveSync } = require('../utils/atlasLiveSync');
        startAtlasLiveSync();
      } catch {}
      return conn;
    } catch (error) {
      lastErr = error;
      dbDiagnostics.lastError = error.message;
      console.error(
        `[DB] Remote Atlas connection attempt ${attemptIdx}/${maxAttempts} failed: ${error.message}`
      );
      if (attemptIdx < maxAttempts) {
        await delay(attemptIdx * 1500);
      }
    }
  }
  throw lastErr || new Error('Unable to connect to remote MongoDB Atlas.');
};

const scheduleRemoteReconnect = () => {
  const uri = getConfiguredUri();
  if (!isAtlasOrRemoteUri(uri)) return;
  if (reconnectTimer || mongoose.connection.readyState === 1) return;

  reconnectTimer = setTimeout(async () => {
    reconnectTimer = null;
    if (mongoose.connection.readyState === 1) return;
    try {
      await connectDB();
    } catch (err) {
      console.warn('[DB] Background reconnect retry failed:', err.message);
      scheduleRemoteReconnect();
    }
  }, 5000);
};

const connectDB = async () => {
  // Already connected cleanly — return immediately unless trapped on memory fallback while remote URI exists
  const uri = getConfiguredUri();
  if (mongoose.connection.readyState === 1) {
    return;
  }

  // Connection in progress — wait for it
  if (connectionPromise) return connectionPromise;

  const attempt = async () => {
    try {
      // 1. Remote / MongoDB Atlas URI: ALWAYS stay strictly synced to live cloud database
      if (isAtlasOrRemoteUri(uri)) {
        try {
          await connectRemoteWithRetry(uri, 3);
          return;
        } catch (remoteErr) {
          // Do NOT silently fall back to an isolated RAM database when a live cloud URI is configured,
          // because that causes split-brain updates between localhost and Aletcloud.
          if (process.env.ALLOW_MEMORY_DB_FALLBACK !== 'true') {
            scheduleRemoteReconnect();
            throw new Error(
              `Live MongoDB Atlas connection unavailable (${remoteErr.message}). Retrying automatically without falling back to local RAM.`
            );
          }
          console.warn('[DB] ALLOW_MEMORY_DB_FALLBACK=true — proceeding to embedded fallback.');
        }
      }

      // 2. Explicit local MongoDB daemon (mongodb://localhost:27017/...)
      if (uri && isLocalUri(uri)) {
        try {
          const conn = await mongoose.connect(uri, {
            serverSelectionTimeoutMS: 3000,
            family: 4,
          });
          syncDiagnosticsFromMongoose('local-mongodb');
          console.log(`[DB] Local MongoDB connected: ${conn.connection.host}/${conn.connection.name}`);
          try {
            const { startAtlasLiveSync } = require('../utils/atlasLiveSync');
            startAtlasLiveSync();
          } catch {}
          return;
        } catch (error) {
          dbDiagnostics.lastError = error.message;
          console.log(`[DB] Local MongoDB daemon on 27017 not detected (${error.message}).`);
        }
      }

      // 3. Embedded MongoMemoryServer fallback ONLY when no live cloud URI is required
      try {
        console.log('[DB] Attempting embedded MongoDB instance fallback...');
        let MongoMemoryServer;
        try {
          MongoMemoryServer = require('mongodb-memory-server').MongoMemoryServer;
        } catch (reqErr) {
          console.warn('[DB] mongodb-memory-server is not installed:', reqErr.message);
        }
        if (MongoMemoryServer) {
          if (!mongoServer) {
            mongoServer = await MongoMemoryServer.create();
          }
          const memUri = mongoServer.getUri();
          const conn = await mongoose.connect(memUri, { family: 4 });
          syncDiagnosticsFromMongoose('memory-fallback');
          console.log(`[DB] Embedded MongoDB connected: ${conn.connection.host}`);
          try {
            const { runAutoSeed } = require('../utils/autoSeedHelper');
            runAutoSeed().catch((e) => console.warn('[SEED] Embedded init warning:', e.message));
          } catch {}
          return;
        }
      } catch (memErr) {
        dbDiagnostics.lastError = memErr.message;
        console.error('[DB] Failed to launch embedded MongoDB:', memErr.message);
      }
    } finally {
      connectionPromise = null;
    }
  };

  connectionPromise = attempt();
  return connectionPromise;
};

// Handle unexpected disconnection — log and automatically trigger reconnect to live Atlas DB
mongoose.connection.on('disconnected', () => {
  dbDiagnostics.changeStreamActive = false;
  if (dbDiagnostics.mode !== 'disconnected') {
    console.warn('[DB] MongoDB disconnected. Scheduling automatic reconnect...');
  }
  dbDiagnostics.mode = 'disconnected';
  connectionPromise = null;
  try {
    const { closeStreamQuietly } = require('../utils/atlasLiveSync');
    closeStreamQuietly().catch(() => {});
  } catch {}
  scheduleRemoteReconnect();
});

mongoose.connection.on('reconnected', () => {
  console.log(`[DB] MongoDB reconnected: ${mongoose.connection.host}/${mongoose.connection.name}`);
  syncDiagnosticsFromMongoose(isAtlasOrRemoteUri(getConfiguredUri()) ? 'atlas-cloud' : 'local-mongodb');
  try {
    const { restartAtlasLiveSync } = require('../utils/atlasLiveSync');
    restartAtlasLiveSync().catch(() => {});
  } catch {}
});

mongoose.connection.on('error', (err) => {
  dbDiagnostics.lastError = err.message;
  console.error('[DB] MongoDB error:', err.message);
  connectionPromise = null;
});

module.exports = connectDB;
module.exports.getDbStatus = getDbStatus;
module.exports.setChangeStreamActive = setChangeStreamActive;
