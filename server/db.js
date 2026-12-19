// Storage layer: MongoDB when MONGODB_URI is set, otherwise a small JSON file store.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '.data');
const COLLECTIONS = ['users', 'statements', 'lines', 'orders', 'matches', 'claims'];
let mongoDb = null;
let mem = null;

function emptyMem() {
  const o = {};
  for (const c of COLLECTIONS) o[c] = [];
  return o;
}

async function init() {
  if (process.env.MONGODB_URI) {
    const { MongoClient } = require('mongodb');
    const client = new MongoClient(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 8000 });
    await client.connect();
    mongoDb = client.db(process.env.MONGODB_DB || 'motabek');
    global.__mongoClient = client;
    return 'mongo';
  }
  mem = emptyMem();
  try {
    const parsed = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'db.json'), 'utf8'));
    for (const c of COLLECTIONS) if (Array.isArray(parsed[c])) mem[c] = parsed[c];
  } catch (e) { /* fresh store */ }
  return 'file';
}

function persist() {
  if (mongoDb) return;
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(path.join(DATA_DIR, 'db.json'), JSON.stringify(mem));
  } catch (e) {
    console.error('persist failed', e.message);
  }
}

function matches(doc, q) {
  for (const [k, v] of Object.entries(q || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if ('$in' in v) {
        if (!v.$in.includes(doc[k])) return false;
      } else if ('$ne' in v) {
        if (doc[k] === v.$ne) return false;
      } else {
        return false;
      }
    } else if (doc[k] !== v) return false;
  }
  return true;
}

async function insert(name, doc) {
  const d = { ...doc, _id: doc._id || crypto.randomUUID() };
  if (mongoDb) {
    await mongoDb.collection(name).insertOne(d);
    return d;
  }
  mem[name].push(d);
  persist();
  return d;
}

async function insertMany(name, docs) {
  const out = docs.map((d) => ({ ...d, _id: d._id || crypto.randomUUID() }));
  if (!out.length) return out;
  if (mongoDb) {
    await mongoDb.collection(name).insertMany(out);
    return out;
  }
  mem[name].push(...out);
  persist();
  return out;
}

async function find(name, q = {}) {
  if (mongoDb) return mongoDb.collection(name).find(q).toArray();
  return mem[name].filter((d) => matches(d, q));
}

async function findOne(name, q) {
  if (mongoDb) return mongoDb.collection(name).findOne(q);
  return mem[name].find((d) => matches(d, q)) || null;
}

async function update(name, q, patch) {
  if (mongoDb) {
    await mongoDb.collection(name).updateMany(q, { $set: patch });
    return;
  }
  mem[name].forEach((d) => { if (matches(d, q)) Object.assign(d, patch); });
  persist();
}

async function remove(name, q) {
  if (mongoDb) {
    await mongoDb.collection(name).deleteMany(q);
    return;
  }
  mem[name] = mem[name].filter((d) => !matches(d, q));
  persist();
}

async function clearUserData(userId) {
  for (const c of COLLECTIONS) {
    if (c === 'users') continue;
    await remove(c, { userId });
  }
}

module.exports = { init, insert, insertMany, find, findOne, update, remove, clearUserData, COLLECTIONS };
