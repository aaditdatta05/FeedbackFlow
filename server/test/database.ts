import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server-core';

export function startTestDatabase(dbName: string) {
  return MongoMemoryServer.create({
    binary: {
      downloadDir: fileURLToPath(
        new URL('../../node_modules/.cache/mongodb-binaries/', import.meta.url),
      ),
    },
    instance: { dbName },
  });
}
