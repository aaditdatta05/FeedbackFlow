import mongoose from 'mongoose';
import { provisionDemoAdmin } from '../auth/admin.js';
import { User } from '../auth/user.js';
import { mongodbUri } from '../config.js';

async function seed() {
  const databaseUri = mongodbUri.safeParse(process.env.DEMO_ADMIN_MONGODB_URI);
  if (!databaseUri.success) {
    console.error('Set DEMO_ADMIN_MONGODB_URI to the isolated demo database URI.');
    process.exitCode = 1;
    return;
  }

  try {
    await mongoose.connect(databaseUri.data, { serverSelectionTimeoutMS: 5000 });
    await User.init();
    const result = await provisionDemoAdmin({
      name: process.env.DEMO_ADMIN_NAME,
      email: process.env.DEMO_ADMIN_EMAIL,
      password: process.env.DEMO_ADMIN_PASSWORD,
    });
    console.log(result === 'created' ? 'Demo admin created.' : 'Demo admin already exists.');
  } finally {
    await mongoose.disconnect();
  }
}

seed().catch(() => {
  console.error(
    'Demo admin setup failed. Check DEMO_ADMIN_MONGODB_URI, seed variables, and account role.',
  );
  process.exitCode = 1;
});
