import mongoose from 'mongoose';
import { createApp } from './app.js';
import { User } from './auth/user.js';
import { readConfig } from './config.js';
import { Vote } from './feedback/discussion.js';
import { Feedback } from './feedback/model.js';

async function start() {
  const config = readConfig(process.env);

  try {
    await mongoose.connect(config.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
    });
    await Promise.all([User.init(), Vote.init(), Feedback.init()]);
  } catch {
    await mongoose.disconnect();
    throw new Error(
      'Could not initialize MongoDB. Check the server configuration and database.',
    );
  }

  const app = createApp(config);
  app.listen(config.PORT, config.HOST, (error) => {
    if (error) {
      console.error(`Could not listen on ${config.HOST}:${config.PORT}.`);
      process.exitCode = 1;
      void mongoose.disconnect();
      return;
    }

    console.log(
      `FeedbackFlow API listening on http://${config.HOST}:${config.PORT}`,
    );
  });
}

start().catch((error: Error) => {
  console.error(error.message);
  process.exitCode = 1;
});
