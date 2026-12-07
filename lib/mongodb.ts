import { MongoClient, type MongoClientOptions } from "mongodb";
import { attachDatabasePool } from "@vercel/functions";

const uri = process.env.MONGODB_URI?.trim();
if (!uri) {
  throw new Error('Invalid/Missing environment variable: "MONGODB_URI"');
}

if (!/^mongodb(?:\+srv)?:\/\//.test(uri)) {
  throw new Error('Invalid environment variable: "MONGODB_URI" must be a MongoDB connection string');
}

const dbName = process.env.MONGODB_DB?.trim();
if (!dbName) {
  throw new Error('Invalid/Missing environment variable: "MONGODB_DB"');
}

const options: MongoClientOptions = {
  maxPoolSize: 10,
  minPoolSize: 2,
  maxConnecting: 2,
  serverSelectionTimeoutMS: 5000,
  socketTimeoutMS: 45000,
  waitQueueTimeoutMS: 5000,
  retryReads: true,
  retryWrites: true,
};

const globalWithMongo = global as typeof globalThis & {
  _mongoClientPromise?: Promise<MongoClient>;
};

// One client per instance, created on first use rather than on import: the
// root layout imports this on every page (sign-in included), and a connect
// started at import with nobody awaiting it surfaced in Sentry as an unhandled
// MongoServerSelectionError (CETV-ASDS-2). A failed connect is dropped, so the
// next request tries again instead of reusing the rejected promise until the
// instance restarts.
function connect(): Promise<MongoClient> {
  if (!globalWithMongo._mongoClientPromise) {
    const client = new MongoClient(uri!, options);
    // Fluid Compute can freeze the instance between invocations; this closes
    // idle pooled connections before it suspends so a stale socket isn't reused.
    attachDatabasePool(client);
    const pending: Promise<MongoClient> = client.connect().catch((err) => {
      if (globalWithMongo._mongoClientPromise === pending) globalWithMongo._mongoClientPromise = undefined;
      client.close().catch(() => {});
      throw err;
    });
    globalWithMongo._mongoClientPromise = pending;
  }
  return globalWithMongo._mongoClientPromise;
}

// Callers `await clientPromise`; awaiting this connects (or reuses the client).
const clientPromise: PromiseLike<MongoClient> = {
  then(onfulfilled, onrejected) {
    return connect().then(onfulfilled, onrejected);
  },
};

export default clientPromise;
